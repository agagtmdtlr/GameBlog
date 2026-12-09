import { WebGLRenderer } from 'three';
import { WebGLUnavailableError, webgl2Available } from '../index';

/** 렌더러 픽셀 비율 상한. 고해상도 화면에서 채움 비용이 너무 커지지 않게 한다 (엔진·메인 페이지와 같은 값). */
export const MAX_PIXEL_RATIO = 2;

/**
 * 3D 미니 게임의 렌더러. `canvas`에 안티에일리어싱을 켜고 픽셀 비율을 `MAX_PIXEL_RATIO`로 묶는다.
 * WebGL2가 없으면 `WebGLUnavailableError`를 던진다 (`main.ts`가 안내로 바꾼다).
 * 그림자·지우기 색처럼 게임마다 다른 설정은 돌려받은 렌더러에 게임이 한다.
 */
export function createGameRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  if (!webgl2Available()) throw new WebGLUnavailableError();
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  return renderer;
}
