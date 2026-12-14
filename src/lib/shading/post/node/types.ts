import type { Camera, DepthTexture, Texture, Vector2 } from 'three';
import type { RenderTarget, WebGPURenderer } from 'three/webgpu';
import type { PlanPass } from '../screenPass';

/**
 * 후처리 모듈의 WebGPU(TSL)판 (docs/plans/webgpu.md 단계 6). 성질·순서 규칙·`post.chain` 튜닝은 `screenPass.ts`의 것을 쓰고,
 * 입출력은 늘 선형(HDR)이다: 메인 패스도 사이 타깃도 Half-float 선형이고 캔버스로 낼 때 렌더러가 sRGB로 바꾼다.
 * 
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

/** 스크린 패스 모듈 하나 (docs/lib/screenPass.md). 콘텐츠가 모듈을 만들어 체인에 순서대로 넣는다. 체인은 모듈을 빌려 쓰기만 하고 지우지 않는다 */
export interface NodeScreenPass extends PlanPass {
  /** 표지 */
  readonly tsl: true;
  dispose(): void;
  /**
   * `io.input`을 읽어 `io.output`(`null`이면 캔버스)에 쓴다. display 모듈도 같다: 렌더러는 장면을 선형으로 모아 한 번에 sRGB로 바꾸므로
   * 캔버스 위에 직접 혼합할 수 없어, 모듈이 입력을 sRGB로 바꿔 직접 섞고 `srgbToLinear`로 낸다.
   */
  render(ctx: NodePassContext, io: NodePassIO): void;
}
