import { clamp, dot, Fn, log2, mat3, max, mix, pow, step, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 색 변환의 TSL판 (GLSL `chunks/color.glsl`과 같은 식). WebGPU 길은 렌더러 출력이 sRGB로 바꾸므로 (결정 W2)
 * sRGB 값으로 계산하는 스타일(툰·외곽선)은 마지막에 `srgbToLinear`로 되돌려 내면 화면에 그 값이 그대로 나온다.
 */

export const srgbToLinear = Fn(([c]: [Node<'vec3'>]) => mix(c.div(12.92), pow(c.add(0.055).div(1.055), vec3(2.4)), step(0.04045, c)));

export const linearToSrgb = Fn(([c]: [Node<'vec3'>]) => mix(c.mul(12.92), pow(c, vec3(1 / 2.4)).mul(1.055).sub(0.055), step(0.0031308, c)));

/** Rec.709 휘도 (선형 RGB 무게). 부르는 자리에 펼쳐진다 */
export const luminance = (c: Node<'vec3'>): Node<'float'> => dot(c, vec3(0.2126, 0.7152, 0.0722));

/** 채도를 `saturation`배로 (0 회색, 1 그대로). 휘도를 지키며 회색 쪽으로 섞는다 */
export const adjustSaturation = (c: Node<'vec3'>, saturation: Node<'float'>): Node<'vec3'> => mix(vec3(luminance(c)), c, saturation);

/**
 * sRGB 값을 렌더러에 줄 선형 색으로 낸다 (결정 W2: 렌더러가 마지막에 sRGB로 바꾸므로 화면에는 `srgb`가 그대로 나온다).
 * sRGB로 계산하는 셰이더의 마지막 줄이다.
 */
export const emitSrgb = (srgb: Node<'vec3'>, alpha: Node<'float'> | number = 1): Node<'vec4'> => vec4(srgbToLinear(srgb), alpha);

/** ACES 근사식 (Narkowicz). three.js `ACESFilmicToneMapping`과 다르다 */
export const acesFilm = Fn(([x]: [Node<'vec3'>]) => x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1));

// GLSL mat3처럼 열 셋으로 만든다 (TSL에 숫자 아홉을 주면 행 순서로 읽는다)
const AGX_SRGB_TO_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.088), vec3(0.0433, 0.0113, 0.8956));
const AGX_REC2020_TO_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const AGX_INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
const AGX_OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));

/** AgX 대비(`agxFilm`의 `contrast`)가 움직이지 않는 시그모이드 값. 선형 0.2쯤(중간 밝기)이라 그보다 어두운 곳만 어두워지고 밝은 곳은 조금 밝아진다 */
export const AGX_CONTRAST_PIVOT = 0.6;

/**
 * AgX 톤 매핑 (GLSL `agxFilm`과 같은 식). 선형 sRGB를 받아 선형 sRGB(0~1)를 낸다. `saturation`은 시그모이드 뒤 채도.
 * `contrast`는 시그모이드 값을 `AGX_CONTRAST_PIVOT` 둘레로 거듭제곱한다 (1이면 그대로, Blender punchy의 power와 같은 꾀를 가운데에 고정).
 * 2026-12-17 사용자 요청(그늘이 밝다): AgX는 어두운 쪽을 ACES보다 화면 값으로 두 배쯤 밝게 내서, 그늘만 눌러 대비를 되살린다.
 */
export const agxFilm = Fn(([input, saturation, contrast]: [Node<'vec3'>, Node<'float'>, Node<'float'>]) => {
  const minEv = -12.47393;
  const maxEv = 4.026069;
  const c = AGX_INSET.mul(AGX_SRGB_TO_REC2020.mul(input)).toVar();
  c.assign(clamp(log2(max(c, vec3(1e-10))).sub(minEv).div(maxEv - minEv), 0, 1));
  const x2 = c.mul(c);
  const x4 = x2.mul(x2);
  c.assign(x4.mul(x2).mul(15.5).sub(x4.mul(c).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(c).mul(6.868)).add(x2.mul(0.4298)).add(c.mul(0.1191)).sub(0.00232));
  c.assign(pow(max(c, vec3(0)).div(AGX_CONTRAST_PIVOT), vec3(contrast)).mul(AGX_CONTRAST_PIVOT));
  const luma = luminance(c);
  c.assign(c.sub(luma).mul(saturation).add(luma));
  c.assign(pow(max(AGX_OUTSET.mul(c), vec3(0)), vec3(2.2)));
  return clamp(AGX_REC2020_TO_SRGB.mul(c), 0, 1);
});

/** 선형 색을 ACES 근사식으로 톤 매핑해 화면 출력값(sRGB)으로 (툰·안개를 sRGB로 섞는 층들이 쓴다) */
export const toDisplay = (linear: Node<'vec3'>): Node<'vec3'> => linearToSrgb(acesFilm(linear));
