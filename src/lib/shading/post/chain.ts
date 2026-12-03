import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  type TextureDataType,
  UnsignedByteType,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { bindPassIO, createPassMaterial, FullscreenQuad } from './fullscreen';
import { type ChainPlan, type PassContext, planChain, type ScreenPass, validatePassOrder } from './screenPass';

/** 메인 타깃의 멀티샘플 수. 캔버스의 안티에일리어싱을 대신한다. */
const MAIN_SAMPLES = 4;

/** 입구 변환: 메인 타깃(sRGB)을 그대로 읽어 사이 타깃(선형)에 쓴다. */
const DECODE_FRAGMENT = `
void main() {
  fragColor = screenWrite(screenRead(vUv));
}
`;

/**
 * 스크린 스페이스 후처리 체인 (docs/analysis/screenPass.md). 메인 패스를 MSAA 타깃에 그리게 하고,
 * 켜진 linear 모듈을 사이 타깃(Half-float 선형, 못 만들면 8비트 sRGB)으로 차례로 거쳐 캔버스에 낸 뒤 display 모듈을 덧입힌다.
 *
 * ```ts
 * const chain = new ScreenPassChain([dof, lightShafts]);
 * renderer.setRenderTarget(chain.begin(renderer)); // 켜진 linear 모듈이 없으면 null(캔버스)
 * renderer.render(scene, camera);
 * chain.end(renderer, camera);
 * ```
 * 메인 타깃에는 화면 출력값(sRGB)이 담겨야 한다. three.js 내장 재질은 `writeSrgbToTargets`로 고친다.
 */
export class ScreenPassChain {
  private passes: readonly ScreenPass[] = [];
  private main: WebGLRenderTarget | null = null;
  /** 사이 타깃: [번갈아 쓰는 자리][밉맵 여부] */
  private readonly pool: (WebGLRenderTarget | null)[][] = [
    [null, null],
    [null, null],
  ];
  private readonly size = new Vector2();
  private readonly decodeQuad: FullscreenQuad;
  private hdr: boolean | null = null;
  private plan: ChainPlan | null = null;

  constructor(passes: readonly ScreenPass[] = []) {
    this.setPasses(passes);
    this.decodeQuad = new FullscreenQuad(createPassMaterial('linear', DECODE_FRAGMENT));
  }

  /** 모듈 목록을 바꾼다. 순서 규칙을 어기면 예외를 던진다. 빠진 모듈을 지우지 않는다. */
  setPasses(passes: readonly ScreenPass[]): void {
    validatePassOrder(passes);
    this.passes = [...passes];
  }

  getPasses(): readonly ScreenPass[] {
    return this.passes;
  }

  /** 사이 타깃을 Half-float(선형)로 만들 수 있는지. 처음 `begin`에서 정한다. */
  get supportsHdr(): boolean {
    return this.hdr === true;
  }

  /**
   * 이번 프레임의 차례를 정하고 메인 패스를 그릴 타깃을 돌려준다. 켜진 linear 모듈이 없으면 `null`(캔버스)이다.
   * 돌려준 타깃은 그리기 버퍼 크기이고, 켜진 모듈이 깊이를 읽으면 깊이 텍스처가 붙어 있다.
   */
  begin(renderer: WebGLRenderer): WebGLRenderTarget | null {
    this.hdr ??= renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const plan = planChain(this.passes, this.hdr);
    this.plan = plan;
    if (plan.steps.length === 0) return null;
    renderer.getDrawingBufferSize(this.size);
    const width = this.size.x;
    const height = this.size.y;
    if (this.main && (this.main.depthTexture !== null) !== plan.needsDepth) {
      this.main.depthTexture?.dispose();
      this.main.dispose();
      this.main = null;
    }
    if (!this.main) {
      this.main = new WebGLRenderTarget(width, height, {
        samples: MAIN_SAMPLES,
        depthBuffer: true,
        // 옵션에 undefined를 넘기면 three.js가 깊이 텍스처 설정자를 불러 깨지므로, 필요할 때만 넣는다.
        ...(plan.needsDepth ? { depthTexture: new DepthTexture(width, height) } : {}),
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
      });
    } else if (this.main.width !== width || this.main.height !== height) {
      this.main.setSize(width, height);
    }
    return this.main;
  }

  /** `begin`에서 정한 linear 모듈을 차례로 그려 캔버스에 내고, display 모듈을 덧입힌다. 끝나면 캔버스가 대상이다. */
  end(renderer: WebGLRenderer, camera: PassContext['camera']): void {
    const plan = this.plan ?? planChain(this.passes, this.hdr ?? false);
    this.plan = null;
    renderer.getDrawingBufferSize(this.size);
    const ctx: PassContext = {
      renderer,
      size: this.size,
      depth: plan.steps.length > 0 ? (this.main?.depthTexture ?? null) : null,
      camera,
    };
    if (plan.steps.length > 0 && this.main) {
      let input = this.main.texture;
      let slot = 0;
      if (plan.decode) {
        const target = this.target(slot, true);
        bindPassIO(this.decodeQuad.material, ctx, { input, inputSrgb: true, output: target, outputSrgb: !this.hdr });
        this.decodeQuad.draw(renderer, target);
        input = target.texture;
        slot = 1;
      }
      for (const step of plan.steps) {
        const output = step.last ? null : this.target(slot, step.outputMipmaps);
        step.pass.render(ctx, { input, inputSrgb: step.inputSrgb, output, outputSrgb: step.outputSrgb });
        if (output) {
          input = output.texture;
          slot ^= 1;
        }
      }
    }
    renderer.setRenderTarget(null);
    for (const pass of plan.display) pass.render(ctx, null);
  }

  /** 체인의 타깃과 입구 변환 재질을 지운다. 모듈은 지우지 않는다 (만든 쪽이 지운다). */
  dispose(): void {
    this.main?.depthTexture?.dispose();
    this.main?.dispose();
    this.main = null;
    for (const row of this.pool) {
      for (let i = 0; i < row.length; i++) {
        row[i]?.dispose();
        row[i] = null;
      }
    }
    this.decodeQuad.dispose();
  }

  /** 사이 타깃 하나. 밉맵을 읽는 모듈 앞의 타깃은 밉맵이 있는 것을 따로 둔다. */
  private target(slot: number, mipmaps: boolean): WebGLRenderTarget {
    const row = this.pool[slot];
    const index = mipmaps ? 1 : 0;
    const type: TextureDataType = this.hdr ? HalfFloatType : UnsignedByteType;
    let target = row[index];
    if (!target) {
      target = new WebGLRenderTarget(this.size.x, this.size.y, {
        type,
        depthBuffer: false,
        minFilter: mipmaps ? LinearMipmapLinearFilter : LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: mipmaps,
      });
      row[index] = target;
    } else if (target.width !== this.size.x || target.height !== this.size.y) {
      target.setSize(this.size.x, this.size.y);
    }
    return target;
  }
}

/** 시험·디버그용: 입력을 그대로 옮기는 linear 모듈 */
export function createCopyPass(name = 'copy'): ScreenPass & { enabled: boolean } {
  const quad = new FullscreenQuad(createPassMaterial('linear', DECODE_FRAGMENT));
  return {
    name,
    kind: 'linear',
    enabled: true,
    render(ctx, io) {
      if (!io) return;
      bindPassIO(quad.material, ctx, io);
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
