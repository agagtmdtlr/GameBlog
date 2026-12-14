import { GLSL3, type IUniform, Matrix4, NearestFilter, NoBlending, RawShaderMaterial, RGBAFormat, UnsignedByteType, Vector2, WebGLRenderTarget } from 'three';
import fragment from './ssao.frag?raw';
import { bindPassIO, createPassMaterial, FULLSCREEN_VERTEX, FullscreenQuad, PASS_PRECISION } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { SsaoValues } from './params';

export { SSAO_PARAMS, type SsaoValues } from './params';

/**
 * 화면 공간 둘레 빛 가림(SSAO) 모듈 (2026-12-05 메인 페이지에서 처음 만듦): 틈·구석·물체가 닿는 곳을 어둡게 한다.
 * 깊이로 가림 값과 뷰 거리를 작은 그림(RGBA8, 그리기 버퍼의 `resolution` 몫 크기)에 모으고, 같은 크기에서 거리를 따르는 4 × 4 흐림으로 무늬를 지운 뒤,
 * 화면 크기에서는 둘레 텍셀 넷만 거리 무게로 섞어 키워 입력에 곱한다. 반 해상도(기본)면 모으기와 흐림이 4분의 1 크기에서 돈다
 * (2026-12-14 사용자 요청: 후처리 줄이기, 후처리 병목 줄이기. 예전에는 화면 크기에서 16번 깊이를 읽어 흐렸다).
 * 메인 패스 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에, 흐림·빛을 더하는 모듈보다 앞에 두는 것이 알맞다.
 * 표본 수는 만들 때 한 번 읽는다(`apply: 'reload'`).
 */
export function createSsao(values: SsaoValues): ScreenPass {
  // 가림 값(R)과 뷰 거리(G·B, 16비트로 나눔). 거리를 담으므로 최근접으로만 읽는다.
  const options = { format: RGBAFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false };
  const occlusion = new WebGLRenderTarget(1, 1, options);
  const blurred = new WebGLRenderTarget(1, 1, options);
  const camera = { uProjectionInverse: { value: new Matrix4() }, uFar: { value: 1 } };
  const lowPass = (defines: string, uniforms: Record<string, IUniform>) =>
    new FullscreenQuad(
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader: `${PASS_PRECISION}${defines}in vec2 vUv;\nout vec4 fragColor;\n${fragment}`,
        uniforms,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
  const gather = lowPass(`#define SSAO_GATHER\n#define SAMPLES ${Math.max(1, Math.round(values.samples))}\n`, {
    ...camera,
    uProjection: { value: new Matrix4() },
    uDepth: { value: null },
    uTexel: { value: new Vector2() },
    uRadius: { value: 0 },
    uBias: { value: 0 },
    uPower: { value: 1 },
  });
  const blur = lowPass('#define SSAO_BLUR\n', {
    ...camera,
    uDepth: { value: null },
    uOcclusion: { value: occlusion.texture },
    uTexel: { value: new Vector2() },
    uBlurDepth: { value: 1 },
  });
  const composite = new FullscreenQuad(
    createPassMaterial('linear', `#define SSAO_COMPOSITE\n${fragment}`, {
      ...camera,
      uDepth: { value: null },
      uOcclusion: { value: blurred.texture },
      uIntensity: { value: 0 },
      uBlurDepth: { value: 1 },
    }),
  );

  return {
    name: 'ssao',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (occlusion.width !== width || occlusion.height !== height) {
        occlusion.setSize(width, height);
        blurred.setSize(width, height);
      }
      camera.uProjectionInverse.value.copy(ctx.camera.projectionMatrixInverse);
      camera.uFar.value = (ctx.camera as { far?: number }).far ?? 1;

      const g = gather.material.uniforms;
      (g.uProjection.value as Matrix4).copy(ctx.camera.projectionMatrix);
      g.uDepth.value = ctx.depth;
      (g.uTexel.value as Vector2).set(1 / width, 1 / height);
      g.uRadius.value = values.radius;
      g.uBias.value = values.bias;
      g.uPower.value = values.power;
      gather.draw(ctx.renderer, occlusion);

      const b = blur.material.uniforms;
      (b.uTexel.value as Vector2).set(1 / width, 1 / height);
      b.uBlurDepth.value = values.blurDepth;
      blur.draw(ctx.renderer, blurred);

      const c = composite.material.uniforms;
      bindPassIO(composite.material, ctx, io);
      c.uDepth.value = ctx.depth;
      c.uIntensity.value = values.intensity;
      c.uBlurDepth.value = values.blurDepth;
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      gather.dispose();
      blur.dispose();
      composite.dispose();
      occlusion.dispose();
      blurred.dispose();
    },
  };
}
