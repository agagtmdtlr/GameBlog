import { GLSL3, LinearFilter, Matrix4, NoBlending, RawShaderMaterial, RedFormat, UnsignedByteType, Vector2, WebGLRenderTarget } from 'three';
import fragment from './ssao.frag?raw';
import { bindPassIO, createPassMaterial, FULLSCREEN_VERTEX, FullscreenQuad, PASS_PRECISION } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { SsaoValues } from './params';

export { SSAO_PARAMS, type SsaoValues } from './params';

/**
 * 화면 공간 둘레 빛 가림(SSAO) 모듈 (2026-12-05 메인 페이지에서 처음 만듦): 틈·구석·물체가 닿는 곳을 어둡게 한다.
 * 깊이로 가림 값을 그림 한 장(R8, 화면 크기)에 모은 뒤, 깊이를 따르는 4 × 4 흐림으로 고르며 입력에 곱한다.
 * 메인 패스 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에, 흐림·빛을 더하는 모듈보다 앞에 두는 것이 알맞다.
 * 표본 수는 만들 때 한 번 읽는다(`apply: 'reload'`).
 */
export function createSsao(values: SsaoValues): ScreenPass {
  const occlusion = new WebGLRenderTarget(1, 1, {
    format: RedFormat,
    type: UnsignedByteType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  const camera = { uProjection: { value: new Matrix4() }, uProjectionInverse: { value: new Matrix4() } };
  const gather = new FullscreenQuad(
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: `${PASS_PRECISION}#define SSAO_GATHER\n#define SAMPLES ${Math.max(1, Math.round(values.samples))}\nin vec2 vUv;\nout vec4 fragColor;\n${fragment}`,
      uniforms: {
        ...camera,
        uDepth: { value: null },
        uTexel: { value: new Vector2() },
        uRadius: { value: 0 },
        uBias: { value: 0 },
        uPower: { value: 1 },
      },
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const composite = new FullscreenQuad(
    createPassMaterial('linear', `#define SSAO_COMPOSITE\n${fragment}`, {
      ...camera,
      uDepth: { value: null },
      uOcclusion: { value: occlusion.texture },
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
      if (occlusion.width !== ctx.size.x || occlusion.height !== ctx.size.y) occlusion.setSize(ctx.size.x, ctx.size.y);
      camera.uProjection.value.copy(ctx.camera.projectionMatrix);
      camera.uProjectionInverse.value.copy(ctx.camera.projectionMatrixInverse);

      const g = gather.material.uniforms;
      g.uDepth.value = ctx.depth;
      (g.uTexel.value as Vector2).set(1 / ctx.size.x, 1 / ctx.size.y);
      g.uRadius.value = values.radius;
      g.uBias.value = values.bias;
      g.uPower.value = values.power;
      gather.draw(ctx.renderer, occlusion);

      const c = composite.material.uniforms;
      bindPassIO(composite.material, ctx, io);
      c.uDepth.value = ctx.depth;
      c.uIntensity.value = values.intensity;
      c.uBlurDepth.value = values.blurDepth;
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      gather.dispose();
      composite.dispose();
      occlusion.dispose();
    },
  };
}
