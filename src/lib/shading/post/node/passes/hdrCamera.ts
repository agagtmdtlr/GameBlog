import { HalfFloatType, LinearFilter, NearestFilter, Texture, Vector2, type PerspectiveCamera } from 'three';
import { clamp, dot, exp, exp2, Fn, float, log2, max, min, screenUV, select, texture, uniform, vec2, vec4 } from 'three/tsl';
import { RenderTarget } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { acesFilm, adjustSaturation, agxFilm, luminance } from '../../../node/color';
import { METER_SIZE, type HdrCameraValues } from '../../passes/hdrCamera/params';
import { NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

/** HDR 카메라 모듈 (TSL판). 적응은 실제 시계를 따른다 (`ScreenPassList.tick`의 `clock`) */
export interface HdrCameraNodePass extends NodeScreenPass {
  setClock(seconds: number): void;
}

/** 한 프레임 적응에 넣는 시간의 위 끝 (초). 탭을 오래 떠났다 와도 한 번에 튀지 않게 한다 */
const MAX_STEP = 0.25;

const target = (size: number, filter: typeof LinearFilter | typeof NearestFilter) =>
  new RenderTarget(size, size, { type: HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer: false });

/**
 * HDR 카메라 모듈의 TSL판 (docs/lib/screenPass.md "모듈"). 식은 `passes/hdrCamera/params.ts`의 CPU 함수와 같다.
 *
 * 1. 측광: 입력(톤 매핑 전 선형 밝기)을 64 × 64 그림으로 줄이며 칸마다 16점의 log2 휘도 평균에 가운데 무게를 곱해 둔다 (R 무게 곱한 값, G 무게).
 * 2. 줄이기: 64 → 16 → 4 → 1. 쌍선형 4탭이 4 × 4를 평균한다. 1 × 1의 R/G가 화면의 무게 평균 log2 휘도다.
 * 3. 적응: 1 × 1 두 장을 번갈아 써서 지난 값에서 잰 값으로 시간만큼 지수적으로 옮긴다.
 * 4. 화면: 입력 × 노출(중간 회색 / 2^적응값 × 2^보정) × 렌즈 주변 감광 → AgX(또는 ACES) → 채도. 알파는 입력 것 그대로.
 *
 * 앞 셋은 아주 작은 그림이라 비용은 거의 화면 한 장(4)이다. 자동 노출을 끄면 1~3을 건너뛴다.
 */
export function createHdrCameraNode(values: HdrCameraValues): HdrCameraNodePass {
  const meterTarget = target(METER_SIZE, LinearFilter);
  const reduceTargets = [target(METER_SIZE / 4, LinearFilter), target(METER_SIZE / 16, LinearFilter), target(1, NearestFilter)];
  const adaptTargets = [target(1, NearestFilter), target(1, NearestFilter)];

  const minEv = uniform(0);
  const maxEv = uniform(0);

  // 1. 측광
  const meter = new NodePassQuad();
  const centerWeight = uniform(0);
  meter.material.fragmentNode = Fn(() => {
    const cell = float(1 / METER_SIZE);
    let sum: Node<'float'> = float(0);
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const offset = vec2((i + 0.5) / 4 - 0.5, (j + 0.5) / 4 - 0.5).mul(cell);
        const y = luminance(meter.input.sample(screenUV.add(offset)).rgb);
        sum = sum.add(log2(clamp(y, 1e-6, 65000)));
      }
    }
    const d = screenUV.sub(0.5);
    const weight = exp(dot(d, d).mul(-8)).sub(1).mul(centerWeight).add(1);
    return vec4(sum.div(16).mul(weight), weight, 0, 1);
  })();

  // 2. 줄이기 (네 단 모두 같은 식, 입력 텍셀 크기만 다르다)
  const reduce = new NodePassQuad();
  const reduceTexel = uniform(new Vector2());
  reduce.material.fragmentNode = Fn(() => {
    const tap = (x: number, y: number) => reduce.input.sample(screenUV.add(vec2(x, y).mul(reduceTexel))).rg;
    const s = tap(-1, -1).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1)).mul(0.25);
    return vec4(s, 0, 1);
  })();

  // 3. 적응
  const adapt = new NodePassQuad();
  const previous = texture(new Texture());
  const reset = uniform(1);
  const dt = uniform(0);
  const brighten = uniform(1);
  const darken = uniform(1);
  adapt.material.fragmentNode = Fn(() => {
    const m = adapt.input.sample(vec2(0.5)).rg;
    const measured = clamp(m.x.div(max(m.y, 1e-6)), minEv, maxEv);
    const last = previous.sample(vec2(0.5)).r;
    const rate = select(measured.greaterThan(last), darken, brighten);
    const next = last.add(measured.sub(last).mul(exp(dt.mul(rate).negate()).oneMinus()));
    return vec4(select(reset.greaterThan(0.5), measured, next), 0, 0, 1);
  })();

  // 4. 화면
  const finish = new NodePassQuad();
  const adapted = texture(new Texture());
  const autoOn = uniform(1);
  const key = uniform(0.18);
  const compensation = uniform(1);
  const agx = uniform(1);
  const saturation = uniform(1);
  const contrast = uniform(1);
  const vignette = uniform(0);
  const tanHalfFov = uniform(0.5);
  const aspect = uniform(1);
  finish.material.fragmentNode = Fn(() => {
    const scene = finish.read(vUv);
    const ev = clamp(adapted.sample(vec2(0.5)).r, minEv, maxEv);
    const exposure = select(autoOn.greaterThan(0.5), key.mul(exp2(ev.negate())), float(1)).mul(compensation);
    // 코사인 4제곱 법칙: 화면 가운데에서 벗어난 각의 탄젠트 제곱 t2로 1/(1+t2)^2
    const d = vUv.sub(0.5).mul(2).mul(vec2(aspect, 1));
    const t2 = dot(d, d).mul(tanHalfFov.mul(tanHalfFov));
    const cos4 = float(1).div(t2.add(1).mul(t2.add(1)));
    const falloff = cos4.sub(1).mul(vignette).add(1);
    const color = min(scene.rgb.mul(exposure.mul(falloff)), 65000);
    const mapped = select(agx.greaterThan(0.5), agxFilm(color, saturation, contrast), adjustSaturation(acesFilm(color), saturation).clamp(0, 1));
    return vec4(mapped, scene.a);
  })();

  let clock: number | null = null;
  let step = 0;
  let current = 0;
  let wasAuto = false;

  return {
    tsl: true,
    name: 'hdrCamera',
    kind: 'linear',
    needsHdr: true,
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      if (clock !== null) step = Math.min(MAX_STEP, Math.max(0, seconds - clock));
      clock = seconds;
    },
    render(ctx, io) {
      const r = ctx.renderer;
      minEv.value = values.minEv;
      maxEv.value = Math.max(values.minEv, values.maxEv);
      if (values.auto) {
        meter.bind(io);
        centerWeight.value = values.centerWeight;
        meter.draw(r, meterTarget);
        let source: Texture = meterTarget.texture;
        let size = METER_SIZE;
        for (const t of reduceTargets) {
          reduce.input.value = source;
          (reduceTexel.value as Vector2).set(1 / size, 1 / size);
          reduce.draw(r, t);
          source = t.texture;
          size = t.width;
        }
        adapt.input.value = source;
        previous.value = adaptTargets[current].texture;
        current = 1 - current;
        reset.value = wasAuto ? 0 : 1;
        dt.value = step;
        brighten.value = values.brightenSpeed;
        darken.value = values.darkenSpeed;
        adapt.draw(r, adaptTargets[current]);
        adapted.value = adaptTargets[current].texture;
      }
      wasAuto = values.auto;
      step = 0;

      finish.bind(io);
      autoOn.value = values.auto ? 1 : 0;
      key.value = values.key;
      compensation.value = 2 ** values.compensation;
      agx.value = values.mapping === 'aces' ? 0 : 1;
      saturation.value = values.saturation;
      contrast.value = values.contrast;
      vignette.value = values.vignette;
      const fov = (ctx.camera as Partial<PerspectiveCamera>).fov ?? 60;
      tanHalfFov.value = Math.tan(((fov * Math.PI) / 180) / 2);
      aspect.value = ctx.size.x / Math.max(1, ctx.size.y);
      finish.draw(r, io.output);
    },
    dispose() {
      for (const t of [meterTarget, ...reduceTargets, ...adaptTargets]) t.dispose();
      for (const q of [meter, reduce, adapt, finish]) q.dispose();
    },
  };
}
