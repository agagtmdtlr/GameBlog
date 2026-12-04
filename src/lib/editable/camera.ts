/**
 * 편집기 자유 카메라 계산 (docs/analysis/tuningEditor.md "카메라 바꾸기"). 오브젝트 모드에서 콘텐츠 카메라 대신
 * 편집기가 움직이는 카메라의 자리와 방향이다. three.js·DOM 없이 수만 다룬다.
 *
 * 방향은 쿼터니온 `[x, y, z, w]`(three.js `camera.quaternion`과 같은 순서)이고, 카메라는 제 좌표 -Z를 보고 +Y가 위다.
 * 위쪽 기준(`up`)은 콘텐츠가 정한다: 평평한 콘텐츠는 월드 +Y, 행성은 그 자리의 표면 법선이다. 둘러보기는 기준 위 둘레로
 * 돌고(요) 화면 오른쪽 둘레로 숙이며(피치), 매번 롤을 지워 화면 위가 기준 위 쪽에 오게 한다(수평 맞추기). 요·피치 각을
 * 쌓지 않으므로 기준 위가 자리마다 바뀌어도(행성) 축이 기울지 않는다.
 */
import { boxSize, type Bounds, type Vec3 } from './pick';

/** 회전 쿼터니온 `[x, y, z, w]` (단위) */
export type Quat = readonly [x: number, y: number, z: number, w: number];

/** 자유 카메라 자리: 월드 위치와 방향 */
export interface CameraPose {
  readonly position: Vec3;
  readonly orientation: Quat;
}

/** 월드 +Y (평평한 콘텐츠의 위쪽 기준) */
export const WORLD_UP: Vec3 = [0, 1, 0];

/** 기준 위에서 보는 방향이 기울 수 있는 끝(±89°). 바로 위·아래를 보면 오른쪽이 정해지지 않는다 */
export const MAX_PITCH = (89 * Math.PI) / 180;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scaled = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: Vec3): Vec3 | null => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return length > 1e-9 ? scaled(a, 1 / length) : null;
};

/** 쿼터니온 곱 `a × b` (b를 먼저 돌리고 a를 돌린다) */
function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

/** 단위 축 `axis` 둘레로 `angle`(rad, 오른손) 돌리는 쿼터니온 */
function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/** 벡터를 돌린다 */
function quatRotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const u: Vec3 = [x, y, z];
  const t = scaled(cross(u, v), 2);
  return plus(plus(v, scaled(t, w)), cross(u, t));
}

/** 정규 직교 축(오른쪽, 위, 뒤 = 카메라 +X, +Y, +Z)의 회전 쿼터니온 */
function quatFromBasis(right: Vec3, up: Vec3, back: Vec3): Quat {
  const [m00, m10, m20] = right;
  const [m01, m11, m21] = up;
  const [m02, m12, m22] = back;
  const trace = m00 + m11 + m22;
  let q: [number, number, number, number];
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  const length = Math.hypot(...q);
  return q.map((v) => v / length) as unknown as Quat;
}

/** 보는 방향 (단위 벡터) */
export const poseForward = (pose: Pick<CameraPose, 'orientation'>): Vec3 => quatRotate(pose.orientation, [0, 0, -1]);

/** 화면 오른쪽 (단위 벡터) */
export const poseRight = (pose: Pick<CameraPose, 'orientation'>): Vec3 => quatRotate(pose.orientation, [1, 0, 0]);

/** 화면 위쪽 (단위 벡터) */
export const poseUp = (pose: Pick<CameraPose, 'orientation'>): Vec3 => quatRotate(pose.orientation, [0, 1, 0]);

/**
 * 보는 방향과 기준 위로 수평 맞춘 방향을 만든다: 보는 방향을 기준 위에서 ±89° 안으로 자르고 롤은 0.
 * 보는 방향이 0이거나 기준 위와 나란하면 `fallbackRight`(화면 오른쪽 쪽)로 수평 방향을 정한다.
 */
function levelOrientation(forward: Vec3, up: Vec3, fallbackRight: Vec3 = [1, 0, 0]): Quat {
  const u = unit(up) ?? WORLD_UP;
  const f = unit(forward);
  // 수평 앞(기준 위에 수직)과 기울기
  let horizontal = f ? unit(plus(f, scaled(u, -dot(f, u)))) : null;
  if (!horizontal) horizontal = unit(cross(u, fallbackRight)) ?? unit(cross(u, [0, 0, 1])) ?? [1, 0, 0];
  const elevation = f ? Math.asin(Math.max(-1, Math.min(1, dot(f, u)))) : 0;
  const pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, elevation));
  const look = plus(scaled(horizontal, Math.cos(pitch)), scaled(u, Math.sin(pitch)));
  const right = unit(cross(look, u))!;
  return quatFromBasis(right, cross(right, look), scaled(look, -1));
}

/** 방향은 그대로 두고 기준 위로 수평 맞춘다 (자리를 옮겨 기준 위가 바뀌었을 때) */
export function levelPose(pose: CameraPose, up: Vec3 = WORLD_UP): CameraPose {
  return { position: pose.position, orientation: levelOrientation(poseForward(pose), up, poseRight(pose)) };
}

/** 위치와 보는 방향으로 자리를 만든다 (기준 위로 수평 맞춤). 방향이 0이면 기준 위에 수직인 쪽을 본다 */
export function poseFromForward(position: Vec3, forward: Vec3, up: Vec3 = WORLD_UP): CameraPose {
  return { position: [...position], orientation: levelOrientation(forward, up) };
}

/** 고개 돌리기 (rad): 기준 위 둘레로 `dYaw`(왼쪽 +), 화면 오른쪽 둘레로 `dPitch`(위 +). 피치는 ±89°에서 멈춘다 */
export function lookPose(pose: CameraPose, dYaw: number, dPitch: number, up: Vec3 = WORLD_UP): CameraPose {
  const u = unit(up) ?? WORLD_UP;
  const yawed = quatMultiply(quatFromAxisAngle(u, dYaw), pose.orientation);
  // 지금 기울기에서 목표 기울기(±89° 안)까지만 숙인다: 크게 끌어도 머리 위를 넘어 뒤집히지 않는다
  const forward = poseForward({ orientation: yawed });
  const elevation = Math.asin(Math.max(-1, Math.min(1, dot(forward, u))));
  const target = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, elevation + dPitch));
  const right = poseRight({ orientation: yawed });
  const turned = quatMultiply(quatFromAxisAngle(right, target - elevation), yawed);
  // 수평 맞추기가 롤을 지운다
  return { position: pose.position, orientation: levelOrientation(poseForward({ orientation: turned }), u, right) };
}

/** 카메라 좌표로 옮긴다: x 화면 오른쪽, y 기준 위, z 앞 */
export function movePose(pose: CameraPose, [right, upward, forward]: Vec3, up: Vec3 = WORLD_UP): CameraPose {
  const step = plus(plus(scaled(poseRight(pose), right), scaled(poseForward(pose), forward)), scaled(unit(up) ?? WORLD_UP, upward));
  return { position: plus(pose.position, step), orientation: pose.orientation };
}

/** 화면 평면으로 밀기: x 화면 오른쪽, y 화면 위 (가운데 버튼 끌기) */
export function panPose(pose: CameraPose, dx: number, dy: number): CameraPose {
  return { position: plus(pose.position, plus(scaled(poseRight(pose), dx), scaled(poseUp(pose), dy))), orientation: pose.orientation };
}

/**
 * 상자가 화면에 들어오게 방향은 그대로 두고 물러선다 (F 고른 것 보기). `fovY`는 세로 시야각(rad).
 * 상자를 감싸는 구가 세로 시야의 70%쯤 차게 한다.
 */
export function framePose(pose: CameraPose, box: Bounds, fovY = Math.PI / 3): CameraPose {
  const { size, center } = boxSize(box);
  const radius = Math.max(0.05, Math.hypot(size[0], size[1], size[2]) / 2);
  const distance = radius / Math.sin(Math.min(Math.PI / 2 - 0.01, fovY * 0.35));
  const f = poseForward(pose);
  return { position: [center[0] - f[0] * distance, center[1] - f[1] * distance, center[2] - f[2] * distance], orientation: pose.orientation };
}

/** 장면 크기에 맞춘 날기 빠르기 (월드 단위/초): 상자들을 모두 감싼 대각선의 절반쯤. 상자가 없으면 1 */
export function flySpeed(boxes: readonly Bounds[]): number {
  let min: number[] | null = null;
  let max: number[] | null = null;
  for (const box of boxes) {
    const { size, center } = boxSize(box);
    const lo = center.map((c, i) => c - size[i] / 2);
    const hi = center.map((c, i) => c + size[i] / 2);
    min = min ? min.map((v, i) => Math.min(v, lo[i])) : lo;
    max = max ? max.map((v, i) => Math.max(v, hi[i])) : hi;
  }
  if (!min || !max) return 1;
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return Math.max(0.5, diagonal * 0.5);
}
