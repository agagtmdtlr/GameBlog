/**
 * 지형 높이표 (docs/content/giantHand.md "지형"). 깊이(z) 줄마다 가로(x) 자리의 높이를 적고 사이는 직선으로 잇는다.
 * GPU와 DOM에 의존하지 않는다.
 */
import { CAMERA, rayThrough, type Vec3 } from './view';

/** 가로 자리 (x, 작은 쪽부터) */
export const COLUMNS = [-16, -8, -4, -2, 0, 2, 3, 4, 8, 16];

/** [z, 가로 자리마다의 높이]. 앞(카메라 쪽)에서 뒤로 */
export const ROWS: readonly (readonly [number, readonly number[]])[] = [
  [0, [0.8, 0.6, 0.5, 0.4, 0, -0.4, -0.5, -0.6, -0.8, -1]],
  [-4, [1.6, 1.2, 0.8, 0.5, 0, -0.3, -0.4, -0.5, -0.8, -1]],
  [-6.5, [2.8, 2.2, 1.3, 0.55, 0, -0.15, -0.2, -0.25, -0.5, -0.8]],
  [-8.5, [4.2, 3.6, 2.6, 1.2, 0.05, 0, 0.1, 0.15, 0, -0.3]],
  [-11, [6, 5, 3.6, 2.4, 0.5, 0.6, 0.8, 0.8, 0.6, 0.2]],
  [-13.5, [7.5, 6, 3.4, 2, 1.45, 1.5, 1.5, 1.4, 1.1, 0.8]],
  [-16, [9, 7, 4.4, 3.2, 2.6, 2.3, 2.1, 1.9, 1.5, 1.2]],
  [-19, [11, 9, 7, 5.6, 4.6, 3.8, 3.3, 2.9, 2.2, 2]],
  [-22, [13, 11.5, 10, 9, 8, 6.6, 5.3, 4.4, 3, 2.6]],
  [-25, [10, 9, 8, 7, 6, 4.5, 3.6, 2.8, 1.5, 1]],
];

/** 산비탈(바위)이 시작하는 깊이. 이보다 앞은 풀밭이다. */
export const MOUNTAIN_Z = -13.5;

function between(values: readonly number[], x: number): { i: number; t: number } {
  const last = values.length - 2;
  let i = 0;
  while (i < last && x > values[i + 1]) i++;
  const t = (x - values[i]) / (values[i + 1] - values[i]);
  return { i, t: Math.min(1, Math.max(0, t)) };
}

const ROW_Z = ROWS.map(([z]) => -z);

/** 자리 (x, z)의 땅 높이 */
export function groundHeight(x: number, z: number): number {
  const column = between(COLUMNS, x);
  const row = between(ROW_Z, -z);
  const sample = (r: number) => {
    const heights = ROWS[r][1];
    return heights[column.i] + (heights[column.i + 1] - heights[column.i]) * column.t;
  };
  return sample(row.i) + (sample(row.i + 1) - sample(row.i)) * row.t;
}

/** 원화 픽셀 (u, v)에 보이는 땅 자리. 땅에 닿지 않으면(하늘) `null` */
export function groundAt(u: number, v: number): Vec3 | null {
  const ray = rayThrough(u, v);
  const pointAt = (depth: number): Vec3 => [
    CAMERA.position[0] + ray[0] * depth,
    CAMERA.position[1] + ray[1] * depth,
    CAMERA.position[2] + ray[2] * depth,
  ];
  for (let depth = 1; depth < 28; depth += 0.02) {
    const [x, y, z] = pointAt(depth);
    if (y <= groundHeight(x, z)) return [x, groundHeight(x, z), z];
  }
  return null;
}
