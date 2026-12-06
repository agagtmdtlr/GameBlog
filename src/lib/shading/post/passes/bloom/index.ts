import { GLSL3, HalfFloatType, LinearFilter, NoBlending, RawShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type Texture } from 'three';
import bloomFragment from './bloom.frag?raw';
import { bindPassIO, createPassMaterial, FULLSCREEN_VERTEX, FullscreenQuad, PASS_PRECISION } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { BloomValues } from './params';

export { BLOOM_PARAMS, type BloomValues } from './params';

/** 단은 많아야 이만큼 (튜닝 `levels`의 최대) */
const MAX_LEVELS = 8;

/** 번진 빛을 장면에 더한다. 알파는 입력 것 그대로다. */
const COMPOSITE = `
uniform sampler2D uBloom;
uniform vec3 uTint;

void main() {
  vec4 scene = screenRead(vUv);
  fragColor = screenWrite(vec4(scene.rgb + texture(uBloom, vUv).rgb * uTint, scene.a));
}
`;

function stepMaterial(define: string, uniforms: Record<string, { value: unknown }>): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: `${PASS_PRECISION}#define ${define}\nin vec2 vUv;\nout vec4 fragColor;\n${bloomFragment}`,
    uniforms,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
}

const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

/**
 * 블룸 모듈 (2026-12-05 홀로그램 들판에서 처음 만듦): 밝은 곳의 빛이 둘레로 넓고 부드럽게 번진다.
 * 반 크기로 문턱을 넘는 빛만 남긴 뒤 단마다 반씩 줄이고(13탭), 작은 단부터 텐트 필터로 키워 위 단에 더한 합을 입력에 더한다.
 * 단 타깃은 Half-float이다. 깊이를 읽지 않고 화면을 휘지 않는다.
 */
export function createBloom(values: BloomValues): ScreenPass {
  const down = Array.from({ length: MAX_LEVELS }, target);
  const up = Array.from({ length: MAX_LEVELS }, target);
  const prefilter = new FullscreenQuad(
    createPassMaterial('linear', `#define BLOOM_PREFILTER\n${bloomFragment}`, {
      uSourceTexel: { value: new Vector2() },
      uThreshold: { value: 0 },
      uKnee: { value: 0 },
    }),
  );
  const downQuad = new FullscreenQuad(stepMaterial('BLOOM_DOWN', { uSource: { value: null }, uTexel: { value: new Vector2() } }));
  const upQuad = new FullscreenQuad(
    stepMaterial('BLOOM_UP', { uSource: { value: null }, uBase: { value: null }, uTexel: { value: new Vector2() }, uRadius: { value: 1 } }),
  );
  const composite = new FullscreenQuad(createPassMaterial('linear', COMPOSITE, { uBloom: { value: null }, uTint: { value: new Vector3() } }));

  return {
    name: 'bloom',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const levels = Math.max(1, Math.min(MAX_LEVELS, Math.round(values.levels)));
      let width = ctx.size.x;
      let height = ctx.size.y;
      for (let i = 0; i < levels; i++) {
        width = Math.max(1, Math.round(width / 2));
        height = Math.max(1, Math.round(height / 2));
        if (down[i].width !== width || down[i].height !== height) {
          down[i].setSize(width, height);
          up[i].setSize(width, height);
        }
      }

      const p = prefilter.material.uniforms;
      bindPassIO(prefilter.material, ctx, io);
      (p.uSourceTexel.value as Vector2).set(1 / ctx.size.x, 1 / ctx.size.y);
      p.uThreshold.value = values.threshold;
      p.uKnee.value = Math.max(values.knee, 1e-3);
      prefilter.draw(ctx.renderer, down[0]);

      const d = downQuad.material.uniforms;
      for (let i = 1; i < levels; i++) {
        d.uSource.value = down[i - 1].texture;
        (d.uTexel.value as Vector2).set(1 / down[i - 1].width, 1 / down[i - 1].height);
        downQuad.draw(ctx.renderer, down[i]);
      }

      // 작은 단부터 키워 더한다. 맨 아래 단은 줄인 그림 그대로다.
      const u = upQuad.material.uniforms;
      u.uRadius.value = values.radius;
      let result: Texture = down[levels - 1].texture;
      for (let i = levels - 2; i >= 0; i--) {
        u.uSource.value = result;
        u.uBase.value = down[i].texture;
        (u.uTexel.value as Vector2).set(1 / down[i + 1].width, 1 / down[i + 1].height);
        upQuad.draw(ctx.renderer, up[i]);
        result = up[i].texture;
      }

      bindPassIO(composite.material, ctx, io);
      composite.material.uniforms.uBloom.value = result;
      // 단마다 더했으니 단 수로 나눠, 단 수를 바꿔도 밝기가 크게 튀지 않게 한다.
      (composite.material.uniforms.uTint.value as Vector3).set(...values.tint).multiplyScalar(values.intensity / levels);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      for (const t of [...down, ...up]) t.dispose();
      prefilter.dispose();
      downQuad.dispose();
      upQuad.dispose();
      composite.dispose();
    },
  };
}
