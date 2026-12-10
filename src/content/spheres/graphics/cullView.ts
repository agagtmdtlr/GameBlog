import type { CameraView } from '../../../runtime/frame';
import { mat4LookAt, mat4Multiply, mat4Perspective } from '../../../lib/math/math';

/** 한 프레임의 컬링 결과 (개발 콘솔 `__content.spheres.stats`, `__content.shapes.stats`) */
export interface CullStats {
  total: number;
  visible: number;
  cellsInside: number;
  cellsPartial: number;
  cellsOutside: number;
  ranges: number;
  /** 컬링과 버퍼 채우기에 쓴 시간 (밀리초) */
  milliseconds: number;
}

export const emptyStats = (): CullStats => ({ total: 0, visible: 0, cellsInside: 0, cellsPartial: 0, cellsOutside: 0, ranges: 0, milliseconds: 0 });

/**
 * 컬링에 쓰는 투영 × 뷰 행렬. 렌더러와 같은 비율(캔버스 `clientWidth / clientHeight`)로 만들어야
 * 화면 가장자리 개체가 빠지지 않는다.
 */
export function cullMatrix(camera: CameraView, canvas: HTMLCanvasElement): Float32Array {
  const aspect = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
  return mat4Multiply(mat4Perspective(camera.fovY, aspect, camera.near, camera.far), mat4LookAt(camera.position, camera.target, camera.up));
}

export function sameMatrix(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
  return true;
}
