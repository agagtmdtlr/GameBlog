import { DepthTexture, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Vector2 } from 'three';
import { Fn, uniform, vec2, vec4 } from 'three/tsl';
import { RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { type ChainPlan, planChain, scaledSize, scaledStepCount, validatePassOrder } from '../screenPass';
import { NodePassQuad, vUv } from './quad';
import type { NodePassContext, NodeScreenPass } from './types';

/** 메인 타깃의 멀티샘플 수. 캔버스의 안티에일리어싱을 대신한다. */
const MAIN_SAMPLES = 4;

/**
 * 스크린 스페이스 후처리 체인의 WebGPU(TSL)판 (docs/lib/screenPass.md "WebGPU판"). WebGL `ScreenPassChain`과 같은 쓰임이다:
 *
 * ```ts
 * const chain = new NodeScreenPassChain([lensDistortion, filmLook]);
 * renderer.setRenderTarget(chain.begin(renderer)); // 켜진 linear 모듈이 없으면 null(캔버스)
 * renderer.render(scene, camera);
 * chain.end(renderer, camera);
 * ```
 * 메인 패스부터 사이 타깃까지 모두 Half-float 선형이다 (WebGPU는 늘 쓸 수 있다). 메인 타깃에는 렌더러가 내는 선형 값이 담기고,
 * 캔버스로 나갈 때 렌더러가 sRGB로 바꾼다. 내부 해상도(`renderScale`)와 키우기는 WebGL판과 같다.
 */
export class NodeScreenPassChain {
  private passes: readonly NodeScreenPass[] = [];
  private main: RenderTarget | null = null;
  /** 사이 타깃: [번갈아 쓰는 자리][밉맵 여부] */
  private readonly pool: (RenderTarget | null)[][] = [
    [null, null],
    [null, null],
  ];
  /** 내부 해상도 크기의 사이 타깃 */
  private readonly scaledPool: (RenderTarget | null)[][] = [
    [null, null],
    [null, null],
  ];
  private readonly size = new Vector2();
  private readonly scaledSize = new Vector2();
  private readonly decodeQuad: NodePassQuad;
  private readonly upscaleQuad: NodePassQuad;
  private readonly sourceTexel = uniform(new Vector2());
  private readonly sharpness = uniform(0);
  /** 메인 패스를 그리는 크기의 그리기 버퍼에 대한 몫 (0.25~1). 1이면 키우기 단계가 없다. 다음 `begin`부터 든다 */
  renderScale = 1;
  /** 키울 때 선명하게 하는 정도 (0이면 쌍선형만) */
  upscaleSharpness = 0.5;
  private scaled = false;
  private plan: ChainPlan<NodeScreenPass> | null = null;

  constructor(passes: readonly NodeScreenPass[] = []) {
    this.setPasses(passes);
    this.decodeQuad = new NodePassQuad();
    this.decodeQuad.material.fragmentNode = Fn(() => this.decodeQuad.read(vUv))();
    this.upscaleQuad = new NodePassQuad();
    this.upscaleQuad.material.fragmentNode = this.upscaleNode();
  }

  /** 키우기: 작은 그림을 쌍선형으로 읽고 상하좌우 네 이웃과 견줘 조금 선명하게 한다 (이웃의 최솟값~최댓값으로 잘라 테두리에 테가 지지 않게) */
  private upscaleNode() {
    const q = this.upscaleQuad;
    return Fn(() => {
      const center = q.read(vUv);
      const n = q.read(vUv.add(vec2(0, this.sourceTexel.y))).rgb;
      const s = q.read(vUv.sub(vec2(0, this.sourceTexel.y))).rgb;
      const e = q.read(vUv.add(vec2(this.sourceTexel.x, 0))).rgb;
      const w = q.read(vUv.sub(vec2(this.sourceTexel.x, 0))).rgb;
      const lo = center.rgb.min(n.min(s).min(e.min(w)));
      const hi = center.rgb.max(n.max(s).max(e.max(w)));
      const sharp = center.rgb.add(center.rgb.mul(4).sub(n.add(s).add(e).add(w)).mul(0.25).mul(this.sharpness));
      return vec4(sharp.clamp(lo, hi), center.a);
    })();
  }

  /** 모듈 목록을 바꾼다. 순서 규칙을 어기면 예외를 던진다. 빠진 모듈을 지우지 않는다. */
  setPasses(passes: readonly NodeScreenPass[]): void {
    validatePassOrder(passes);
    this.passes = [...passes];
  }

  getPasses(): readonly NodeScreenPass[] {
    return this.passes;
  }

  /** 이번 프레임의 차례를 정하고 메인 패스를 그릴 타깃을 돌려준다. 켜진 linear 모듈이 없으면 `null`(캔버스)이다. */
  begin(renderer: WebGPURenderer): RenderTarget | null {
    const plan = planChain(this.passes, true);
    this.plan = plan;
    // display 모듈도 장면을 입력으로 읽으므로 켜져 있으면 메인 타깃에 그린다.
    if (plan.steps.length === 0 && plan.display.length === 0) return null;
    renderer.getDrawingBufferSize(this.size);
    // 내부 해상도는 linear 모듈이 있을 때만 쓴다 (display만 있으면 키우기가 없다)
    const [width, height] = plan.steps.length > 0 ? scaledSize(this.size.x, this.size.y, this.renderScale) : [this.size.x, this.size.y];
    this.scaled = width !== this.size.x || height !== this.size.y;
    this.scaledSize.set(width, height);
    if (this.main && (this.main.depthTexture !== null) !== plan.needsDepth) {
      this.main.depthTexture?.dispose();
      this.main.dispose();
      this.main = null;
    }
    if (!this.main) {
      this.main = new RenderTarget(width, height, {
        type: HalfFloatType,
        samples: MAIN_SAMPLES,
        depthBuffer: true,
        ...(plan.needsDepth ? { depthTexture: new DepthTexture(width, height, FloatType) } : {}),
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
  end(renderer: WebGPURenderer, camera: NodePassContext['camera']): void {
    const plan = this.plan ?? planChain(this.passes, true);
    this.plan = null;
    renderer.getDrawingBufferSize(this.size);
    const depth = plan.steps.length > 0 ? (this.main?.depthTexture ?? null) : null;
    const display = plan.display.length;
    const ctx: NodePassContext = { renderer, size: this.size, depth, camera };
    if (this.main && (plan.steps.length > 0 || display > 0)) {
      const scaled = this.scaled && this.main.width === this.scaledSize.x && this.main.height === this.scaledSize.y;
      const scaledCtx: NodePassContext = scaled ? { renderer, size: this.scaledSize, depth, camera } : ctx;
      // 내부 해상도면 앞 `count`개는 작은 크기로 돌고 그 뒤에 키운다. 아니면 키우기가 없다.
      const count = scaled ? scaledStepCount(plan.steps) : plan.steps.length;
      let input = this.main.texture;
      let slot = 0;
      if (plan.decode && plan.steps.length > 0) {
        // 메인 타깃은 멀티샘플이라 밉맵이 없다: 첫 모듈이 밉맵을 읽으면 밉맵이 있는 타깃으로 한 번 옮긴다.
        const target = this.target(slot, true, scaled);
        this.decodeQuad.bind({ input, output: target });
        this.decodeQuad.draw(renderer, target);
        input = target.texture;
        slot = 1;
      }
      plan.steps.forEach((step, i) => {
        if (scaled && i === count) {
          // 키우기: 작은 그림을 그리기 버퍼 크기 타깃(이 모듈의 입력)으로
          const target = this.target(slot, step.pass.needsMipmaps === true, false);
          this.upscale(renderer, input, target);
          input = target.texture;
          slot ^= 1;
        }
        const small = scaled && i < count;
        // 작은 크기로 도는 마지막 모듈은 캔버스가 아니라 키우기 앞 타깃에 쓴다.
        const toCanvas = step.last && !small && display === 0;
        // 바로 뒤가 키우기면 다음 모듈은 키운 타깃을 읽으니 이 출력에는 밉맵이 필요 없다.
        const mipmaps = step.outputMipmaps && !(small && i + 1 === count);
        const output = toCanvas ? null : this.target(slot, mipmaps, small);
        step.pass.render(small ? scaledCtx : ctx, { input, output });
        if (output) {
          input = output.texture;
          slot ^= 1;
        }
      });
      // 깊이를 읽는 모듈이 맨 끝이면 키우기가 캔버스에 쓴다.
      if (scaled && count === plan.steps.length && plan.steps.length > 0) {
        const output = display > 0 ? this.target(slot, false, false) : null;
        this.upscale(renderer, input, output);
        if (output) {
          input = output.texture;
          slot ^= 1;
        }
      }
      // display 모듈: 앞 결과를 읽어 차례로 덧입힌다. 마지막은 캔버스에 쓴다.
      plan.display.forEach((pass, i) => {
        const output = i === display - 1 ? null : this.target(slot, false, false);
        pass.render(ctx, { input, output });
        if (output) {
          input = output.texture;
          slot ^= 1;
        }
      });
    }
    renderer.setRenderTarget(null);
  }

  private upscale(renderer: WebGPURenderer, input: RenderTarget['texture'], output: RenderTarget | null): void {
    this.upscaleQuad.bind({ input, output });
    (this.sourceTexel.value as Vector2).set(1 / this.scaledSize.x, 1 / this.scaledSize.y);
    this.sharpness.value = this.upscaleSharpness;
    this.upscaleQuad.draw(renderer, output);
  }

  /** 체인의 타깃과 입구 변환·키우기 재질을 지운다. 모듈은 지우지 않는다 (만든 쪽이 지운다). */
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
  private target(slot: number, mipmaps: boolean, scaled = false): RenderTarget {
    const row = (scaled ? this.scaledPool : this.pool)[slot];
    const size = scaled ? this.scaledSize : this.size;
    const index = mipmaps ? 1 : 0;
    let target = row[index];
    if (!target) {
      target = new RenderTarget(size.x, size.y, {
        type: HalfFloatType,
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
export function createNodeCopyPass(name = 'copy'): NodeScreenPass & { enabled: boolean } {
  const quad = new NodePassQuad();
  quad.material.fragmentNode = Fn(() => quad.read(vUv))();
  return {
    tsl: true,
    name,
    kind: 'linear',
    enabled: true,
    render(ctx, io) {
      quad.bind(io);
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
