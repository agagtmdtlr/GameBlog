/**
 * 휴대용 게임기 3D 모델의 치수와 파츠 자리. three.js와 DOM 없이 숫자만 두어 테스트할 수 있다.
 *
 * 단위는 게임기 너비의 1%다 (몸체 100 × 164). 자리는 앞면을 정면에서 본 그림 좌표로 적는다:
 * 왼쪽 위가 (0, 0), x는 오른쪽, y는 아래쪽. 모델 좌표(가운데 원점, y 위, z 앞)로는 `toModel`로 옮긴다.
 * 모델은 `MODEL_SCALE`을 곱해 월드에 놓는다 (몸체 너비 1).
 */

export const MODEL_SCALE = 0.01;

/** 둥근 사각형: 왼쪽 위 자리, 크기, 모서리 반지름(왼쪽 위·오른쪽 위·오른쪽 아래·왼쪽 아래) */
export interface RoundedRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radii: readonly [number, number, number, number];
}

export const BODY = {
  width: 100,
  height: 164,
  /** 앞면에서 뒷면까지 두께 (모서리 깎기 포함) */
  depth: 30,
  /** 앞·뒤 모서리를 둥글게 깎는 크기 */
  bevel: 3,
  radii: [5, 5, 30, 5] as const,
} as const;

/** 앞면 위 테두리 홈과 전원 스위치 자리 */
export const RIDGE_Y = 6;
export const SWITCH: RoundedRect = { x: 9, y: 1.6, width: 16, height: 2.4, radii: [1.2, 1.2, 1.2, 1.2] };

/** 화면 테두리 판과 그 안의 창(액정이 보이는 구멍) */
export const BEZEL: RoundedRect & { readonly depth: number } = {
  x: 8,
  y: 10,
  width: 84,
  height: 70,
  radii: [3.5, 3.5, 13, 3.5],
  depth: 0.9,
};
export const SCREEN: RoundedRect & { readonly recess: number } = {
  x: 22,
  y: 20,
  width: 56,
  height: 50.4,
  radii: [0.4, 0.4, 0.4, 0.4],
  /** 테두리 판 윗면에서 액정까지 들어간 깊이 */
  recess: 0.7,
};

/**
 * 화면 렌즈: 테두리 판 전체를 덮는 반투명한 아크릴 판. 테두리 판 둘레에서 `inset`만큼 안쪽,
 * 테두리 판 윗면에서 `gap` 떠 있고 두께는 `thickness`다. 액정·두 줄·표시등이 그 아래로 비친다.
 */
export const LENS = { inset: 0.6, gap: 0.3, thickness: 0.4 } as const;

/** 테두리 판 위의 두 줄 (위에서부터) */
export const STRIPES = [
  { x: 13, y: 14.2, width: 74, height: 0.7 },
  { x: 13, y: 15.7, width: 74, height: 0.7 },
] as const;

/** 전원 표시등 (가운데, 반지름) */
export const LED = { x: 14.5, y: 41.3, radius: 1.3 } as const;

/** 오림 글자 제목 자리 (왼쪽 위, 높이. 너비는 그림 비율대로) */
export const TITLE = { x: 8, y: 83, height: 9 } as const;

/**
 * 십자 버튼: 가운데, 팔 길이(끝에서 끝)·너비, 둘레 둥근 접시 반지름(십자 구멍 모서리를 감싼다), 튀어나온 높이, 누르면 기우는 각.
 * 구멍과 접시 모양은 `sockets.ts`.
 */
export const DPAD = { x: 23, y: 114, span: 28, arm: 10, well: 16.8, lift: 3.4, tilt: (9 * Math.PI) / 180 } as const;

/** 둥근 A·B 버튼: 가운데, 반지름, 튀어나온 높이와 눌렀을 때 높이. 둘레 구멍과 접시는 `sockets.ts` */
export const FACE_BUTTONS = {
  b: { x: 68.5, y: 116.5 },
  a: { x: 86.5, y: 107.5 },
  radius: 7.5,
  lift: 4.2,
  pressedLift: 1.4,
} as const;

/** 기운 SELECT·START: 가운데, 길이·굵기, 기운 각(정면에서 시계 반대 방향), 높이. 둘레 구멍과 접시는 `sockets.ts` */
export const PILLS = {
  select: { x: 36, y: 138.8 },
  start: { x: 52, y: 138.8 },
  length: 12,
  thickness: 3.6,
  angle: (25 * Math.PI) / 180,
  lift: 2.2,
  pressedLift: 0.6,
} as const;

/** 스피커 구멍 여섯: 묶음 가운데, 구멍 너비·길이·사이, 기운 각 (구멍 모양은 `sockets.ts`) */
export const SPEAKER = { x: 81.6, y: 135.5, count: 6, width: 2.2, length: 15, gap: 2.4, angle: (30 * Math.PI) / 180 } as const;

/** 책상 위에 눕힌 각: 앞으로 눕힌 각, 정면에서 돌린 각(시계 반대) */
export const POSE = { tiltX: (36 * Math.PI) / 180, turnZ: (14 * Math.PI) / 180 } as const;

/** 그림 좌표(왼쪽 위 원점, y 아래) → 모델 좌표(가운데 원점, y 위) */
export function toModel(x: number, y: number): [number, number] {
  return [x - BODY.width / 2, BODY.height / 2 - y];
}

export type DpadDirection = 'up' | 'down' | 'left' | 'right';

/**
 * 십자 버튼 가운데에서 누른 자리(모델 좌표 방향, y 위)로 누른 팔을 고른다.
 * 가운데에 가까우면 더 많이 벗어난 축을 고른다.
 */
export function dpadDirection(dx: number, dy: number): DpadDirection {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'up' : 'down';
}

/**
 * 반지름 `radius`인 공이 세로 시야각 `fovY`(라디안), 화면 비율 `aspect`인 카메라에 들어가는 거리.
 * 좁은 화면에서는 가로 시야각이 더 좁아 그쪽에 맞춘다.
 */
export function fitDistance(radius: number, fovY: number, aspect: number): number {
  const fovX = 2 * Math.atan(Math.tan(fovY / 2) * aspect);
  return radius / Math.sin(Math.min(fovY, fovX) / 2);
}

/**
 * 점들(월드 xyz를 이어 붙인 배열)이 화면에 `fill` 몫만큼 차게 들어가는 카메라 거리.
 * 카메라는 (cx, cy, 거리)에서 -z를 본다. 세로 시야각 `fovY`(라디안), 화면 비율 `aspect`.
 * 몸체를 감싼 공(`fitDistance`)보다 실제 윤곽에 붙여 맞추므로 세로로 긴 화면에서 게임기가 더 크게 보인다.
 */
export function fitPointsDistance(
  points: ArrayLike<number>,
  cx: number,
  cy: number,
  fovY: number,
  aspect: number,
  fill: number,
): number {
  const tanY = Math.tan(fovY / 2) * fill;
  const tanX = Math.tan(fovY / 2) * aspect * fill;
  let distance = 0;
  for (let i = 0; i + 2 < points.length; i += 3) {
    const z = points[i + 2];
    distance = Math.max(distance, z + Math.abs(points[i] - cx) / tanX, z + Math.abs(points[i + 1] - cy) / tanY);
  }
  return distance;
}

/**
 * 너비·높이가 `width` × `height`인 판을 정면에서 볼 때 화면에 `fill` 몫만큼 차게(넘치지 않게) 들어가는 카메라 거리.
 * 로딩 화면에서 액정을 화면 가득 띄울 때 쓴다.
 */
export function fitPlaneDistance(width: number, height: number, fovY: number, aspect: number, fill: number): number {
  const tanY = Math.tan(fovY / 2) * fill;
  return Math.max(height / 2 / tanY, width / 2 / (tanY * aspect));
}

/** 로딩 화면에서 액정이 화면의 좁은 쪽을 채우는 몫 (2026-11-30 사용자 요청). `.handheld-boot`의 92와 같다. */
export const INTRO_FILL = 0.92;

/**
 * 로딩 화면 정면샷 (2026-11-30 사용자 요청): three.js가 뜨기 전 로딩 화면 둘레에 미리 찍어 둔 게임기 정면 그림을 깔아,
 * 3D가 떴을 때 액정 바깥(테두리·케이스·책상)이 갑자기 튀어나오지 않게 한다.
 * 그림은 로딩 화면 카메라와 같은 자리·방향에서 시야각만 넓혀(`spread`배) 찍은 정사각형이다. 카메라 거리는 가로로 넓은 화면
 * (`aspect`, 액정 높이가 화면 높이의 `INTRO_FILL`)의 거리다. 그래서 그림 높이의 `INTRO_FILL / spread`가 액정 높이다.
 */
export const BOOT_SHOT = { spread: 2.6, aspect: 16 / 9, size: 2048 } as const;

/** 천천히 출발해 천천히 멈추는 0~1 곡선 (카메라 무빙) */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}
