/**
 * 기준 자리 옮기기 계산 (docs/tools/editor.md). 판 위에 놓인 오브젝트의 값 `[x, y, turn, scale]`을
 * 화면에서 끈 만큼 바꾼다. 판은 놓이는 공간 → 월드 행렬(열 우선 16개)이고, 판 좌표의 z = 0 면이 놓이는 면이다.
 * three.js·DOM 없이 수만 다룬다.
 */
import { invert4, multiply4, transform4, type Ray, type Vec3 } from './pick';

/** 기준 자리 값: 판 좌표 x·y, 판 법선 둘레로 돌린 각(rad, 시계 반대), 고른 크기, 판에서 들어 올린 높이(판 좌표 z) */
export type Placement = readonly [x: number, y: number, turn: number, scale: number, lift: number];

/**
 * 튜닝의 `transform` 값을 기준 자리로 읽는다 (수 넷·다섯이 아니면 `null`, 넷이면 높이 0). 새 배열로 복사한다:
 * 튜닝은 배열 값을 제자리에서 고쳐 쓰므로(uniform이 같은 배열을 쥔다) 끌기 시작 자리처럼 붙잡아 둘 값은 복사해야
 * 끄는 동안 함께 바뀌어 이동량이 쌓이지 않는다 (2026-12-09 추상화 보기에서 끌기가 포인터보다 튀던 버그).
 */
export function readPlacement(value: unknown): Placement | null {
  if (!Array.isArray(value) || (value.length !== 4 && value.length !== 5) || !value.every((v) => typeof v === 'number')) return null;
  return [value[0], value[1], value[2], value[3], value[4] ?? 0];
}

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
  const [x, y, turn, scale, lift] = start;
  switch (tool) {
    case 'move': {
      let nx = x + point[0] - grab[0];
      let ny = y + point[1] - grab[1];
      if (snap) [nx, ny] = [snapTo(nx, SNAP.move), snapTo(ny, SNAP.move)];
      return [nx, ny, turn, scale, lift];
    }
    case 'turn': {
      const from = Math.atan2(grab[1] - y, grab[0] - x);
      const to = Math.atan2(point[1] - y, point[0] - x);
      let next = wrapAngle(turn + to - from);
      if (snap) next = wrapAngle(snapTo(next, SNAP.turn));
      return [x, y, next, scale, lift];
    }
    case 'scale': {
      const from = Math.hypot(grab[0] - x, grab[1] - y);
      const to = Math.hypot(point[0] - x, point[1] - y);
      if (from < 1e-6) return start;
      let next = (scale * to) / from;
      if (snap) next = Math.max(SNAP.scale, snapTo(next, SNAP.scale));
      return [x, y, turn, next, lift];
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

/** 판 위 기준 자리의 좌표계(자리로 옮기고 돌리고 들어 올린 판, 크기는 빼고) → 월드 */
export function placementFrame(frame: readonly number[], placement: Placement): number[] {
  const [x, y, turn, , lift] = placement;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return multiply4(frame, [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, lift, 1]);
}

/** 저장 파일이 길어지지 않게 자리를 줄인다 (x·y·크기·높이는 0.0001, 각은 0.0001 rad) */
export const roundPlacement = (p: Placement): Placement => p.map((v) => Math.round(v * 1e4) / 1e4 || 0) as unknown as Placement;

/** 구 표면 (단계 5, 행성 표면 객체). 값은 `[위도°, 경도°, 방향 rad, 크기]`다 */
export interface Sphere {
  readonly center: Vec3;
  readonly radius: number;
}

/** 놓이는 공간: 판(판 좌표 → 월드 행렬) 또는 구 표면 */
export type PlacementSpace = { readonly kind: 'plane'; readonly frame: readonly number[] } | { readonly kind: 'sphere'; readonly sphere: Sphere };

/** 공간 안의 점: 판은 판 좌표 `[x, y, 0]`, 구는 월드 점 */
export type SpacePoint = Vec3;

const DEG = Math.PI / 180;
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: Vec3): Vec3 => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return length > 1e-12 ? scale3(a, 1 / length) : [0, 1, 0];
};

/**
 * 위도·경도(도)의 표면 방향 (구 가운데 기준 단위 벡터). 위도 90이 +Y, 경도 0이 +Z, 경도 90이 +X다
 * (행성 `surfaceDirection`과 같다).
 */
export function surfaceDirection(latitude: number, longitude: number): Vec3 {
  const lat = latitude * DEG;
  const lon = longitude * DEG;
  return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}

/** 표면 방향의 위도·경도(도). 경도는 (-180, 180] */
export function surfaceLatLon(direction: Vec3): [latitude: number, longitude: number] {
  const [x, y, z] = unit3(direction);
  const latitude = Math.asin(Math.max(-1, Math.min(1, y))) / DEG;
  let longitude = Math.atan2(x, z) / DEG;
  if (longitude <= -180) longitude += 360;
  return [latitude, longitude];
}

/** 경도를 (-180, 180]로 */
export function wrapLongitude(longitude: number): number {
  let l = longitude % 360;
  if (l <= -180) l += 360;
  if (l > 180) l -= 360;
  return l;
}

/**
 * 표면 한 점의 축: 위(`up`, 바깥), 앞(`front`, 방향 0이면 위도 90 쪽 접선을 방향만큼 위 둘레로 오른손 돌림), 옆(`side` = 앞 × 위).
 * 극에서는 앞을 -Z로 둔다.
 */
export function surfaceAxes(latitude: number, longitude: number, heading: number): { up: Vec3; front: Vec3; side: Vec3 } {
  const up = surfaceDirection(latitude, longitude);
  const pole: Vec3 = [0, 1, 0];
  const toward = sub3(pole, scale3(up, dot3(pole, up)));
  const north = Math.hypot(...toward) > 1e-6 ? unit3(toward) : ([0, 0, -1] as Vec3);
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const front = unit3(add3(scale3(north, c), scale3(cross3(up, north), s)));
  return { up, front, side: cross3(front, up) };
}

/** 구 표면 기준 자리의 좌표계 → 월드: 원점은 표면 점, x = 옆, y = 앞, z = 위 (판 위 기준 자리와 같은 꼴) */
export function surfaceFrame(sphere: Sphere, placement: Placement): number[] {
  const [latitude, longitude, heading] = placement;
  const { up, front, side } = surfaceAxes(latitude, longitude, heading);
  const origin = add3(sphere.center, scale3(up, sphere.radius));
  return [...side, 0, ...front, 0, ...up, 0, ...origin, 1];
}

/** 광선이 구에 닿는 가까운 점. 비껴가면 광선에서 구에 가장 가까운 점을 표면으로 내린 점 (지평선 너머로도 끌 수 있게) */
export function sphereHit(ray: Ray, sphere: Sphere): Vec3 {
  const toCenter = sub3(sphere.center, ray.origin);
  const along = dot3(toCenter, ray.direction);
  const closest = add3(ray.origin, scale3(ray.direction, along));
  const miss = sub3(closest, sphere.center);
  const d2 = dot3(miss, miss);
  const r2 = sphere.radius * sphere.radius;
  if (d2 <= r2 && along >= 0) return add3(closest, scale3(ray.direction, -Math.sqrt(r2 - d2)));
  return add3(sphere.center, scale3(unit3(miss), sphere.radius));
}

/** 공간에서 광선이 닿는 점. 판과 나란하거나 뒤쪽이면 `null` */
export function spaceHit(space: PlacementSpace, ray: Ray): SpacePoint | null {
  if (space.kind === 'sphere') return sphereHit(ray, space.sphere);
  const hit = planeHit(ray, space.frame);
  return hit ? [hit[0], hit[1], 0] : null;
}

/** 공간의 점을 월드로 */
export function spacePointToWorld(space: PlacementSpace, point: SpacePoint): Vec3 {
  return space.kind === 'sphere' ? point : framePoints(space.frame, [[point[0], point[1]]])[0];
}

/** 기준 자리 좌표계(자리로 옮기고 돌린 것, 크기는 빼고) → 월드 */
export function placementFrameIn(space: PlacementSpace, placement: Placement): number[] {
  return space.kind === 'sphere' ? surfaceFrame(space.sphere, placement) : placementFrame(space.frame, placement);
}

/** 구 표면 격자 맞춤 (Shift): 위도·경도 1° */
export const SURFACE_SNAP = 1;

/** 축 `axis` 둘레로 `v`를 `angle`만큼 돌린다 (로드리게스) */
function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add3(add3(scale3(v, c), scale3(cross3(axis, v), s)), scale3(axis, dot3(axis, v) * (1 - c)));
}

/**
 * 끌기 한 번의 결과 (판과 구 표면 공용). `grab`·`point`는 `spaceHit`의 점이다.
 * 구 표면에서 옮기기는 누른 점을 지금 점으로 보내는 회전만큼 자리를 돌리고, 돌리기·크기는 기준 자리의 접평면에서 잰다.
 */
export function dragInSpace(space: PlacementSpace, tool: PlaceTool, start: Placement, grab: SpacePoint, point: SpacePoint, snap = false): Placement {
  if (space.kind === 'plane') return dragPlacement(tool, start, [grab[0], grab[1]], [point[0], point[1]], snap);
  const { sphere } = space;
  const [latitude, longitude, heading, scale, lift] = start;
  if (tool === 'move') {
    const from = unit3(sub3(grab, sphere.center));
    const to = unit3(sub3(point, sphere.center));
    const axis = cross3(from, to);
    const sin = Math.hypot(...axis);
    const angle = Math.atan2(sin, dot3(from, to));
    const moved = sin > 1e-9 ? rotate(surfaceDirection(latitude, longitude), scale3(axis, 1 / sin), angle) : surfaceDirection(latitude, longitude);
    let [lat, lon] = surfaceLatLon(moved);
    if (snap) [lat, lon] = [snapTo(lat, SURFACE_SNAP), wrapLongitude(snapTo(lon, SURFACE_SNAP))];
    return [lat, lon, heading, scale, lift];
  }
  // 접평면 좌표 (방향 0의 옆·앞 축): 판 위 돌리기·크기와 같은 계산을 기준 자리 (0, 0) 둘레로 한다
  const { up, front, side } = surfaceAxes(latitude, longitude, 0);
  const origin = add3(sphere.center, scale3(up, sphere.radius));
  const local = (p: Vec3): [number, number] => {
    const d = sub3(p, origin);
    return [dot3(d, side), dot3(d, front)];
  };
  const [, , turn, size] = dragPlacement(tool, [0, 0, heading, scale, 0], local(grab), local(point), snap);
  return [latitude, longitude, turn, size, lift];
}
