import { GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoBlending, RawShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import brightFragment from './bright.frag?raw';
import flareFragment from './lensFlare.frag?raw';
import { bindPassIO, createPassMaterial, FULLSCREEN_VERTEX, FullscreenQuad, PASS_PRECISION } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { LensFlareValues } from './params';

export { LENS_FLARE_PARAMS, type LensFlareValues } from './params';

/** 플레어 빛을 장면에 더한다. 알파는 입력 것 그대로다. */
const COMPOSITE = `
uniform sampler2D uFlare;
uniform vec3 uTint;

void main() {
  vec4 scene = screenRead(vUv);
  fragColor = screenWrite(vec4(scene.rgb + texture(uFlare, vUv).rgb * uTint, scene.a));
}
`;

/**
 * 렌즈 플레어 모듈 (2026-12-05 홀로그램 들판에서 처음 만듦): 밝은 점마다 별빛 줄기·번짐, 반대쪽 무지개빛 고스트·고리.
 * 밝은 점 그림(밉맵이 있는 Half-float, 플레어 해상도)을 만들고, 같은 크기의 플레어 그림에 빛을 모은 뒤 입력 위에 더한다.
 * 깊이를 읽지 않고 화면을 휘지 않는다. 휘는 모듈(렌즈 왜곡) 앞에 두면 플레어도 함께 휜다.
 */
export function createLensFlare(values: LensFlareValues): ScreenPass {
  const bright = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
  });
  const flare = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const brightQuad = new FullscreenQuad(
    createPassMaterial('linear', brightFragment, { uSourceTexel: { value: new Vector2() }, uThreshold: { value: 0 }, uSoftness: { value: 0 } }),
  );
  const flareQuad = new FullscreenQuad(
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: `${PASS_PRECISION}in vec2 vUv;\nout vec4 fragColor;\n${flareFragment}`,
      uniforms: {
        uBright: { value: bright.texture },
        uAspect: { value: 1 },
        uRays: { value: 0 },
        uRayAngle: { value: 0 },
        uRayLength: { value: 0 },
        uRayIntensity: { value: 0 },
        uRayRainbow: { value: 0 },
        uGlow: { value: 0 },
        uGhostCount: { value: 0 },
        uGhostSpacing: { value: 0 },
        uGhostIntensity: { value: 0 },
        uHaloWidth: { value: 0 },
        uHaloIntensity: { value: 0 },
        uChroma: { value: 0 },
      },
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const composite = new FullscreenQuad(createPassMaterial('linear', COMPOSITE, { uFlare: { value: flare.texture }, uTint: { value: new Vector3() } }));
  return {
    name: 'lensFlare',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (bright.width !== width || bright.height !== height) {
        bright.setSize(width, height);
        flare.setSize(width, height);
      }

      const b = brightQuad.material.uniforms;
      bindPassIO(brightQuad.material, ctx, io);
      (b.uSourceTexel.value as Vector2).set(1 / ctx.size.x, 1 / ctx.size.y);
      b.uThreshold.value = values.threshold;
      b.uSoftness.value = values.softness;
      brightQuad.draw(ctx.renderer, bright);

      const f = flareQuad.material.uniforms;
      f.uAspect.value = ctx.size.x / ctx.size.y;
      f.uRays.value = Math.round(values.rays);
      f.uRayAngle.value = (values.rayAngle * Math.PI) / 180;
      f.uRayLength.value = values.rayLength;
      f.uRayIntensity.value = values.rayIntensity;
      f.uRayRainbow.value = values.rayRainbow;
      f.uGlow.value = values.glow;
      f.uGhostCount.value = Math.round(values.ghostCount);
      f.uGhostSpacing.value = values.ghostSpacing;
      f.uGhostIntensity.value = values.ghostIntensity;
      f.uHaloWidth.value = values.haloWidth;
      f.uHaloIntensity.value = values.haloIntensity;
      f.uChroma.value = values.chroma;
      flareQuad.draw(ctx.renderer, flare);

      bindPassIO(composite.material, ctx, io);
      (composite.material.uniforms.uTint.value as Vector3).set(...values.tint).multiplyScalar(values.intensity);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      bright.dispose();
      flare.dispose();
      brightQuad.dispose();
      flareQuad.dispose();
      composite.dispose();
    },
  };
}
