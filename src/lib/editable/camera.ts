/**
 * 편집기 자유 카메라 계산 (docs/analysis/tuningEditor.md "카메라 바꾸기"). 오브젝트 모드에서 콘텐츠 카메라 대신
 * 편집기가 움직이는 카메라의 자리와 방향이다. three.js·DOM 없이 수만 다룬다.
 *
 * 방향은 월드 +Y가 위인 요(yaw)·피치(pitch)다. three.js 카메라의 `rotation.set(pitch, yaw, 0)`(순서 `YXZ`)와 같아,
 * 요·피치가 0이면 -Z를 본다.
 */
import { boxSize, type Bounds, type Vec3 } from './pick';

/** 자유 카메라 자리: 월드 위치와 요(+Y 둘레, rad)·피치(위로 +, rad) */
export interface CameraPose {
  readonly position: Vec3;
  readonly yaw: number;
  readonly pitch: number;
}

/** 피치를 이 안(±89°)으로 자른다 (바로 위·아래를 보면 요가 뒤집힌다) */
export const MAX_PITCH = (89 * Math.PI) / 180;

const clampPitch = (pitch: number) => Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));

/** 보는 방향 (단위 벡터) */
export function poseForward({ yaw, pitch }: Pick<CameraPose, 'yaw' | 'pitch'>): Vec3 {
  const c = Math.cos(pitch);
  return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
}

/** 화면 오른쪽 (수평, 단위 벡터) */
export function poseRight({ yaw }: Pick<CameraPose, 'yaw'>): Vec3 {
  return [Math.cos(yaw), 0, -Math.sin(yaw)];
}

/** 화면 위쪽 (보는 방향과 오른쪽에 수직, 단위 벡터) */
export function poseUp(pose: Pick<CameraPose, 'yaw' | 'pitch'>): Vec3 {
  const [fx, fy, fz] = poseForward(pose);
  const [rx, ry, rz] = poseRight(pose);
  return [ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx];
}

/** 위치와 보는 방향으로 자리를 만든다. 방향이 0이면 -Z를 본다 */
export function poseFromForward(position: Vec3, forward: Vec3): CameraPose {
  const [x, y, z] = forward;
  const length = Math.hypot(x, y, z);
  if (length < 1e-9) return { position: [...position], yaw: 0, pitch: 0 };
  return { position: [...position], yaw: Math.atan2(-x, -z), pitch: clampPitch(Math.asin(Math.max(-1, Math.min(1, y / length)))) };
}

/** 고개 돌리기: 요·피치에 더한다 (rad) */
export function lookPose(pose: CameraPose, dYaw: number, dPitch: number): CameraPose {
  return { position: pose.position, yaw: pose.yaw + dYaw, pitch: clampPitch(pose.pitch + dPitch) };
}

/** 카메라 좌표로 옮긴다: x 오른쪽, y 월드 위(+Y), z 앞 */
export function movePose(pose: CameraPose, [right, up, forward]: Vec3): CameraPose {
  const f = poseForward(pose);
  const r = poseRight(pose);
  const [x, y, z] = pose.position;
  return {
    position: [x + r[0] * right + f[0] * forward, y + r[1] * right + f[1] * forward + up, z + r[2] * right + f[2] * forward],
    yaw: pose.yaw,
    pitch: pose.pitch,
  };
}

/** 화면 평면으로 밀기: x 화면 오른쪽, y 화면 위 (가운데 버튼 끌기) */
export function panPose(pose: CameraPose, dx: number, dy: number): CameraPose {
  const r = poseRight(pose);
  const u = poseUp(pose);
  const [x, y, z] = pose.position;
  return { position: [x + r[0] * dx + u[0] * dy, y + r[1] * dx + u[1] * dy, z + r[2] * dx + u[2] * dy], yaw: pose.yaw, pitch: pose.pitch };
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
  return { position: [center[0] - f[0] * distance, center[1] - f[1] * distance, center[2] - f[2] * distance], yaw: pose.yaw, pitch: pose.pitch };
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
