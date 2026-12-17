/** 게임기 치수와 파츠 자리는 공용 모델(`lib/handheld/layout.ts`)이 정한다. 여기에는 책상에 놓는 자세만 둔다. */
export * from '../../../lib/handheld/layout';

/** 책상 위에 눕힌 각: 앞으로 눕힌 각, 정면에서 돌린 각(시계 반대) */
export const POSE = { tiltX: (36 * Math.PI) / 180, turnZ: (14 * Math.PI) / 180 } as const;
