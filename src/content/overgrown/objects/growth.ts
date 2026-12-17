import { onDevice, type DeviceFace, type SurfacePoint } from './device';

/**
 * 게임기에 붙어 자란 것들의 자리 (docs/content/overgrown.md "게임기에 붙이기"). 모두 겉면 좌표(`onDevice`)로 적는다.
 * 화면과 버튼은 가리지 않는다 (`overgrown.test.ts`가 앞면의 빈 자리를 지킨다).
 */

type Spot = readonly [face: DeviceFace, u: number, v: number, lift?: number];
const at = (spots: readonly Spot[]): SurfacePoint[] => spots.map(([face, u, v, lift]) => onDevice(face, u, v, lift ?? 0.02));

export interface Vine {
  readonly path: readonly SurfacePoint[];
  readonly radius: number;
  /** 잎 짝 사이 거리와 잎 길이 */
  readonly spacing: number;
  readonly leaf: number;
}

export const VINES: readonly Vine[] = [
  // 왼쪽 옆면 이음새를 타고 올라 윗면 모서리를 넘는 굵은 줄기
  {
    path: at([['left', 0.78, -0.06], ['left', 0.7, 0.14], ['left', 0.5, 0.3], ['left', 0.56, 0.5], ['left', 0.38, 0.68], ['left', 0.46, 0.86], ['left', 0.4, 0.97, 0.03], ['top', 0.03, 0.42, 0.03], ['top', 0.16, 0.5], ['top', 0.32, 0.36], ['top', 0.5, 0.46]]),
    radius: 0.017, spacing: 0.125, leaf: 0.135,
  },
  // 앞 왼쪽 모서리를 타고 오르는 가는 덩굴
  {
    path: at([['left', 0.1, -0.06], ['left', 0.05, 0.1], ['front', 0.03, 0.17], ['front', 0.055, 0.25], ['front', 0.025, 0.33], ['left', 0.04, 0.42], ['left', 0.09, 0.5]]),
    radius: 0.01, spacing: 0.055, leaf: 0.075,
  },
  // 윗면 덤불에서 화면 테두리 오른쪽 위 모서리로 흘러내린다
  {
    path: at([['top', 0.82, 0.3], ['top', 0.93, 0.06, 0.03], ['front', 0.965, 0.96, 0.03], ['front', 0.955, 0.86], ['front', 0.975, 0.76], ['front', 0.96, 0.68]]),
    radius: 0.01, spacing: 0.06, leaf: 0.085,
  },
  // 뒷면을 비스듬히 가로질러 덤불로 올라가는 굵은 줄기와 곁가지
  {
    path: at([['back', 0.12, -0.06], ['back', 0.18, 0.16], ['back', 0.36, 0.3], ['back', 0.34, 0.5], ['back', 0.56, 0.64], ['back', 0.6, 0.84], ['back', 0.74, 0.97, 0.03], ['top', 0.78, 0.86, 0.02]]),
    radius: 0.016, spacing: 0.085, leaf: 0.135,
  },
  {
    path: at([['back', 0.35, 0.42], ['back', 0.2, 0.56], ['back', 0.22, 0.72], ['back', 0.1, 0.86], ['left', 0.93, 0.95]]),
    radius: 0.009, spacing: 0.06, leaf: 0.095,
  },
];

/** 잎 덤불: 겉면에서 부푼 반구에 잎을 채운다 */
export interface Bush {
  readonly at: SurfacePoint;
  readonly radius: number;
  /** 겉면에서 솟은 높이 (반지름의 배수) */
  readonly rise: number;
  readonly leaves: number;
  readonly leaf: number;
}

export const BUSHES: readonly Bush[] = [
  { at: onDevice('top', 0.8, 0.4, -0.04), radius: 0.3, rise: 0.75, leaves: 330, leaf: 0.1 },
  { at: onDevice('top', 0.95, 0.1, -0.05), radius: 0.19, rise: 0.8, leaves: 170, leaf: 0.085 },
  { at: onDevice('top', 0.6, 0.72, -0.04), radius: 0.17, rise: 0.6, leaves: 110, leaf: 0.08 },
  { at: onDevice('top', 0.84, 0.9, -0.06), radius: 0.22, rise: 0.7, leaves: 170, leaf: 0.09 },
];

/** 빨간 갓 버섯: 덤불에서 솟는다 */
export interface Toadstool {
  readonly at: SurfacePoint;
  readonly cap: number;
  readonly stem: number;
  /** 기운 각 (x, z) */
  readonly tilt: readonly [number, number];
}

export const TOADSTOOLS: readonly Toadstool[] = [
  { at: onDevice('top', 0.86, 0.22, 0.08), cap: 0.125, stem: 0.2, tilt: [0.28, -0.16] },
  { at: onDevice('top', 0.74, 0.52, 0.12), cap: 0.1, stem: 0.23, tilt: [-0.08, 0.12] },
  { at: onDevice('top', 0.62, 0.2, -0.01), cap: 0.066, stem: 0.11, tilt: [0.2, 0.3] },
];

/** 선반버섯: 오른쪽 옆면 앞 모서리에 층층이 박힌다 */
export interface Shelf {
  readonly at: SurfacePoint;
  readonly radius: number;
  /** 옆면에서 앞 모서리 쪽으로 돌린 각 */
  readonly turn: number;
}

export const SHELVES: readonly Shelf[] = [
  { at: onDevice('right', 0.07, 0.6, -0.03), radius: 0.13, turn: 0.55 },
  { at: onDevice('right', 0.1, 0.49, -0.03), radius: 0.17, turn: 0.45 },
  { at: onDevice('right', 0.06, 0.385, -0.03), radius: 0.125, turn: 0.6 },
  { at: onDevice('right', 0.12, 0.29, -0.03), radius: 0.155, turn: 0.4 },
];

/** 이끼 뭉치가 덮는 겉면의 띠: 땅 가까이와 식물이 붙은 모서리 */
export interface MossBand {
  readonly face: DeviceFace;
  readonly from: readonly [u: number, v: number];
  readonly to: readonly [u: number, v: number];
  readonly count: number;
  readonly size: number;
}

export const MOSS: readonly MossBand[] = [
  { face: 'front', from: [0.01, 0], to: [0.3, 0.09], count: 120, size: 0.065 },
  { face: 'front', from: [0.8, 0], to: [0.98, 0.13], count: 110, size: 0.065 },
  { face: 'left', from: [0, 0], to: [1, 0.2], count: 260, size: 0.07 },
  { face: 'left', from: [0.4, 0.94], to: [0.9, 1], count: 45, size: 0.045 },
  { face: 'right', from: [0, 0], to: [1, 0.2], count: 220, size: 0.07 },
  { face: 'right', from: [0.1, 0.9], to: [0.8, 1], count: 70, size: 0.05 },
  { face: 'back', from: [0, 0], to: [1, 0.2], count: 200, size: 0.07 },
  { face: 'back', from: [0.5, 0.9], to: [1, 1], count: 60, size: 0.055 },
  { face: 'top', from: [0.02, 0.5], to: [0.55, 0.98], count: 110, size: 0.045 },
  { face: 'top', from: [0.5, 0.1], to: [0.98, 0.95], count: 130, size: 0.055 },
];
