import { BODY, MODEL_SCALE } from '../../../lib/handheld/layout';
import type { Vec3 } from '../../../lib/math/math';

/**
 * 땅에 묻힌 게임기의 자세와 겉면 좌표 (docs/content/overgrown.md "게임기에 붙이기"). GPU와 DOM에 의존하지 않는다.
 * 덩굴·버섯·덤불은 이 좌표로 붙어 게임기를 옮기거나 기울여도 함께 움직인다.
 */
export const DEVICE = {
  /** 몸체 두께 (게임기 너비의 1%). 메인 페이지 모델보다 두껍다. 뒤로만 늘어난다 */
  depth: 52,
  /** 밑동이 땅속에 묻힌 깊이 (월드) */
  buried: 0.2,
  /** 뒤로 젖힌 각, 왼쪽 돌 쪽으로 기댄 각 (라디안) */
  leanBack: 0.085,
  leanSide: 0.055,
} as const;

export const DEVICE_HALF_WIDTH = (BODY.width * MODEL_SCALE) / 2;
export const DEVICE_HALF_DEPTH = (DEVICE.depth * MODEL_SCALE) / 2;
export const DEVICE_TOP = BODY.height * MODEL_SCALE - DEVICE.buried;

/** 게임기의 겉면 */
export type DeviceFace = 'front' | 'back' | 'left' | 'right' | 'top';

export interface SurfacePoint {
  readonly position: Vec3;
  readonly normal: Vec3;
}

/**
 * 겉면의 한 점 (게임기 좌표: 밑동이 땅에 닿는 가운데가 원점, y 위, 앞이 +z).
 * - 앞·뒤: `u` (앞에서 볼 때) 왼쪽에서 오른쪽 0~1, `v` 땅 0에서 꼭대기 1
 * - 왼쪽·오른쪽: `u` 앞에서 뒤 0~1, `v` 땅 0에서 꼭대기 1
 * - 위: `u` 왼쪽에서 오른쪽 0~1, `v` 앞에서 뒤 0~1
 * `lift`만큼 겉면에서 띄운다.
 */
export function onDevice(face: DeviceFace, u: number, v: number, lift = 0): SurfacePoint {
  const across = (u - 0.5) * DEVICE_HALF_WIDTH * 2;
  const back = DEVICE_HALF_DEPTH - u * DEVICE_HALF_DEPTH * 2;
  switch (face) {
    case 'front':
      return { position: [across, v * DEVICE_TOP, DEVICE_HALF_DEPTH + lift], normal: [0, 0, 1] };
    case 'back':
      return { position: [across, v * DEVICE_TOP, -DEVICE_HALF_DEPTH - lift], normal: [0, 0, -1] };
    case 'left':
      return { position: [-DEVICE_HALF_WIDTH - lift, v * DEVICE_TOP, back], normal: [-1, 0, 0] };
    case 'right':
      return { position: [DEVICE_HALF_WIDTH + lift, v * DEVICE_TOP, back], normal: [1, 0, 0] };
    case 'top':
      return { position: [across, DEVICE_TOP + lift, DEVICE_HALF_DEPTH - v * DEVICE_HALF_DEPTH * 2], normal: [0, 1, 0] };
  }
}
