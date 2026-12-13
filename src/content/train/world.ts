import type { CameraView } from '../../runtime/frame';
import type { Vec3 } from '../../lib/math/math';
import { TUNED } from './tuning';

/** 구도를 맞춘 참고 화면의 가로:세로. 이보다 좁은 화면은 시야각을 넓혀 가로 범위를 지킨다 */
export const REFERENCE_ASPECT = 736 / 996;
/** 평지의 가운데 (기차 가운데쯤) */
const FLAT_CENTER_Z = -18;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** 기차 한 칸: 상자 가운데, Y축 돌림, 크기(폭, 높이, 길이) */
export interface Car {
  center: Vec3;
  rotationY: number;
  size: Vec3;
}

/** 앞 칸은 원점에서 -Z 쪽으로 뻗고, 뒤 칸은 앞 칸 끝에서 `gap`을 두고 이어진다. 방향 +는 오른쪽(+X) */
export function trainCars(train = TUNED.train): Car[] {
  const { width, height, base, gap } = train;
  const car = (start: [number, number], headingDegrees: number, length: number) => {
    const heading = radians(headingDegrees);
    const dx = Math.sin(heading);
    const dz = -Math.cos(heading);
    return {
      car: {
        center: [start[0] + (dx * length) / 2, base + height / 2, start[1] + (dz * length) / 2] as Vec3,
        rotationY: -heading,
        size: [width, height, length] as Vec3,
      },
      end: [start[0] + dx * (length + gap), start[1] + dz * (length + gap)] as [number, number],
    };
  };
  const front = car([0, 0], train.frontHeadingDegrees, train.frontLength);
  const rear = car(front.end, train.rearHeadingDegrees, train.rearLength);
  return [front.car, rear.car];
}

/** 지형 높이: 기차 둘레는 평지(0)이고, 멀어질수록 완만한 언덕이 솟아 지평선을 만든다 */
export function terrainHeight(x: number, z: number, terrain = TUNED.terrain): number {
  const distance = Math.hypot(x, z - FLAT_CENTER_Z);
  const t = Math.min(1, Math.max(0, (distance - terrain.flatRadius) / terrain.riseDistance));
  const rise = t * t * (3 - 2 * t);
  const wave = 0.55 + 0.3 * Math.sin(x * 0.04 + 2.6) * Math.cos(z * 0.022) + 0.15 * Math.sin((x + z) * 0.055);
  return terrain.hillHeight * rise * wave;
}

/** 고정 카메라. `aspect`는 화면의 가로:세로 */
export function cameraView(aspect: number, camera = TUNED.camera): CameraView {
  const pitch = radians(camera.pitchDegrees);
  const yaw = radians(camera.yawDegrees);
  const [x, y, z] = camera.position;
  const fov = radians(camera.fovDegrees);
  const widen = Math.max(1, REFERENCE_ASPECT / aspect);
  return {
    position: [x, y, z],
    target: [x + Math.sin(yaw) * Math.cos(pitch), y - Math.sin(pitch), z - Math.cos(yaw) * Math.cos(pitch)],
    up: [0, 1, 0],
    fovY: 2 * Math.atan(Math.tan(fov / 2) * widen),
    near: 0.5,
    far: 2000,
  };
}
