import { Vector3 } from 'three';
import { PBR_SCREEN_LIGHTS, type PbrScreenLights } from '../../../../lib/shading';
import { SCREEN_SHADOW } from './screenShadow';
import { TUNED } from '../tuning';

/**
 * 모니터 화면 빛 (2026-12-13 사용자 요청: 창빛·방 빛은 줄이고 모니터 화면 빛이 장면의 주인공 빛이 되게).
 * 두 CRT 화면을 공용 PBR의 화면 빛(앞쪽으로만 퍼지는 작은 면 광원)으로 넣는다. 빛 색은 화면 그림의 평균색을 따른다.
 * 세기·판 크기는 튜닝 `screenLight.intensity`·`size`다 (노을 창빛과 함께 보이게, 2026-12-13 사용자 요청).
 * 두 모니터 빛은 그림자를 드리운다 (`screenShadow.ts`, 2026-12-17 사용자 요청). 천장 등은 그림자 없이 비춘다.
 */

/** 판 크기 (월드, 튜닝 `screenLight.size`, 기본 화면 너비의 반쯤 1.6). 화면 바로 앞이 지나치게 밝지 않게 한다. 재질이 그리기마다 읽는다 */
const SIZE = {
  get value(): number {
    return TUNED.screenLight.size;
  },
  set value(_: number) {
    // 값은 튜닝에서만 바꾼다
  },
};

/** 모든 책상 소품 PBR 재질이 함께 참조하는 화면 빛. `handheldView`가 매 프레임 모니터 자리·방향·화면색을 넣는다 */
export const SCREEN_LIGHTS: PbrScreenLights & { count: { value: number } } = {
  count: { value: 0 },
  positions: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  normals: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3(0, 0, 1)),
  colors: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  size: SIZE,
  shadow: SCREEN_SHADOW,
};

/** 화면 그림의 평균색을 잴 때 줄여 그리는 크기 (픽셀). 한 점으로 줄이면 가운데 몇 픽셀만 읽혀 평균이 아니다 */
export const SCREEN_SAMPLE = { width: 32, height: 24 } as const;

/** sRGB 바이트(0~255) → 선형 값 */
const SRGB_TO_LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * 줄여 그린 화면 그림(RGBA 바이트, `getImageData().data`)의 평균색 (선형 RGB). 빛은 선형으로 더해지므로 픽셀마다 선형으로 풀어 평균한다.
 * 픽셀이 없으면 검정이다.
 */
export function averageLinearColor(rgba: ArrayLike<number>): [number, number, number] {
  const pixels = Math.floor(rgba.length / 4);
  if (!pixels) return [0, 0, 0];
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    r += SRGB_TO_LINEAR[rgba[i]];
    g += SRGB_TO_LINEAR[rgba[i + 1]];
    b += SRGB_TO_LINEAR[rgba[i + 2]];
  }
  return [r / pixels, g / pixels, b / pixels];
}
