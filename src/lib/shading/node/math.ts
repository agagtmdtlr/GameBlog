import { cross, Fn, fwidth, max, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** 공용 수학 조각 (TSL, docs/lib/shading/modules.md "조립 모듈"): 여러 셰이더가 따로 쓰던 회전·계단 식 */

/** 단위 사원수 `q`(xyz, w)로 벡터 `v`를 돌린다. 인스턴스마다 회전을 속성으로 받는 셰이더가 쓴다 */
export const rotateByQuat = Fn(([q, v]: [Node<'vec4'>, Node<'vec3'>]) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2)));

/**
 * 화면 픽셀 폭만큼 부드럽게 끊은 계단 (`step(edge, x)`의 앤티에일리어싱판). 툰 단계·또렷한 하이라이트 경계가 쓴다.
 * 조각 셰이더에서 부른다 (`fwidth`). 부르는 자리에 펼쳐진다.
 */
export const aaStep = (edge: number | Node<'float'>, x: Node<'float'>): Node<'float'> => {
  const w = max(fwidth(x), 1e-4);
  return smoothstep(w.negate().add(edge), w.add(edge), x);
};
