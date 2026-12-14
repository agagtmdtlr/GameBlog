import type { Camera, DepthTexture, Texture, Vector2 } from 'three';
import type { RenderTarget, WebGPURenderer } from 'three/webgpu';
import type { ScreenPass } from '../screenPass';

/**
 * 후처리 모듈의 WebGPU(TSL)판 (docs/plans/webgpu.md 단계 6). WebGL `ScreenPass`와 같은 성질·순서 규칙·`post.chain` 튜닝을 쓰고,
 * 입출력은 늘 선형(HDR)이다: 메인 패스도 사이 타깃도 Half-float 선형이고 캔버스로 낼 때 렌더러가 sRGB로 바꾼다.
 * 그래서 WebGL판의 `inputSrgb`·`outputSrgb`·8비트 대체가 없다.
 */
export interface NodePassContext {
  readonly renderer: WebGPURenderer;
  /** 이 모듈이 그리는 픽셀 크기 (내부 해상도면 그리기 버퍼보다 작을 수 있다) */
  readonly size: Vector2;
  /** 메인 패스의 깊이. 켜진 모듈 중 `needsDepth`가 있을 때만 있다 */
  readonly depth: DepthTexture | null;
  readonly camera: Camera & { near: number; far: number };
}

export interface NodePassIO {
  readonly input: Texture;
  /** `null`이면 캔버스 */
  readonly output: RenderTarget | null;
}

/** `ScreenPass`와 성질은 같고 `render`의 입출력만 WebGPU 것이다 */
export interface NodeScreenPass extends Omit<ScreenPass, 'render'> {
  /** WebGL판 `ScreenPass`와 구별하는 표지 (엔진 `setScreenPasses`가 백엔드와 맞는지 본다) */
  readonly tsl: true;
  /**
   * `io.input`을 읽어 `io.output`(`null`이면 캔버스)에 쓴다. display 모듈도 같다: 렌더러는 장면을 선형으로 모아 한 번에 sRGB로 바꾸므로
   * 캔버스 위에 직접 혼합할 수 없어(WebGL판은 sRGB 값에 섞는다), 모듈이 입력을 sRGB로 바꿔 직접 섞고 `srgbToLinear`로 낸다.
   */
  render(ctx: NodePassContext, io: NodePassIO): void;
}
