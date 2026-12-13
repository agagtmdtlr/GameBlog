import { Vector3 } from 'three';
import { PBR_SCREEN_LIGHTS, type PbrScreenLights } from '../../../../lib/shading';

/**
 * 모니터 화면 빛 (2026-12-13 사용자 요청: 창빛·방 빛은 줄이고 모니터 화면 빛이 장면의 주인공 빛이 되게).
 * 두 CRT 화면을 공용 PBR의 화면 빛(앞쪽으로만 퍼지는 작은 면 광원)으로 넣는다. 빛 색은 화면 그림의 평균색을 따른다.
 */
export const SCREEN_LIGHT = {
  /** 화면 평균색(선형)에 곱하는 세기. 화면에서 거리 1(9cm)인 정면이 받는 밝기다 */
  intensity: 90,
  /** 판 크기 (월드, 화면 너비의 반쯤). 화면 바로 앞이 지나치게 밝지 않게 한다 */
  size: 1.6,
} as const;

/** 모든 책상 소품 PBR 재질이 함께 참조하는 화면 빛. `handheldView`가 매 프레임 모니터 자리·방향·화면색을 넣는다 */
export const SCREEN_LIGHTS: PbrScreenLights & { count: { value: number } } = {
  count: { value: 0 },
  positions: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  normals: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3(0, 0, 1)),
  colors: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  size: SCREEN_LIGHT.size,
};
