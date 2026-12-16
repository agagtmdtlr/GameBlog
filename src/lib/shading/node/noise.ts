import { float, floor, fract, Fn, Loop, mix, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { hash3, sinHash2 } from './hash';

/**
 * 공용 값 노이즈와 겹 노이즈 (TSL, docs/lib/shading/modules.md "조립 모듈"). 여러 번 부르는 함수라 모두 `setLayout`을 달아
 * 셰이더 함수 하나로 짓는다 (펼치면 셰이더가 수십 배로 커진다, "함정·한계").
 */

type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** 2D 값 노이즈 0~1 (`sinHash2` 격자, smoothstep 보간) */
export const valueNoise2 = Fn(([p]: [V2]) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
  return mix(mix(sinHash2(i), sinHash2(i.add(vec2(1, 0))), f.x), mix(sinHash2(i.add(vec2(0, 1))), sinHash2(i.add(vec2(1, 1))), f.x), f.y);
}).setLayout({ name: 'valueNoise2', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

/** 2D 네 겹 노이즈 (합 0~0.9375, 나누지 않는다) */
export const fbm2 = Fn(([p0]: [V2]) => {
  const v = float(0).toVar();
  const a = float(0.5).toVar();
  const p = p0.toVar();
  Loop(4, () => {
    v.addAssign(a.mul(valueNoise2(p)));
    p.assign(p.mul(2.03).add(vec2(1.7, 9.2)));
    a.mulAssign(0.5);
  });
  return v;
}).setLayout({ name: 'fbm2', type: 'float', inputs: [{ name: 'p0', type: 'vec2' }] });

/** 3D 값 노이즈 0~1 (`hash3` 격자, smoothstep 보간) */
export const valueNoise3 = Fn(([x]: [V3]) => {
  const i = floor(x).toVar();
  const f0 = fract(x);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2))).toVar();
  const h = (x1: number, y1: number, z1: number) => hash3(i.add(vec3(x1, y1, z1)));
  const lower = mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y);
  const upper = mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y);
  return mix(lower, upper, f.z);
}).setLayout({ name: 'valueNoise3', type: 'float', inputs: [{ name: 'x', type: 'vec3' }] });

/** 3D 네 겹 노이즈 0~1 (합을 0.9375로 나눈다) */
export const fbm3 = Fn(([p0]: [V3]) => {
  const p = p0.toVar();
  const value = float(0).toVar();
  let amplitude = 0.5;
  for (let i = 0; i < 4; i++) {
    value.addAssign(valueNoise3(p).mul(amplitude));
    p.assign(p.mul(2.03).add(vec3(1.7, 9.2, 3.1)));
    amplitude *= 0.5;
  }
  return value.div(0.9375);
}).setLayout({ name: 'fbm3', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });
