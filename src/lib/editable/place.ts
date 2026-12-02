/**
 * 기준 자리 옮기기 계산 (docs/plans/contentEditor.md "5.3", 단계 3). 판 위에 놓인 오브젝트의 값 `[x, y, turn, scale]`을
 * 화면에서 끈 만큼 바꾼다. 판은 놓이는 공간 → 월드 행렬(열 우선 16개)이고, 판 좌표의 z = 0 면이 놓이는 면이다.
 * three.js·DOM 없이 수만 다룬다.
 */
import { invert4, multiply4, transform4, type Ray, type Vec3 } from './pick';

/** 기준 자리 값: 판 좌표 x·y, 판 법선 둘레로 돌린 각(rad, 시계 반대), 고른 크기 */
export type Placement = readonly [x: number, y: number, turn: number, scale: number];

/** 끌어서 바꾸는 것 (편집기 단축키 W·E·R) */
export type PlaceTool = 'move' | 'turn' | 'scale';

/** 광선이 판(z = 0)에 닿는 판 좌표 `[x, y]`. 판과 나란하거나 뒤쪽이면 `null` */
export function planeHit(ray: Ray, frame: readonly number[]): [number, number] | null {
  const inverse = invert4(frame);
  if (!inverse) return null;
  const [ox, oy, oz, ow] = transform4(inverse, ray.origin);
  const [ex, ey, ez, ew] = transform4(inverse, [ray.origin[0] + ray.direction[0], ray.origin[1] + ray.direction[1], ray.origin[2] + ray.direction[2]]);
  const o: Vec3 = [ox / ow, oy / ow, oz / ow];
  const d: Vec3 = [ex / ew - o[0], ey / ew - o[1], ez / ew - o[2]];
  if (Math.abs(d[2]) < 1e-9) return null;
  const t = -o[2] / d[2];
  if (t < 0) return null;
  return [o[0] + d[0] * t, o[1] + d[1] * t];
}

/** 각을 (-π, π]로 */
export function wrapAngle(angle: number): number {
  const turn = 2 * Math.PI;
  let a = angle % turn;
  if (a <= -Math.PI) a += turn;
  if (a > Math.PI) a -= turn;
  return a;
}

/** 격자 맞춤 (Shift): 옮기기 0.05, 돌리기 15°, 크기 0.05 */
export const SNAP = { move: 0.05, turn: Math.PI / 12, scale: 0.05 } as const;

const snapTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * 끌기 한 번의 결과. `start`는 누른 때의 값, `grab`은 누른 점, `point`는 지금 점(둘 다 판 좌표)이다.
 * - 옮기기: 누른 점에서 움직인 만큼 x·y를 더한다.
 * - 돌리기: 기준 자리(x, y) 둘레로 누른 점에서 돈 각만큼 더한다.
 * - 크기: 기준 자리에서 지금 점까지의 거리 ÷ 누른 점까지의 거리를 곱한다.
 */
export function dragPlacement(tool: PlaceTool, start: Placement, grab: readonly [number, number], point: readonly [number, number], snap = false): Placement {
  const [x, y, turn, scale] = start;
  switch (tool) {
    case 'move': {
      let nx = x + point[0] - grab[0];
      let ny = y + point[1] - grab[1];
      if (snap) [nx, ny] = [snapTo(nx, SNAP.move), snapTo(ny, SNAP.move)];
      return [nx, ny, turn, scale];
    }
    case 'turn': {
      const from = Math.atan2(grab[1] - y, grab[0] - x);
      const to = Math.atan2(point[1] - y, point[0] - x);
      let next = wrapAngle(turn + to - from);
      if (snap) next = wrapAngle(snapTo(next, SNAP.turn));
      return [x, y, next, scale];
    }
    case 'scale': {
      const from = Math.hypot(grab[0] - x, grab[1] - y);
      const to = Math.hypot(point[0] - x, point[1] - y);
      if (from < 1e-6) return start;
      let next = (scale * to) / from;
      if (snap) next = Math.max(SNAP.scale, snapTo(next, SNAP.scale));
      return [x, y, turn, next];
    }
  }
}

/** 판 좌표의 점들을 월드로 */
export function framePoints(frame: readonly number[], points: readonly (readonly [number, number])[]): Vec3[] {
  return points.map(([px, py]) => {
    const [x, y, z, w] = transform4(frame, [px, py, 0]);
    return [x / w, y / w, z / w];
  });
}

/** 판 위 기준 자리의 좌표계(자리로 옮기고 돌린 판, 크기는 빼고) → 월드 */
export function placementFrame(frame: readonly number[], placement: Placement): number[] {
  const [x, y, turn] = placement;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return multiply4(frame, [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, 0, 1]);
}

/** 저장 파일이 길어지지 않게 자리를 줄인다 (x·y·크기는 0.0001, 각은 0.0001 rad) */
export const roundPlacement = (p: Placement): Placement => p.map((v) => Math.round(v * 1e4) / 1e4 || 0) as unknown as Placement;
