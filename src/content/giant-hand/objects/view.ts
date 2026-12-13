/**
 * 원화의 화면 좌표와 3D 자리를 잇는 고정 카메라 계산 (docs/content/giantHand.md "구도를 맞추는 방법"). GPU와 DOM에 의존하지 않는다.
 * 원화는 736×1308 세로 그림이고, 배치는 모두 그 픽셀 좌표(u 오른쪽, v 아래)와 깊이(시선 방향 거리)로 적는다.
 */
export type Vec3 = [number, number, number];

export const FRAME = { width: 736, height: 1308 };

/** 카메라: 눈 자리에서 -Z를 향해 `pitch`(라디안)만큼 내려다본다 */
export const CAMERA = {
  position: [0, 4.05, 0] as Vec3,
  pitch: (16 * Math.PI) / 180,
  /** 원화 구도를 잡을 때의 세로 시야각(도) */
  fovDegrees: 40,
};

const FOCAL = FRAME.height / 2 / Math.tan((CAMERA.fovDegrees * Math.PI) / 360);
const FORWARD: Vec3 = [0, -Math.sin(CAMERA.pitch), -Math.cos(CAMERA.pitch)];
const UP: Vec3 = [0, Math.cos(CAMERA.pitch), -Math.sin(CAMERA.pitch)];

/** 카메라에서 원화 픽셀로 가는 반직선. 깊이 1만큼 나아간 벡터라 `눈 + 방향 × 깊이`가 그 깊이의 자리다. */
export function rayThrough(u: number, v: number): Vec3 {
  const x = (u - FRAME.width / 2) / FOCAL;
  const y = (FRAME.height / 2 - v) / FOCAL;
  return [x, FORWARD[1] + UP[1] * y, FORWARD[2] + UP[2] * y];
}

/** 원화 픽셀 (u, v)에 깊이 `depth`로 보이는 3D 자리 */
export function at(u: number, v: number, depth: number): Vec3 {
  const ray = rayThrough(u, v);
  const [x, y, z] = CAMERA.position;
  return [x + ray[0] * depth, y + ray[1] * depth, z + ray[2] * depth];
}

/** 원화 픽셀 (u, v)가 높이 `height`인 수평면과 만나는 자리 */
export function onPlane(u: number, v: number, height: number): Vec3 {
  const depth = (height - CAMERA.position[1]) / rayThrough(u, v)[1];
  return at(u, v, depth);
}

/** 깊이 `depth`에서 원화의 `pixels`가 차지하는 3D 길이 */
export function lengthAt(pixels: number, depth: number): number {
  return (pixels * depth) / FOCAL;
}

/** 3D 자리를 원화 픽셀과 깊이로 되돌린다 (`at`의 반대) */
export function project(point: Vec3): { u: number; v: number; depth: number } {
  const d = point.map((value, i) => value - CAMERA.position[i]);
  const depth = d[1] * FORWARD[1] + d[2] * FORWARD[2];
  const up = d[1] * UP[1] + d[2] * UP[2];
  return { u: FRAME.width / 2 + (d[0] / depth) * FOCAL, v: FRAME.height / 2 - (up / depth) * FOCAL, depth };
}
