import { DPAD, FACE_BUTTONS, PILLS, SPEAKER, toModel } from './layout';

/**
 * 버튼·스피커 구멍 (2026-12-06 사용자 요청: 좁은 틈과 얕은 접시). three.js 없이 윤곽 점만 만들어 테스트할 수 있다.
 *
 * 구멍 하나는 앞면(z 0)에서 안쪽으로 이렇게 내려간다:
 * 1. 테두리(`rim`): 앞면 뚜껑에 뚫린 윤곽.
 * 2. 입술: 테두리에서 접시 바닥(`floor`, 깊이 `dish`)까지 비스듬히 내려가는 둘레. 접시가 없으면(스피커) 건너뛴다.
 * 3. 접시 바닥: `floor` 윤곽 안, 구멍(`hole`) 밖의 평평한 고리.
 * 4. 구멍 벽: `hole` 윤곽을 깊이 `depth`까지 내린 벽과 짙은 밑바닥 (버튼 아래 고무판).
 *
 * 단위는 `layout.ts`와 같다 (게임기 너비의 1%, 모델 좌표: 가운데 원점, y 위). 윤곽은 모두 시계 반대 방향이다.
 */
export const SOCKET = {
  /** 버튼과 구멍 벽 사이 틈 (실제 약 0.45mm) */
  gap: 0.5,
  /** 구멍 둘레 접시 바닥의 평평한 폭 */
  ledge: 0.3,
  /** 테두리에서 접시 바닥까지 비스듬한 입술의 폭 */
  lip: 0.5,
  /** 접시 깊이 (A·B·SELECT·START) */
  dish: 0.5,
  /** 십자 버튼 접시 깊이 (더 넓고 깊은 둥근 홈) */
  dpadDish: 0.8,
  /** 버튼 구멍 밑바닥 깊이 (앞면에서). 가장 깊이 눌린 버튼 밑(A·B -5.6)보다 깊다 */
  depth: 8,
  /** 스피커 구멍 깊이 */
  speakerDepth: 3,
  /** 둥근 윤곽의 점 수 */
  segments: 64,
} as const;

export type Point = readonly [number, number];

export interface Socket {
  readonly name: string;
  /** 앞면 뚜껑에 뚫린 윤곽 */
  readonly rim: readonly Point[];
  /** 접시 바닥 윤곽 (`rim`과 점 수가 같고 같은 자리에서 시작한다). 없으면 테두리에서 바로 구멍 벽이다 */
  readonly floor?: readonly Point[];
  /** 접시 깊이 (앞면에서) */
  readonly dish: number;
  /** 구멍 윤곽. 각진 모서리는 점을 두 번 넣어 벽이 모서리에서 꺾이게 한다 */
  readonly hole: readonly Point[];
  /** 구멍 밑바닥 깊이 (앞면에서) */
  readonly depth: number;
}

/** 가운데 `c`, 반지름 `r`인 원 */
export function circle(c: Point, r: number, n: number = SOCKET.segments): Point[] {
  return Array.from({ length: n }, (_, i): Point => {
    const t = (i / n) * Math.PI * 2;
    return [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
  });
}

/**
 * 가운데 `c`, 길이 `length`, 굵기 `thickness`, 기운 각 `angle`(시계 반대)인 알약. 크기가 달라도 같은 자리의 점끼리 짝이 맞는다.
 */
export function stadium(c: Point, length: number, thickness: number, angle: number, n: number = SOCKET.segments): Point[] {
  const r = thickness / 2;
  const half = length / 2 - r;
  const perCap = n / 2;
  const local: Point[] = [];
  for (const [side, from] of [
    [1, -Math.PI / 2],
    [-1, Math.PI / 2],
  ] as const) {
    for (let i = 0; i < perCap; i++) {
      const t = from + (i / (perCap - 1)) * Math.PI;
      local.push([side * half + Math.cos(t) * r, Math.sin(t) * r]);
    }
  }
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return local.map(([x, y]): Point => [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]);
}

/** 가운데 `c`, 끝에서 끝 `span`, 팔 너비 `arm`인 십자. 모서리 점을 두 번 넣는다 */
export function cross(c: Point, span: number, arm: number): Point[] {
  const a = arm / 2;
  const s = span / 2;
  const corners: Point[] = [
    [a, -s],
    [a, -a],
    [s, -a],
    [s, a],
    [a, a],
    [a, s],
    [-a, s],
    [-a, a],
    [-s, a],
    [-s, -a],
    [-a, -a],
    [-a, -s],
  ];
  return corners.flatMap(([x, y]): Point[] => [
    [c[0] + x, c[1] + y],
    [c[0] + x, c[1] + y],
  ]);
}

/** 이어진 같은 점을 하나로 줄인다 (면 그리기용) */
export function dedupe(points: readonly Point[]): Point[] {
  return points.filter((p, i) => {
    const q = points[(i + points.length - 1) % points.length];
    return p[0] !== q[0] || p[1] !== q[1];
  });
}

/** 게임기 앞면의 모든 구멍: 십자, A·B, SELECT·START, 스피커 여섯 */
export function handheldSockets(): Socket[] {
  const { gap, ledge, lip } = SOCKET;
  const sockets: Socket[] = [];

  const dpad = toModel(DPAD.x, DPAD.y);
  sockets.push({
    name: 'dpad',
    rim: circle(dpad, DPAD.well),
    floor: circle(dpad, DPAD.well - lip),
    dish: SOCKET.dpadDish,
    hole: cross(dpad, DPAD.span + gap * 2, DPAD.arm + gap * 2),
    depth: SOCKET.depth,
  });

  for (const name of ['a', 'b'] as const) {
    const c = toModel(FACE_BUTTONS[name].x, FACE_BUTTONS[name].y);
    const hole = FACE_BUTTONS.radius + gap;
    sockets.push({
      name,
      rim: circle(c, hole + ledge + lip),
      floor: circle(c, hole + ledge),
      dish: SOCKET.dish,
      hole: circle(c, hole),
      depth: SOCKET.depth,
    });
  }

  for (const name of ['select', 'start'] as const) {
    const c = toModel(PILLS[name].x, PILLS[name].y);
    const pill = (grow: number) => stadium(c, PILLS.length + grow * 2, PILLS.thickness + grow * 2, PILLS.angle);
    sockets.push({
      name,
      rim: pill(gap + ledge + lip),
      floor: pill(gap + ledge),
      dish: SOCKET.dish,
      hole: pill(gap),
      depth: SOCKET.depth,
    });
  }

  // 스피커: 긴 구멍이 묶음 안에서 x로 늘어서고, 묶음이 `angle`만큼 기운다. 구멍의 긴 쪽은 묶음의 y 방향이다.
  const center = toModel(SPEAKER.x, SPEAKER.y);
  const pitch = SPEAKER.width + SPEAKER.gap;
  for (let i = 0; i < SPEAKER.count; i++) {
    const offset = (i - (SPEAKER.count - 1) / 2) * pitch;
    const c: Point = [center[0] + offset * Math.cos(SPEAKER.angle), center[1] + offset * Math.sin(SPEAKER.angle)];
    const slot = stadium(c, SPEAKER.length, SPEAKER.width, SPEAKER.angle + Math.PI / 2, 24);
    sockets.push({ name: `speaker${i}`, rim: slot, dish: 0, hole: slot, depth: SOCKET.speakerDepth });
  }
  return sockets;
}
