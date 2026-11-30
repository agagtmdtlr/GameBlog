/**
 * 어항의 모양과 그 안의 움직임 (three.js·DOM 없음).
 * 좌표는 어항 구의 가운데가 원점, y가 위다. 단위 1은 어항 바깥 반지름이고 실제로는 12cm쯤이다 (`METERS_PER_UNIT`).
 * 셰이더(`shaders/aquarium.frag`)가 같은 값을 uniform으로 받아 빛을 추적한다.
 */

export type Vec3 = [number, number, number];

/** 단위 1의 미터. 탁자 나무결 같은 절차 무늬의 크기를 맞출 때 쓴다. */
export const METERS_PER_UNIT = 0.12;

export const BOWL = {
  /** 유리 바깥 반지름 */
  outer: 1,
  /** 유리 안쪽 반지름 (두께 0.03 = 3.6mm) */
  inner: 0.97,
  /** 이 높이 위는 잘려 열린 입구다. */
  cut: 0.68,
  /** 물 높이 (잔잔할 때) */
  water: 0.38,
  /** 자갈 바닥 높이 (자갈 알 아래쪽) */
  gravel: -0.66,
  /** 탁자 윗면 높이: 구의 바닥이 닿는다. */
  table: -1,
} as const;

/** 높이 `y`에서 구 반지름 `radius`의 가로 단면 반지름 */
export const sliceRadius = (radius: number, y: number): number => Math.sqrt(Math.max(0, radius * radius - y * y));

/** 물 표면 원의 반지름 (안쪽 유리에 닿는 곳) */
export const WATER_RADIUS = sliceRadius(BOWL.inner, BOWL.water);

/** 자갈 알의 가장 높은 곳 (`BOWL.gravel` 위로) */
export const GRAVEL_RELIEF = 0.07;

/** 물고기 몸 반 길이 (주둥이 ~ 꼬리 끝, 가장 먼 곳) 와 몸 반 높이 */
export const FISH_HALF_LENGTH = 0.21;
export const FISH_HALF_HEIGHT = 0.07;

interface FishSwim {
  /** 도는 반지름과 그 흔들림 */
  radius: number;
  radiusSwing: number;
  /** 헤엄 높이와 그 흔들림 */
  height: number;
  heightSwing: number;
  /** 한 바퀴 각속도 (라디안/초, 음수면 반대로 돈다) */
  speed: number;
  /** 시작 각 */
  offset: number;
}

/** 물고기 두 마리의 헤엄 길. 물 안에서 유리·자갈·수면에 닿지 않는다 (`fishbowl.test.ts`). */
export const FISH: readonly FishSwim[] = [
  { radius: 0.42, radiusSwing: 0.08, height: -0.06, heightSwing: 0.05, speed: 0.32, offset: 0 },
  { radius: 0.3, radiusSwing: 0.1, height: 0.13, heightSwing: 0.06, speed: -0.24, offset: 2.4 },
];

export interface FishPose {
  position: Vec3;
  /** 머리가 보는 방향 (단위 벡터) */
  heading: Vec3;
  /** 꼬리 치기 위상 (라디안) */
  wiggle: number;
}

function fishPosition(swim: FishSwim, time: number): Vec3 {
  const angle = swim.offset + swim.speed * time;
  const radius = swim.radius + swim.radiusSwing * Math.sin(time * 0.23 + swim.offset * 1.7);
  const y = swim.height + swim.heightSwing * Math.sin(time * 0.41 + swim.offset);
  return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
}

/** `index`번 물고기의 `time`초 때 자리와 방향 */
export function fishPose(index: number, time: number): FishPose {
  const swim = FISH[index];
  const position = fishPosition(swim, time);
  const ahead = fishPosition(swim, time + 0.05);
  const d: Vec3 = [ahead[0] - position[0], ahead[1] - position[1], ahead[2] - position[2]];
  const length = Math.hypot(d[0], d[1], d[2]) || 1;
  return {
    position,
    heading: [d[0] / length, d[1] / length, d[2] / length],
    wiggle: time * (7 + Math.abs(swim.speed) * 6) + swim.offset,
  };
}

/** 수초 무리 가운데 (자갈 위, 뒤쪽 벽 가까이) */
export const PLANTS = { x: -0.26, z: -0.42, height: 0.34 } as const;

/** 물결 한 번 (누른 자리에서 퍼진다) */
export interface Ripple {
  x: number;
  z: number;
  /** 시작한 시각 (초) */
  start: number;
}

/** 동시에 퍼지는 물결 수 (셰이더 `uRipples` 길이) */
export const MAX_RIPPLES = 4;
/** 물결이 사라지는 시간 (초) */
export const RIPPLE_SECONDS = 4;

/**
 * 광선이 물 표면(잔잔한 평면)에 닿는 자리. 위에서 내려오는 광선만 보고, 표면 원 밖이면 `null`.
 * 입구 가장자리 유리 너머로 누른 것도 물 위로 친다 (굴절은 보지 않는다).
 */
export function hitWater(origin: Vec3, direction: Vec3): { x: number; z: number } | null {
  if (direction[1] >= 0 || origin[1] <= BOWL.water) return null;
  const t = (BOWL.water - origin[1]) / direction[1];
  const x = origin[0] + direction[0] * t;
  const z = origin[2] + direction[2] * t;
  return Math.hypot(x, z) < WATER_RADIUS ? { x, z } : null;
}
