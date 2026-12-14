import { float, Fn, int, ivec2, uint, uvec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** PCG 해시 (GLSL판 모듈의 `pcg`와 같다) */
export const pcg = Fn(([v]: [Node<'uint'>]) => {
  const s = v.mul(uint(747796405)).add(uint(2891336453));
  const w = s.shiftRight(s.shiftRight(uint(28)).add(uint(4))).bitXor(s).mul(uint(277803737));
  return w.shiftRight(uint(22)).bitXor(w);
});

/** 칸 좌표와 시드에서 0~1 난수 (GLSL판 모듈의 `hash`와 같다) */
export const hash = Fn(([p, seed]: [Node<'vec2'>, Node<'float'>]) => {
  const u = uvec2(ivec2(p).add(int(65536)));
  return float(pcg(u.x.add(pcg(u.y.add(pcg(uint(seed))))))).div(4294967295.0);
});

