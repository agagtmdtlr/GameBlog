import { Vector3 } from 'three';
import { clamp, dot, float, floor, Fn, If, ivec2, mat3, max, mix, mod, select, step, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { linearToSrgb, srgbToLinear } from '../../../node/color';
import { filmLookUnit } from '../../passes/filmLook/params';
import type { RetroValues } from '../../passes/retro/params';
import { hash } from '../../../node/hash';
import { fragCoord, NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

/** 레트로 열화 모듈 (TSL판) */
export interface RetroNodePass extends NodeScreenPass {
  setClock(seconds: number): void;
  setStill(still: boolean): void;
}

// RGB → YIQ와 그 반대 (열 우선: GLSL `mat3`와 같게 열 벡터로 만든다)
const RGB_TO_YIQ = mat3(vec3(0.299, 0.596, 0.211), vec3(0.587, -0.274, -0.523), vec3(0.114, -0.322, 0.312));
const YIQ_TO_RGB = mat3(vec3(1.0, 1.0, 1.0), vec3(0.956, -0.272, -1.106), vec3(0.621, -0.647, 1.703));
const LUMA = vec3(0.299, 0.587, 0.114);

/** 4×4 바이어 문턱 (0~1, params.ts의 bayer4와 같다) */
const bayer4 = Fn(([cell]: [Node<'vec2'>]) => {
  const i = ivec2(mod(cell, 4));
  const ix = i.x;
  const iy = i.y;
  const b2 = (lo: Node<'int'>) => select(lo.equal(0), 0, select(lo.equal(1), 2, select(lo.equal(2), 3, 1)));
  const lo = ix.bitAnd(1).add(iy.bitAnd(1).mul(2));
  const hi = ix.shiftRight(1).bitAnd(1).add(iy.shiftRight(1).bitAnd(1).mul(2));
  return float(b2(lo).mul(4).add(b2(hi))).add(0.5).div(16);
});

/**
 * 레트로 열화 모듈의 TSL판 (linear, 식은 `retro.frag`와 같다).
 * 입력은 선형이라 화면 출력값(sRGB)이 필요한 곳은 `linearToSrgb`로 바꿔 읽고, 마지막에 선형으로 되돌린다.
 */
export function createRetroNode(values: RetroValues): RetroNodePass {
  const quad = new NodePassQuad();
  const clock = uniform(0);
  const unit = uniform(1);
  const aberration = uniform(0);
  const bleed = uniform(0);
  const softness = uniform(0);
  const jitter = uniform(0);
  const dither = uniform(new Vector3());

  quad.material.fragmentNode = Fn(() => {
    const dx = unit.div(resolution.x);
    const readDisplay = (uv: Node<'vec2'>) => linearToSrgb(clamp(quad.read(uv).rgb, 0, 1));

    // 줄 흔들림: 두 줄(기준 화면)씩 초당 15번 옆으로 밀린다. 가끔 48줄 띠 하나가 더 크게 밀린다.
    const row = floor(fragCoord.y.div(max(1, unit.mul(2))));
    const tick = floor(clock.mul(15));
    const n = hash(vec2(row, 5), tick).mul(2).sub(1);
    const kick = step(0.97, hash(vec2(floor(row.div(24)), 9), tick));
    const uv = vUv.add(vec2(jitter.mul(dx).mul(n).mul(kick.mul(2).add(0.3)), 0));

    const center = quad.read(uv);
    const base = linearToSrgb(clamp(center.rgb, 0, 1)).toVar();
    // 색 어긋남: 빨강은 오른쪽, 파랑은 왼쪽을 읽는다.
    const shift = aberration.mul(dx);
    base.x.assign(readDisplay(uv.add(vec2(shift, 0))).x);
    base.z.assign(readDisplay(uv.sub(vec2(shift, 0))).z);
    const yiq = RGB_TO_YIQ.mul(base).toVar();

    // 흐림: 밝기만 양옆 1픽셀과 섞는다.
    const left = dot(LUMA, readDisplay(uv.sub(vec2(dx, 0))));
    const right = dot(LUMA, readDisplay(uv.add(vec2(dx, 0))));
    yiq.x.assign(mix(yiq.x, left.add(yiq.x).add(right).div(3), softness));

    // 색 번짐: 왼쪽 색을 끌어와 색이 오른쪽으로 번진다 (밝기는 그대로).
    const b = bleed.mul(dx);
    const chroma = yiq.yz.mul(0.4).toVar();
    chroma.addAssign(RGB_TO_YIQ.mul(readDisplay(uv.sub(vec2(b, 0)))).yz.mul(0.3));
    chroma.addAssign(RGB_TO_YIQ.mul(readDisplay(uv.sub(vec2(b.mul(2), 0)))).yz.mul(0.2));
    chroma.addAssign(RGB_TO_YIQ.mul(readDisplay(uv.sub(vec2(b.mul(3), 0)))).yz.mul(0.1));
    yiq.y.assign(chroma.x);
    yiq.z.assign(chroma.y);

    const color = clamp(YIQ_TO_RGB.mul(yiq), 0, 1).toVar();

    // 색 단계 줄이기와 바이어 디더링 (화면 출력값 기준)
    If(dither.x.lessThan(255.5), () => {
      const steps = dither.x.sub(1);
      const offset = bayer4(floor(fragCoord.div(dither.z))).sub(0.5).mul(dither.y);
      color.assign(clamp(floor(color.mul(steps).add(0.5).add(offset)).div(steps), 0, 1));
    });
    return vec4(srgbToLinear(color), center.a);
  })();

  let time = 0;
  let still = false;
  return {
    name: 'retro',
    tsl: true,
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      time = seconds;
    },
    setStill(value) {
      still = value;
    },
    render(ctx, io) {
      quad.bind(io);
      clock.value = time;
      unit.value = filmLookUnit(ctx.size.x, ctx.size.y, values.unitHeight);
      aberration.value = values.aberration;
      bleed.value = values.bleed;
      softness.value = values.softness;
      jitter.value = still ? 0 : values.jitter;
      (dither.value as Vector3).set(values.levels, values.dither, values.ditherPixels);
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
