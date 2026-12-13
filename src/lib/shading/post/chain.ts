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
import {
  type ChainPlan,
  type PassContext,
  type PassIO,
  planChain,
  scaledSize,
  scaledStepCount,
  type ScreenPass,
  validatePassOrder,
} from './screenPass';

/** 메인 타깃의 멀티샘플 수. 캔버스의 안티에일리어싱을 대신한다. */
const MAIN_SAMPLES = 4;

/** 입구 변환: 메인 타깃(sRGB)을 그대로 읽어 사이 타깃(선형)에 쓴다. */
const DECODE_FRAGMENT = `
void main() {
  fragColor = screenWrite(screenRead(vUv));
}
`;

/**
 * 키우기: 내부 해상도로 그린 결과를 그리기 버퍼 크기로 쌍선형으로 읽고, 상하좌우 네 이웃(작은 그림의 텍셀)과 견줘 조금 선명하게 한다.
 * 선명하게 한 값은 이웃의 최솟값~최댓값으로 잘라 테두리에 테가 지지 않게 한다 (FSR1 RCAS와 비슷한 생각을 아주 줄인 것).
 */
const UPSCALE_FRAGMENT = `
uniform vec2 uSourceTexel;
uniform float uSharpness;

void main() {
  vec4 center = screenRead(vUv);
  if (uSharpness <= 0.0) {
    fragColor = screenWrite(center);
    return;
  }
  vec3 n = screenRead(vUv + vec2(0.0, uSourceTexel.y)).rgb;
  vec3 s = screenRead(vUv - vec2(0.0, uSourceTexel.y)).rgb;
  vec3 e = screenRead(vUv + vec2(uSourceTexel.x, 0.0)).rgb;
  vec3 w = screenRead(vUv - vec2(uSourceTexel.x, 0.0)).rgb;
  vec3 lo = min(center.rgb, min(min(n, s), min(e, w)));
  vec3 hi = max(center.rgb, max(max(n, s), max(e, w)));
  vec3 sharp = center.rgb + (4.0 * center.rgb - (n + s + e + w)) * 0.25 * uSharpness;
  fragColor = screenWrite(vec4(clamp(sharp, lo, hi), center.a));
}
`;

/**
 * 스크린 스페이스 후처리 체인 (docs/lib/screenPass.md). 메인 패스를 MSAA 타깃에 그리게 하고,
 * 켜진 linear 모듈을 사이 타깃(Half-float 선형, 못 만들면 8비트 sRGB)으로 차례로 거쳐 캔버스에 낸 뒤 display 모듈을 덧입힌다.
 *
 * ```ts
 * const chain = new ScreenPassChain([dof, lightShafts]);
 * renderer.setRenderTarget(chain.begin(renderer)); // 켜진 linear 모듈이 없으면 null(캔버스)
 * renderer.render(scene, camera);
 * chain.end(renderer, camera);
 * ```
 * 메인 타깃에는 화면 출력값(sRGB)이 담겨야 한다. three.js 내장 재질은 `writeSrgbToTargets`로 고친다.
 *
 * 내부 해상도 (`renderScale`, 2026-12-14 사용자 요청: GPU 줄이기): 1보다 작으면 메인 타깃을 그리기 버퍼 × 배율 크기로 만들고,
 * 마지막 `needsDepth` 모듈까지 그 크기로 돌린 뒤(`scaledStepCount`) 키우기 단계가 그리기 버퍼 크기로 키운다.
 * 뒤 모듈(제목·레트로·필름 룩 등)과 display 모듈은 그리기 버퍼 크기 그대로다. 켜진 linear 모듈이 없으면 메인 패스를 캔버스에 바로 그리므로 배율이 들지 않는다.
 */
export class ScreenPassChain {
  private passes: readonly ScreenPass[] = [];
  private main: WebGLRenderTarget | null = null;
  /** 사이 타깃: [번갈아 쓰는 자리][밉맵 여부] */
  private readonly pool: (WebGLRenderTarget | null)[][] = [
    [null, null],
    [null, null],
  ];
  /** 내부 해상도 크기의 사이 타깃: [번갈아 쓰는 자리][밉맵 여부] */
  private readonly scaledPool: (WebGLRenderTarget | null)[][] = [
    [null, null],
    [null, null],
  ];
  private readonly size = new Vector2();
  private readonly scaledSize = new Vector2();
  private readonly decodeQuad: FullscreenQuad;
  private readonly upscaleQuad: FullscreenQuad;
  /** 메인 패스를 그리는 크기의 그리기 버퍼에 대한 몫 (0.25~1). 1이면 키우기 단계가 없다. 다음 `begin`부터 든다 */
  renderScale = 1;
  /** 키울 때 선명하게 하는 정도 (0이면 쌍선형만) */
  upscaleSharpness = 0.5;
  /** 이번 프레임 메인 타깃이 내부 해상도인지 (`begin`이 정한다) */
  private scaled = false;
  private hdr: boolean | null = null;
  private plan: ChainPlan | null = null;

  constructor(passes: readonly ScreenPass[] = []) {
    this.setPasses(passes);
    this.decodeQuad = new FullscreenQuad(createPassMaterial('linear', DECODE_FRAGMENT));
    this.upscaleQuad = new FullscreenQuad(
      createPassMaterial('linear', UPSCALE_FRAGMENT, { uSourceTexel: { value: new Vector2() }, uSharpness: { value: 0 } }),
    );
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
    const [width, height] = scaledSize(this.size.x, this.size.y, this.renderScale);
    this.scaled = width !== this.size.x || height !== this.size.y;
    this.scaledSize.set(width, height);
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
    const depth = plan.steps.length > 0 ? (this.main?.depthTexture ?? null) : null;
    const ctx: PassContext = { renderer, size: this.size, depth, camera };
    if (plan.steps.length > 0 && this.main) {
      const scaled = this.scaled && this.main.width === this.scaledSize.x && this.main.height === this.scaledSize.y;
      const scaledCtx: PassContext = scaled ? { renderer, size: this.scaledSize, depth, camera } : ctx;
      // 내부 해상도면 앞 `count`개는 작은 크기로 돌고 그 뒤에 키운다. 아니면 키우기가 없다.
      const count = scaled ? scaledStepCount(plan.steps) : plan.steps.length;
      let input = this.main.texture;
      let inputSrgb = true;
      let slot = 0;
      if (plan.decode) {
        const target = this.target(slot, true, scaled);
        bindPassIO(this.decodeQuad.material, scaledCtx, { input, inputSrgb: true, output: target, outputSrgb: !this.hdr });
        this.decodeQuad.draw(renderer, target);
        input = target.texture;
        inputSrgb = !this.hdr;
        slot = 1;
      }
      plan.steps.forEach((step, i) => {
        if (scaled && i === count) {
          // 키우기: 작은 그림을 그리기 버퍼 크기 타깃(이 모듈의 입력)으로
          const target = this.target(slot, step.pass.needsMipmaps === true, false);
          this.upscale(ctx, { input, inputSrgb, output: target, outputSrgb: !this.hdr });
          input = target.texture;
          inputSrgb = !this.hdr;
          slot ^= 1;
        }
        const small = scaled && i < count;
        // 작은 크기로 도는 마지막 모듈은 캔버스가 아니라 키우기 앞 타깃에 쓴다.
        const toCanvas = step.last && !small;
        // 바로 뒤가 키우기면 다음 모듈은 키운 타깃을 읽으니 이 출력에는 밉맵이 필요 없다.
        const mipmaps = step.outputMipmaps && !(small && i + 1 === count);
        const output = toCanvas ? null : this.target(slot, mipmaps, small);
        const io: PassIO = { input, inputSrgb, output, outputSrgb: toCanvas || !this.hdr };
        step.pass.render(small ? scaledCtx : ctx, io);
        if (output) {
          input = output.texture;
          inputSrgb = !this.hdr;
          slot ^= 1;
        }
      });
      // 깊이를 읽는 모듈이 맨 끝이면 키우기가 캔버스에 쓴다.
      if (scaled && count === plan.steps.length) this.upscale(ctx, { input, inputSrgb, output: null, outputSrgb: true });
    }
    renderer.setRenderTarget(null);
    for (const pass of plan.display) pass.render(ctx, null);
  }

  private upscale(ctx: PassContext, io: PassIO): void {
    const material = this.upscaleQuad.material;
    bindPassIO(material, ctx, io);
    (material.uniforms.uSourceTexel.value as Vector2).set(1 / this.scaledSize.x, 1 / this.scaledSize.y);
    material.uniforms.uSharpness.value = this.upscaleSharpness;
    this.upscaleQuad.draw(ctx.renderer, io.output);
  }

  /** 체인의 타깃과 입구 변환 재질을 지운다. 모듈은 지우지 않는다 (만든 쪽이 지운다). */
  dispose(): void {
    this.main?.depthTexture?.dispose();
    this.main?.dispose();
    this.main = null;
    for (const row of [...this.pool, ...this.scaledPool]) {
      for (let i = 0; i < row.length; i++) {
        row[i]?.dispose();
        row[i] = null;
      }
    }
    this.decodeQuad.dispose();
    this.upscaleQuad.dispose();
  }

  /** 사이 타깃 하나. 밉맵을 읽는 모듈 앞의 타깃은 밉맵이 있는 것을 따로 둔다. `scaled`면 내부 해상도 크기다. */
  private target(slot: number, mipmaps: boolean, scaled = false): WebGLRenderTarget {
    const row = (scaled ? this.scaledPool : this.pool)[slot];
    const size = scaled ? this.scaledSize : this.size;
    const index = mipmaps ? 1 : 0;
    const type: TextureDataType = this.hdr ? HalfFloatType : UnsignedByteType;
    let target = row[index];
    if (!target) {
      target = new WebGLRenderTarget(size.x, size.y, {
        type,
        depthBuffer: false,
        minFilter: mipmaps ? LinearMipmapLinearFilter : LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: mipmaps,
      });
      row[index] = target;
    } else if (target.width !== size.x || target.height !== size.y) {
      target.setSize(size.x, size.y);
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
