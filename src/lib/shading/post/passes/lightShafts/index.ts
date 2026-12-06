import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  NoBlending,
  type Object3D,
  RawShaderMaterial,
  type Texture,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import lightFragment from './lightShafts.frag?raw';
import { bindPassIO, createPassMaterial, FULLSCREEN_VERTEX, FullscreenQuad, PASS_PRECISION } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { LightShaftsValues } from './params';

export { LIGHT_SHAFTS_PARAMS, type LightShaftsValues } from './params';

/** 빛줄기가 생기는 공간과 빛 (콘텐츠가 넣는다) */
export interface LightShaftsSource {
  /** 빛 상자의 좌표계를 주는 물체. 상자는 이 물체의 좌표로 `min`~`max`다. */
  box: Object3D;
  min: Vector3;
  max: Vector3;
  /** 빛 가림 그림(빨강 채널이 빛)과 월드 → 그림 좌표(xy) 행렬 */
  mask: { texture: Texture; matrix: Matrix4 };
  /** 빛 색 (선형 RGB). `density`를 곱한다. */
  color: readonly [number, number, number];
}

/** 빛 그림을 장면에 더한다. 알파는 입력 것 그대로다. */
const COMPOSITE = `
uniform sampler2D uLight;

void main() {
  vec4 scene = screenRead(vUv);
  fragColor = screenWrite(vec4(scene.rgb + texture(uLight, vUv).rgb, scene.a));
}
`;

/**
 * 부피 빛줄기 모듈 (2026-12-01 메인 페이지에서 처음 만듦): 창 틈새 햇빛처럼 공기 중에 보이는 빛기둥.
 * 메인 패스 깊이를 읽어 작은 Half-float 타깃에 빛 그림을 레이마칭하고(`resolution`), 입력(보통 흐린 장면) 위에 더한다.
 * 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에, 흐림에 묻히지 않게 피사계 심도 뒤에 둔다. 걸음 수는 만들 때 한 번 읽는다.
 */
export function createLightShafts(values: LightShaftsValues, source: LightShaftsSource): ScreenPass {
  const light = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const lightQuad = new FullscreenQuad(
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: `${PASS_PRECISION}#define STEPS ${Math.max(1, Math.round(values.steps))}\nin vec2 vUv;\nout vec4 fragColor;\n${lightFragment}`,
      uniforms: {
        uDepth: { value: null },
        uMask: { value: source.mask.texture },
        uMaskMatrix: { value: source.mask.matrix },
        uProjectionInverse: { value: new Matrix4() },
        uCameraWorld: { value: new Matrix4() },
        uToBox: { value: new Matrix4() },
        uFromBox: { value: new Matrix4() },
        uBoxMin: { value: source.min.clone() },
        uBoxMax: { value: source.max.clone() },
        uNear: { value: 0.1 },
        uFar: { value: 20 },
        uEdgeFade: { value: 0 },
        uFloorBoost: { value: 0 },
        uColor: { value: new Vector3() },
      },
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const composite = new FullscreenQuad(createPassMaterial('linear', COMPOSITE, { uLight: { value: light.texture } }));
  return {
    name: 'lightShafts',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (light.width !== width || light.height !== height) light.setSize(width, height);
      const camera = ctx.camera;
      const u = lightQuad.material.uniforms;
      u.uDepth.value = ctx.depth;
      u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);
      u.uCameraWorld.value.copy(camera.matrixWorld);
      source.box.updateWorldMatrix(true, false);
      u.uFromBox.value.copy(source.box.matrixWorld);
      u.uToBox.value.copy(source.box.matrixWorld).invert();
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
      u.uEdgeFade.value = values.edgeFade;
      u.uFloorBoost.value = values.floorBoost;
      (u.uColor.value as Vector3).set(...source.color).multiplyScalar(values.density);
      lightQuad.draw(ctx.renderer, light);

      bindPassIO(composite.material, ctx, io);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      light.dispose();
      lightQuad.dispose();
      composite.dispose();
    },
  };
}
