import { Fn, mix, pow, step, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 색 변환의 TSL판 (GLSL `chunks/color.glsl`과 같은 식). WebGPU 길은 렌더러 출력이 sRGB로 바꾸므로 (결정 W2)
 * sRGB 값으로 계산하는 스타일(툰·외곽선)은 마지막에 `srgbToLinear`로 되돌려 내면 화면에 그 값이 그대로 나온다.
 */

export const srgbToLinear = Fn(([c]: [Node<'vec3'>]) => mix(c.div(12.92), pow(c.add(0.055).div(1.055), vec3(2.4)), step(0.04045, c)));

export const linearToSrgb = Fn(([c]: [Node<'vec3'>]) => mix(c.mul(12.92), pow(c, vec3(1 / 2.4)).mul(1.055).sub(0.055), step(0.0031308, c)));

/** ACES 근사식 (Narkowicz). three.js `ACESFilmicToneMapping`과 다르다 */
export const acesFilm = Fn(([x]: [Node<'vec3'>]) => x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1));
