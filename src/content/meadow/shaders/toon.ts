import { dot, float, Fn, fwidth, max, mix, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** 초원 층들의 툰 단계: 경계를 `fwidth`만큼 부드럽게 끊는다 (GLSL 길의 `toonDiffuse`) */
const TOON_EDGES = [0.06, 0.32, 0.68] as const;
const TOON_STEPS = vec3(0.4, 0.35, 0.25);

const toonStep = (edge: number, x: Node<'float'>) => {
  const w = max(fwidth(x), 1e-4);
  return smoothstep(w.negate().add(edge), w.add(edge), x);
};

export const toonDiffuse = Fn(([x]: [Node<'float'>]) => dot(TOON_STEPS, vec3(toonStep(TOON_EDGES[0], x), toonStep(TOON_EDGES[1], x), toonStep(TOON_EDGES[2], x))));

/** 흐린 날의 회색 빛에 맞춰 채도를 낮춘다 (1이면 그대로) */
export const desaturate = (color: Node<'vec3'>, saturation: Node<'float'>) => mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, saturation);

export const PI = float(Math.PI);
