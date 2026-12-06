import {
  type Blending,
  BufferGeometry,
  CustomBlending,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RawShaderMaterial,
  Scene,
  Sphere,
  type IUniform,
  Vector2,
  type WebGLRenderer,
  type WebGLRenderTarget,
  ZeroFactor,
} from 'three';
import { resolveShading } from '../chunks';
import type { PassContext, PassIO, PassKind } from './screenPass';

/** 화면을 덮는 큰 삼각형의 정점 셰이더. `vUv`는 0~1 화면 좌표다. */
export const FULLSCREEN_VERTEX = `
in vec3 position;
out vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * 모듈 셰이더의 정밀도 (RawShaderMaterial은 three.js가 붙여 주지 않는다). GLSL ES 3.00 조각 셰이더의 샘플러 기본 정밀도는 lowp라,
 * 모바일 GPU는 깊이·색을 낮은 정밀도로 읽어 깊이가 계단이 되고 SSAO·피사계 심도에 가로 줄무늬가 생긴다 (2026-12-06). 샘플러도 highp로 둔다.
 */
export const PASS_PRECISION = `precision highp float;
precision highp sampler2D;
`;

/** linear 모듈 셰이더 머리말. 체인이 채우는 uniform과 입출력 조각 */
const LINEAR_HEADER = `${PASS_PRECISION}uniform sampler2D uInput;
uniform float uInputSrgb;
uniform float uOutputSrgb;
uniform vec2 uResolution;
in vec2 vUv;
out vec4 fragColor;
#include <shading/color>
#include <shading/screenPass>
`;

/** display 모듈 셰이더 머리말. 입력을 읽지 않는다. */
const DISPLAY_HEADER = `${PASS_PRECISION}uniform vec2 uResolution;
in vec2 vUv;
out vec4 fragColor;
`;

/** 체인이 채우는 uniform 이름 (모듈 셰이더는 선언하지 않는다) */
export const PASS_UNIFORMS: Record<PassKind, readonly string[]> = {
  linear: ['uInput', 'uInputSrgb', 'uOutputSrgb', 'uResolution'],
  display: ['uResolution'],
};

/**
 * 모듈 셰이더 재질을 만든다. `fragment`는 머리말 뒤에 붙는 원문이다: 자기 uniform 선언과 `main`만 쓰고,
 * `precision`, `vUv`, `fragColor`, 체인 uniform은 선언하지 않는다. `#include <shading/...>`를 써도 된다.
 * linear는 덮어쓰기, display는 알파를 지키는 미리 곱한 혼합(`fragColor`는 미리 곱한 색과 덮는 몫)이다.
 */
export function createPassMaterial(
  kind: PassKind,
  fragment: string,
  uniforms: Record<string, IUniform> = {},
): RawShaderMaterial {
  const blending: Blending = kind === 'display' ? CustomBlending : NoBlending;
  const own: Record<string, IUniform> =
    kind === 'linear'
      ? { uInput: { value: null }, uInputSrgb: { value: 0 }, uOutputSrgb: { value: 0 }, uResolution: { value: new Vector2(1, 1) } }
      : { uResolution: { value: new Vector2(1, 1) } };
  return new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: resolveShading((kind === 'linear' ? LINEAR_HEADER : DISPLAY_HEADER) + fragment),
    uniforms: { ...uniforms, ...own },
    blending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    // 캔버스 알파(영상 화면 구멍)는 그대로 둔다.
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    depthTest: false,
    depthWrite: false,
    transparent: kind === 'display',
  });
}

/** linear 재질에 체인이 정한 입출력을 넣는다. */
export function bindPassIO(material: RawShaderMaterial, ctx: PassContext, io: PassIO): void {
  const u = material.uniforms;
  u.uInput.value = io.input;
  u.uInputSrgb.value = io.inputSrgb ? 1 : 0;
  u.uOutputSrgb.value = io.outputSrgb ? 1 : 0;
  (u.uResolution.value as Vector2).copy(ctx.size);
}

/** 화면을 덮는 삼각형 하나로 그리는 도구. 장면과 카메라를 하나씩 갖는다. */
export class FullscreenQuad {
  private static geometry: BufferGeometry | null = null;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly mesh: Mesh<BufferGeometry, RawShaderMaterial>;

  constructor(material: RawShaderMaterial) {
    this.mesh = new Mesh(FullscreenQuad.sharedGeometry(), material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  get material(): RawShaderMaterial {
    return this.mesh.material;
  }

  /** `target`(`null`이면 캔버스)에 그린다. 지우지 않는다 (덮어쓰기 재질은 화면 전체를 쓴다). */
  draw(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  /** 재질만 지운다. 삼각형은 모든 모듈이 함께 쓴다. */
  dispose(): void {
    this.mesh.material.dispose();
  }

  private static sharedGeometry(): BufferGeometry {
    if (!FullscreenQuad.geometry) {
      const geometry = new BufferGeometry();
      // 화면을 덮는 큰 삼각형 하나 (클립 좌표)
      geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      geometry.boundingSphere = new Sphere();
      FullscreenQuad.geometry = geometry;
    }
    return FullscreenQuad.geometry;
  }
}
