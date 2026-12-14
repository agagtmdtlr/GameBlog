import { HalfFloatType, LinearFilter, Texture, Vector2, Vector3 } from 'three';
import { clamp, Fn, max, screenUV, texture, uniform, vec2, vec4 } from 'three/tsl';
import { RenderTarget } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import type { BloomValues } from '../../passes/bloom/params';
import { NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

/** 단은 많아야 이만큼 (튜닝 `levels`의 최대) */
const MAX_LEVELS = 8;

const target = () => new RenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

/**
 * 블룸 모듈의 TSL판 (식은 `bloom.frag`와 같다): 반 크기로 문턱을 넘는 빛만 남기고, 단마다 반씩 줄이고(13탭),
 * 작은 단부터 텐트 필터로 키워 위 단에 더한 합을 입력에 더한다. 필터가 모두 좌우상하 대칭이라 화면 좌표(`screenUV`)로 바로 읽는다.
 */
export function createBloomNode(values: BloomValues): NodeScreenPass {
  const down = Array.from({ length: MAX_LEVELS }, target);
  const up = Array.from({ length: MAX_LEVELS }, target);

  // 문턱 걸러 반 크기로
  const prefilter = new NodePassQuad();
  const sourceTexel = uniform(new Vector2());
  const threshold = uniform(0);
  const knee = uniform(0);
  prefilter.material.fragmentNode = Fn(() => {
    const o = sourceTexel;
    const read = (dx: Node<'float'>, dy: Node<'float'>) => prefilter.input.sample(screenUV.add(vec2(dx, dy))).rgb;
    const c = read(o.x.negate(), o.y.negate()).add(read(o.x, o.y.negate())).add(read(o.x.negate(), o.y)).add(read(o.x, o.y)).mul(0.25);
    const peak = max(c.r, max(c.g, c.b));
    const soft = clamp(peak.sub(threshold).add(knee), 0, knee.mul(2)).toVar();
    soft.assign(soft.mul(soft).div(knee.mul(4).add(1e-4)));
    return vec4(c.mul(max(soft, peak.sub(threshold))).div(max(peak, 1e-4)), 1);
  })();

  // 한 단 줄이기 (13탭)
  const downQuad = new NodePassQuad();
  const downTexel = uniform(new Vector2());
  downQuad.material.fragmentNode = Fn(() => {
    const tap = (x: number, y: number) => downQuad.input.sample(screenUV.add(vec2(x, y).mul(downTexel))).rgb;
    const center = tap(0, 0);
    const inner = tap(-1, -1).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1));
    const cross4 = tap(-2, 0).add(tap(2, 0)).add(tap(0, -2)).add(tap(0, 2));
    const corners = tap(-2, -2).add(tap(2, -2)).add(tap(-2, 2)).add(tap(2, 2));
    return vec4(center.mul(0.125).add(inner.mul(0.125)).add(cross4.mul(0.0625)).add(corners.mul(0.03125)), 1);
  })();

  // 작은 단을 텐트 필터(9탭)로 키워 이 단의 줄인 그림에 더하기
  const upQuad = new NodePassQuad();
  const upBase = texture(new Texture());
  const upTexel = uniform(new Vector2());
  const radius = uniform(1);
  upQuad.material.fragmentNode = Fn(() => {
    const tap = (x: number, y: number) => upQuad.input.sample(screenUV.add(vec2(x, y).mul(upTexel).mul(radius))).rgb;
    const tent = tap(0, 0)
      .mul(4)
      .add(tap(-1, 0).add(tap(1, 0)).add(tap(0, -1)).add(tap(0, 1)).mul(2))
      .add(tap(-1, -1))
      .add(tap(1, -1))
      .add(tap(-1, 1))
      .add(tap(1, 1));
    return vec4(upBase.sample(screenUV).rgb.add(tent.div(16)), 1);
  })();

  // 입력에 번진 빛 더하기 (알파는 입력 것 그대로)
  const composite = new NodePassQuad();
  const bloom = texture(new Texture());
  const tint = uniform(new Vector3());
  composite.material.fragmentNode = Fn(() => {
    const scene = composite.read(vUv);
    return vec4(scene.rgb.add(bloom.sample(screenUV).rgb.mul(tint)), scene.a);
  })();

  return {
    tsl: true,
    name: 'bloom',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      const levels = Math.max(1, Math.min(MAX_LEVELS, Math.round(values.levels)));
      let width = ctx.size.x;
      let height = ctx.size.y;
      for (let i = 0; i < levels; i++) {
        width = Math.max(1, Math.round(width / 2));
        height = Math.max(1, Math.round(height / 2));
        if (down[i].width !== width || down[i].height !== height) {
          down[i].setSize(width, height);
          up[i].setSize(width, height);
        }
      }

      prefilter.bind(io);
      (sourceTexel.value as Vector2).set(1 / ctx.size.x, 1 / ctx.size.y);
      threshold.value = values.threshold;
      knee.value = Math.max(values.knee, 1e-3);
      prefilter.draw(ctx.renderer, down[0]);

      for (let i = 1; i < levels; i++) {
        downQuad.input.value = down[i - 1].texture;
        (downTexel.value as Vector2).set(1 / down[i - 1].width, 1 / down[i - 1].height);
        downQuad.draw(ctx.renderer, down[i]);
      }

      // 작은 단부터 키워 더한다. 맨 아래 단은 줄인 그림 그대로다.
      radius.value = values.radius;
      let result: Texture = down[levels - 1].texture;
      for (let i = levels - 2; i >= 0; i--) {
        upQuad.input.value = result;
        upBase.value = down[i].texture;
        (upTexel.value as Vector2).set(1 / down[i + 1].width, 1 / down[i + 1].height);
        upQuad.draw(ctx.renderer, up[i]);
        result = up[i].texture;
      }

      composite.bind(io);
      bloom.value = result;
      // 단마다 더했으니 단 수로 나눠, 단 수를 바꿔도 밝기가 크게 튀지 않게 한다.
      (tint.value as Vector3).set(...values.tint).multiplyScalar(values.intensity / levels);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      for (const t of [...down, ...up]) t.dispose();
      for (const q of [prefilter, downQuad, upQuad, composite]) q.dispose();
    },
  };
}
