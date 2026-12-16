import { dot, float, Fn, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { aaStep, adjustSaturation } from '../../../lib/shading/node';

/** 초원 층들의 툰 단계: 경계를 `fwidth`만큼 부드럽게 끊는다 (GLSL 길의 `toonDiffuse`, 공용 `aaStep`) */
const TOON_EDGES = [0.06, 0.32, 0.68] as const;
const TOON_STEPS = vec3(0.4, 0.35, 0.25);

export const toonDiffuse = Fn(([x]: [Node<'float'>]) => dot(TOON_STEPS, vec3(aaStep(TOON_EDGES[0], x), aaStep(TOON_EDGES[1], x), aaStep(TOON_EDGES[2], x))));

/** 흐린 날의 회색 빛에 맞춰 채도를 낮춘다 (1이면 그대로, 공용 `adjustSaturation`) */
export const desaturate = adjustSaturation;

export const PI = float(Math.PI);
