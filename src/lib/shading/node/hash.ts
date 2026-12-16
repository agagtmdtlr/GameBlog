import { dot, float, fract, Fn, int, ivec2, sin, uint, uvec2, uvec3, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 해시 (TSL): 셰이더 곳곳에서 되풀이되던 난수 조각을 모았다 (docs/lib/shading/modules.md "조립 모듈").
 * 정수 해시(`pcg`·`pcg2d`·`pcg3d`)는 칸·인스턴스 번호처럼 정수에서, 실수 해시(`sinHash`·`sinHash2`·`hash3`)는 자리에서 0~1 값을 낸다.
 * 식은 옮기기 전과 같다: 같은 입력이면 같은 값이 나온다.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** PCG 해시 하나 (uint → uint) */
export const pcg = Fn(([v]: [Node<'uint'>]) => {
  const s = v.mul(uint(747796405)).add(uint(2891336453));
  const w = s.shiftRight(s.shiftRight(uint(28)).add(uint(4))).bitXor(s).mul(uint(277803737));
  return w.shiftRight(uint(22)).bitXor(w);
});

/** 칸 좌표와 시드에서 0~1 난수 (`pcg` 셋을 잇는다). 스크린 패스의 잡음·흔들림이 쓴다 */
export const hash = Fn(([p, seed]: [V2, F]) => {
  const u = uvec2(ivec2(p).add(int(65536)));
  return float(pcg(u.x.add(pcg(u.y.add(pcg(uint(seed))))))).div(4294967295.0);
});

// v ^ (v >> 16) (WGSL은 벡터를 벡터 칸 수만큼 밀어야 한다)
const SHIFT16_2 = uvec2(uint(16), uint(16));
const SHIFT16_3 = uvec3(uint(16), uint(16), uint(16));
const xorShift16 = <T extends 'uvec2' | 'uvec3'>(v: Node<T>, shift: Node<T>) => {
  const bits = v as unknown as Node<'uint'>;
  return bits.bitXor(bits.shiftRight(shift as unknown as Node<'uint'>)) as unknown as Node<T>;
};

/** 정수 두 개에서 고르게 섞인 정수 두 개 (pcg2d). 0~1로 쓰려면 `vec2(…).mul(1 / 4294967296)` */
export const pcg2d = Fn(([v0]: [Node<'uvec2'>]) => {
  const v = v0.mul(uint(1664525)).add(uint(1013904223)).toVar();
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(xorShift16(v, SHIFT16_2));
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(xorShift16(v, SHIFT16_2));
  return v;
});

/** 정수 세 개에서 섞인 정수 세 개 (pcg3d의 한 바퀴 반: 섞기, xorshift, 섞기). 0~1로 쓰려면 `vec3(…).div(4294967296)` */
export const pcg3d = Fn(([v0]: [Node<'uvec3'>]) => {
  const v = v0.mul(uint(1664525)).add(uint(1013904223)).toVar();
  v.x.addAssign(v.y.mul(v.z));
  v.y.addAssign(v.z.mul(v.x));
  v.z.addAssign(v.x.mul(v.y));
  v.assign(xorShift16(v, SHIFT16_3));
  v.x.addAssign(v.y.mul(v.z));
  v.y.addAssign(v.z.mul(v.x));
  v.z.addAssign(v.x.mul(v.y));
  return v;
});

/** 실수 하나에서 0~1 (sin 해시). 부르는 자리에 펼쳐진다 */
export const sinHash = (n: F): F => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** 2D 자리에서 0~1 (sin 해시) */
export const sinHash2 = Fn(([p]: [V2]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))).setLayout({
  name: 'sinHash2',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec2' }],
});

/** 3D 자리에서 0~1 (곱 해시). 표면 무늬의 값 노이즈가 쓴다 */
export const hash3 = Fn(([p0]: [V3]) => {
  const p = fract(p0.mul(0.3183099).add(vec3(0.71, 0.113, 0.419))).mul(17).toVar();
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}).setLayout({ name: 'hash3', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });
