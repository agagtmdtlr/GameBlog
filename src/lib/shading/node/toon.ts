import { dot, Fn, max, select, step } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** 공용 툰 음영의 TSL판 (GLSL `chunks/toon.glsl`과 같은 식) */

/** 빛의 양(N·L)을 경계 두 개에서 끊어 세 단계 밝기로 만든다. edges = (밝음 시작, 중간 시작), levels = (밝음, 중간, 어두움) */
export const toonShade = Fn(([ndl, edges, levels]: [Node<'float'>, Node<'vec2'>, Node<'vec3'>]) =>
  select(ndl.greaterThan(edges.x), levels.x, select(ndl.greaterThan(edges.y), levels.y, levels.z)),
);

/** 빛 쪽 가장자리의 얇은 밝은 띠 (0 또는 1). n, view는 정규화한 법선과 표면→카메라 방향 */
export const toonRim = Fn(([n, view, ndl, edge, minLight]: [Node<'vec3'>, Node<'vec3'>, Node<'float'>, Node<'float'>, Node<'float'>]) =>
  step(edge, max(dot(n, view), 0).oneMinus()).mul(step(minLight, ndl)),
);
