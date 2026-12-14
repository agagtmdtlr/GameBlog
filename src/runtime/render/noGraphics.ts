import type { Graphics } from './graphics';

/**
 * 렌더러 없이 연 콘텐츠의 그래픽 창구 (`GraphicsOptions.optional`, WebGL2를 쓸 수 없을 때).
 * 등록한 것은 그리지 않고, `webgl`·`webgpu`는 `null`이다. 콘텐츠는 이것을 보고 그림 없이 보일 길(메인 페이지의 평면 액정)로 간다.
 */
export class NoGraphics implements Graphics {
  readonly webgl = null;
  readonly webgpu = null;

  constructor(readonly canvas: HTMLCanvasElement) {}

  setSkybox(): void {}
  addLayer(): void {}
  setScreenPasses(): void {}
  viewProjection(): null {
    return null;
  }
}
