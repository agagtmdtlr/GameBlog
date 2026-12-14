import { dot, Fn, sqrt, uniform, vec2, vec4 } from 'three/tsl';
import { NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import type { LensDistortionValues } from '../../passes/lensDistortion/params';

/** 렌즈 왜곡 모듈의 TSL판 (식은 `lensDistortion.frag`와 같다) */
export function createLensDistortionNode(values: LensDistortionValues): NodeScreenPass {
  const quad = new NodePassQuad();
  const edge = uniform(0);
  const chroma = uniform(0);
  quad.material.fragmentNode = Fn(() => {
    const p = vUv.mul(2).sub(1);
    const aspect = resolution.x.div(resolution.y);
    const q = p.mul(vec2(aspect, 1)).div(sqrt(aspect.mul(aspect).add(1)));
    const r2 = dot(q, q);
    const source = p.mul(edge.mul(r2).mul(r2).add(1)).div(edge.add(1));
    // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
    const split = chroma.mul(r2);
    const g = quad.read(source.mul(0.5).add(0.5));
    const red = quad.read(source.mul(split.add(1)).mul(0.5).add(0.5)).r;
    const blue = quad.read(source.mul(split.oneMinus()).mul(0.5).add(0.5)).b;
    return vec4(red, g.g, blue, g.a);
  })();
  return {
    name: 'lensDistortion',
    tsl: true,
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      quad.bind(io);
      edge.value = values.edge;
      chroma.value = values.chroma;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
