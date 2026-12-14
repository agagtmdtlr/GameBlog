import { abs, clamp, cross, dFdx, dFdy, dot, Fn, normalize, select, sign } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 표면 조각의 TSL판 (GLSL `chunks/surface.glsl`). 지금은 화면 미분 범프 `surfaceBump`만 있다.
 * 절차 무늬 `surfacePattern`은 계획 단계 3c에서 옮긴다.
 */

/** 화면 미분으로 요철(height, 0~1)만큼 법선을 기울인다 (조각 셰이더 전용) */
export const surfaceBump = Fn(([n, pos, height, strength]: [Node<'vec3'>, Node<'vec3'>, Node<'float'>, Node<'float'>]) => {
  const dpdx = dFdx(pos);
  const dpdy = dFdy(pos);
  const dhdx = dFdx(height);
  const dhdy = dFdy(height);
  const r1 = cross(dpdy, n);
  const r2 = cross(n, dpdx);
  const det = dot(dpdx, r1);
  const grad = r1.mul(dhdx).add(r2.mul(dhdy)).mul(sign(det));
  // 화면에서 무늬가 픽셀보다 잘아지면(멀리) 반짝이지 않게 요철을 줄인다.
  const fade = clamp(abs(dhdx).add(abs(dhdy)).mul(0.8).oneMinus(), 0, 1);
  const bumped = n.mul(abs(det)).sub(grad.mul(strength.mul(fade)));
  return select(bumped.length().greaterThan(1e-6), normalize(bumped), n);
});
