import type { Camera, DepthTexture, Texture, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * 모듈 종류.
 * - `linear`: 앞 모듈의 결과(또는 메인 패스)를 읽어 선형 RGB로 계산하고 다음 타깃(마지막이면 캔버스)에 쓴다.
 * - `display`: 체인 출구 뒤에 캔버스 위에 혼합만 한다. 입력을 읽지 않고, 값은 화면 출력값(sRGB) 기준이다.
 */
export type PassKind = 'linear' | 'display';

/** 모듈이 프레임마다 받는 공통 정보 */
export interface PassContext {
  readonly renderer: WebGLRenderer;
  /** 이 모듈이 그리는 픽셀 크기. 내부 해상도(`ScreenPassChain.renderScale`)를 쓰면 깊이를 읽는 앞 모듈들은 그리기 버퍼보다 작다 */
  readonly size: Vector2;
  /** 메인 패스의 깊이. 켜진 모듈 중 `needsDepth`가 있을 때만 있다. */
  readonly depth: DepthTexture | null;
  /** 메인 패스를 그린 카메라. `near`, `far`, `projectionMatrixInverse`, `matrixWorld`를 읽는다. */
  readonly camera: Camera & { near: number; far: number };
}

/** linear 모듈의 입력과 출력. 색 변환은 체인이 정하고 모듈은 uniform으로 넘기기만 한다 (`bindPassIO`). */
export interface PassIO {
  readonly input: Texture;
  /** 입력이 sRGB 값이면 `true` (메인 패스 결과, 8비트 대체 타깃) */
  readonly inputSrgb: boolean;
  /** `null`이면 캔버스 */
  readonly output: WebGLRenderTarget | null;
  /** 출력을 sRGB로 묶으면 `true` (캔버스, 8비트 대체 타깃) */
  readonly outputSrgb: boolean;
}

/**
 * 스크린 스페이스 후처리 모듈 하나 (docs/lib/screenPass.md). 콘텐츠가 모듈을 만들어 `ScreenPassChain`에 순서대로 넣는다.
 * 체인은 모듈을 빌려 쓰기만 하고 지우지 않는다. 모듈은 만든 쪽이 `dispose`한다 (엔진 `setScreenPasses`는 엔진이 맡는다).
 */
export interface ScreenPass {
  /** 오류 메시지와 튜닝 페이지에 쓰는 이름 */
  readonly name: string;
  readonly kind: PassKind;
  /** 메인 패스 깊이를 읽는다. 체인이 메인 타깃에 깊이 텍스처를 붙인다. */
  readonly needsDepth?: boolean;
  /** 입력을 `screenReadLod`로 흐리게 읽는다. 체인이 입력에 밉맵을 만든다 (linear만). */
  readonly needsMipmaps?: boolean;
  /** 화면 좌표를 휜다. 뒤에 `needsDepth` 모듈이 오면 안 된다. */
  readonly warps?: boolean;
  /** 1을 넘는 값이 필요하다. Half-float 타깃을 못 만드는 기기에서는 꺼진다. */
  readonly needsHdr?: boolean;
  /** 꺼지면 체인이 건너뛴다. 보통 튜닝 페이지의 `enabled` 값을 읽는다. */
  readonly enabled: boolean;
  /** linear는 `io.input`을 읽어 `io.output`에 쓴다. display는 `io`가 `null`이고 캔버스에 혼합한다. */
  render(ctx: PassContext, io: PassIO | null): void;
  dispose(): void;
}

/** 차례를 정하는 데 필요한 모듈 정보 (WebGL `ScreenPass`와 WebGPU `NodeScreenPass`가 함께 쓴다) */
export type PlanPass = PassTraits & Pick<ScreenPass, 'enabled' | 'needsHdr'>;

/** 순서 검사에 쓰는 모듈 성질 (만든 모듈이 아니어도 된다: 모듈 목록 `PASS_MODULES`의 정보) */
export type PassTraits = Pick<ScreenPass, 'name' | 'kind' | 'needsDepth' | 'needsMipmaps' | 'warps'>;

/** 순서 규칙을 어기면 예외를 던진다. 켜짐(`enabled`)과 상관없이 전체 목록으로 검사한다. 같은 이름의 모듈은 한 번만 넣는다. */
export function validatePassOrder(passes: readonly PassTraits[]): void {
  const seen = new Set<string>();
  let warped: PassTraits | null = null;
  let display: PassTraits | null = null;
  for (const pass of passes) {
    if (seen.has(pass.name)) throw new Error(`스크린 패스 ${pass.name}를 두 번 넣었다`);
    seen.add(pass.name);
    if (pass.kind === 'display') {
      if (pass.needsDepth || pass.needsMipmaps || pass.warps) {
        throw new Error(`display 패스 ${pass.name}는 입력을 읽지 않으므로 needsDepth, needsMipmaps, warps를 쓸 수 없다`);
      }
      display ??= pass;
      continue;
    }
    if (display) throw new Error(`linear 패스 ${pass.name}가 display 패스 ${display.name} 뒤에 있다. 덧입히기는 맨 뒤에 둔다`);
    if (pass.needsDepth && warped) {
      throw new Error(`깊이를 읽는 ${pass.name}가 화면을 휘는 ${warped.name} 뒤에 있다. 휜 화면과 깊이의 자리가 어긋난다`);
    }
    if (pass.warps) warped ??= pass;
  }
}

/** linear 모듈 하나를 그리는 방법 */
export interface PassStep<P extends PlanPass = ScreenPass> {
  readonly pass: P;
  readonly inputSrgb: boolean;
  /** `true`면 캔버스에 쓴다 */
  readonly last: boolean;
  readonly outputSrgb: boolean;
  /** 다음 모듈이 밉맵을 읽으므로 출력 타깃에 밉맵을 만든다 */
  readonly outputMipmaps: boolean;
}

/** 한 프레임에 체인이 할 일 (GPU 없이 계산한다) */
export interface ChainPlan<P extends PlanPass = ScreenPass> {
  /** 켜진 linear 모듈 차례. 비면 메인 패스를 캔버스에 바로 그린다. */
  readonly steps: readonly PassStep<P>[];
  /** 첫 모듈이 밉맵을 읽어, 메인 타깃을 밉맵이 있는 사이 타깃으로 옮기는 입구 변환 패스를 앞에 넣는다 */
  readonly decode: boolean;
  /** 메인 타깃에 깊이 텍스처를 붙인다 */
  readonly needsDepth: boolean;
  readonly display: readonly P[];
}

/**
 * 켜진 모듈로 이번 프레임의 차례를 정한다. `hdr`가 `false`면(Half-float 타깃 없음) 사이 타깃은 8비트 sRGB이고 `needsHdr` 모듈은 빠진다.
 * 메인 타깃은 sRGB 값이다. 사이 타깃은 `hdr`면 선형, 아니면 sRGB이고, 마지막(캔버스)은 늘 sRGB다.
 */
export function planChain<P extends PlanPass = ScreenPass>(passes: readonly P[], hdr: boolean): ChainPlan<P> {
  const linear = passes.filter((p) => p.kind === 'linear' && p.enabled && (hdr || !p.needsHdr));
  const display = passes.filter((p) => p.kind === 'display' && p.enabled);
  const decode = linear.length > 0 && linear[0].needsMipmaps === true;
  const steps: PassStep<P>[] = linear.map((pass, i) => {
    const last = i === linear.length - 1;
    const inputSrgb = i === 0 ? !decode || !hdr : !hdr;
    return {
      pass,
      inputSrgb,
      last,
      outputSrgb: last || !hdr,
      outputMipmaps: !last && linear[i + 1].needsMipmaps === true,
    };
  });
  return { steps, decode, needsDepth: linear.some((p) => p.needsDepth === true), display };
}

/**
 * 내부 해상도로 그릴 때 메인 타깃 크기로 도는 앞 모듈 수 (2026-12-14 사용자 요청: GPU 줄이기).
 * 마지막 `needsDepth` 모듈까지는 메인 패스(작은 크기)와 같은 크기로 돌고, 그 뒤에 체인이 그리기 버퍼 크기로 키운다.
 * 깊이를 읽는 모듈이 없으면 0이다 (첫 모듈 앞에서 키운다).
 */
export function scaledStepCount(steps: readonly { pass: Pick<ScreenPass, 'needsDepth'> }[]): number {
  let count = 0;
  steps.forEach((step, i) => {
    if (step.pass.needsDepth) count = i + 1;
  });
  return count;
}

/** 그리기 버퍼 크기에 내부 해상도 배율을 곱한 메인 타깃 크기. 배율은 0.25~1로 자르고 한 변은 적어도 1이다 */
export function scaledSize(width: number, height: number, scale: number): [number, number] {
  const s = Math.min(1, Math.max(0.25, Number.isFinite(scale) ? scale : 1));
  return [Math.max(1, Math.round(width * s)), Math.max(1, Math.round(height * s))];
}
