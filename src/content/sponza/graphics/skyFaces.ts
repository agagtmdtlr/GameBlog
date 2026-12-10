import type { Vec3 } from '../../../lib/math/math';

const FACE_SIZE = 64;

/** 큐브 면(px, nx, py, ny, pz, nz)의 픽셀 자리 (-1~1)에서 그 방향의 높이 성분 y */
function directionY(face: number, v: number): number {
  if (face === 2) return 1;
  if (face === 3) return -1;
  // 옆면은 캔버스 아래로 갈수록 -y다. 방향 (±1, -v, …)의 y 성분을 길이로 나눈 대략값.
  return -v / Math.hypot(1, v);
}

const toByte = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255);

/**
 * 하늘 상자의 여섯 면: 지평선 색에서 꼭대기 색으로 올라가는 그라데이션 (화면 출력값 sRGB).
 * 지평선 아래는 지평선 색을 조금 어둡게 둔다 (아트리움 벽에 가려 거의 보이지 않는다).
 */
export function skyFaces(zenith: Vec3, horizon: Vec3): HTMLCanvasElement[] {
  return Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement('canvas');
    canvas.width = FACE_SIZE;
    canvas.height = FACE_SIZE;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(FACE_SIZE, FACE_SIZE);
    for (let y = 0; y < FACE_SIZE; y++) {
      const v = ((y + 0.5) / FACE_SIZE) * 2 - 1;
      for (let x = 0; x < FACE_SIZE; x++) {
        const u = ((x + 0.5) / FACE_SIZE) * 2 - 1;
        // 꼭대기·바닥 면은 가운데에서 멀수록 지평선 쪽이다.
        const height = face === 2 || face === 3 ? directionY(face, 0) / Math.hypot(1, u, v) : directionY(face, v);
        const t = Math.pow(Math.max(0, height), 0.6);
        const shade = height < 0 ? 0.85 : 1;
        const i = (y * FACE_SIZE + x) * 4;
        for (let c = 0; c < 3; c++) image.data[i + c] = toByte((horizon[c] + (zenith[c] - horizon[c]) * t) * shade);
        image.data[i + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  });
}
