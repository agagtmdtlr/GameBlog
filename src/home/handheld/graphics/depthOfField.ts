import {
  BufferGeometry,
  DataTexture,
  DepthTexture,
  Float32BufferAttribute,
  GLSL3,
  type Material,
  Mesh,
  NoBlending,
  type Object3D,
  OrthographicCamera,
  type PerspectiveCamera,
  RawShaderMaterial,
  Scene,
  ShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { resolveShading } from '../../../lib/shading';
import type { DepthOfFieldOverlay } from './godRays';

/**
 * 피사계 심도(DOF) 후처리 (2026-11-30 사용자 요청, 게임기에 초점이 더 모이게).
 * 액정에 초점을 두고 게임기 몸체가 걸친 깊이 구간 대부분을 선명하게 두며, 그보다 가깝거나 먼 책상·잡지는 거리(디옵터 차이)에 따라 흐린다.
 */
export const DEPTH_OF_FIELD = {
  /** 초점 구간 밖 디옵터 차이(1/거리) 1당 흐림 반지름 (화면 높이에 대한 몫) */
  aperture: 2.2,
  /** 가장 큰 흐림 반지름 (화면 높이에 대한 몫) */
  maxRadius: 0.03,
  /**
   * 초점 구간: 초점 가운데(액정)에서 몸체의 가장 가까운·먼 깊이까지의 이 몫만 선명하다.
   * 1이면 몸체 전체가 선명하고, 작을수록 액정에서 먼 몸체 끝(버튼 쪽, 위쪽 모서리)부터 조금씩 흐려진다.
   */
  focusSpread: 0.8,
} as const;

/** 흐림을 모으는 표본 수 (보겔 원판) */
const SAMPLES = 72;
/** 렌더 타깃의 멀티샘플 수. 캔버스의 안티에일리어싱을 대신한다. */
const MSAA = 4;

const VERTEX = `
in vec3 position;
out vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// 한 패스 모으기 흐림 (Dennis Gustafsson의 "Bokeh depth of field in a single pass" 방식):
// 표본마다 자기 흐림 반지름이 이 픽셀까지 닿는 만큼 섞는다. 뒤에 있는 표본은 이 픽셀 흐림의 두 배까지만 번지게 해,
// 선명한 게임기 위로 흐린 배경이 번지지 않고, 앞에 있는 흐린 것은 선명한 것 위로 번진다. 섞기는 선형 RGB에서 한다.
const FRAGMENT = `
precision highp float;
#include <shading/color>

uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
/** 초점 구간의 디옵터(1/거리): x는 먼 쪽, y는 가까운 쪽 */
uniform vec2 uFocus;
/** 디옵터 차이 1당 흐림 반지름 (픽셀) */
uniform float uScale;
/** 가장 큰 흐림 반지름 (픽셀) */
uniform float uMaxRadius;
/** 흐린 장면 위에 더하는 그림 (선형 RGB, 부피 빛줄기). 없으면 검은 그림이다. */
uniform sampler2D uOverlay;

in vec2 vUv;
out vec4 fragColor;

const int SAMPLES = ${SAMPLES};
const float GOLDEN_ANGLE = 2.39996323;

float viewDistance(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  return uNear * uFar / (uFar - depth * (uFar - uNear));
}

float blurRadius(float distance) {
  float diopter = 1.0 / distance;
  float outside = max(uFocus.x - diopter, 0.0) + max(diopter - uFocus.y, 0.0);
  return min(outside * uScale, uMaxRadius);
}

vec3 sceneColor(vec2 uv) {
  return srgbToLinear(texture(uScene, uv).rgb);
}

void main() {
  vec2 pixel = 1.0 / uResolution;
  float centerDistance = viewDistance(vUv);
  float centerRadius = blurRadius(centerDistance);
  vec3 color = sceneColor(vUv);
  float total = 1.0;
  // 표본 사이 간격만큼 경계를 부드럽게 한다.
  float edge = uMaxRadius / sqrt(float(SAMPLES));
  for (int i = 0; i < SAMPLES; i++) {
    float radius = uMaxRadius * sqrt((float(i) + 0.5) / float(SAMPLES));
    float angle = float(i) * GOLDEN_ANGLE;
    vec2 uv = clamp(vUv + vec2(cos(angle), sin(angle)) * radius * pixel, pixel * 0.5, 1.0 - pixel * 0.5);
    float sampleDistance = viewDistance(uv);
    float sampleRadius = blurRadius(sampleDistance);
    if (sampleDistance > centerDistance) sampleRadius = min(sampleRadius, centerRadius * 2.0);
    float weight = smoothstep(radius - edge, radius + edge, sampleRadius);
    color += mix(color / total, sceneColor(uv), weight);
    total += 1.0;
  }
  fragColor = vec4(linearToSrgb(color / total + texture(uOverlay, vUv).rgb), 1.0);
}
`;

export interface DepthOfField {
  /**
   * 장면을 렌더 타깃에 그린 뒤 흐림을 걸어 화면에 옮긴다. `blurScale`은 흐림 반지름에 곱한다
   * (정면샷처럼 시야각을 넓혀 찍을 때 장면에 대한 흐림 크기를 같게 둔다. 기본 1).
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, blurScale?: number): void;
  dispose(): void;
}

/**
 * `focus`(월드 좌표)에 초점을 맞추는 DOF 후처리를 만든다. 선명한 구간은 `focusPoints`(월드 좌표 x, y, z를 이어 놓은 배열)가
 * 걸친 깊이 구간을 `focus` 둘레로 `focusSpread`만큼 줄인 것이다.
 * `overlay`가 있으면 장면을 그린 뒤 그 깊이로 그림(부피 빛줄기)을 그려 흐린 장면 위에 더한다.
 * `scene`의 내장 재질(`MeshBasicMaterial`, `ShadowMaterial` 등)은 렌더 타깃에도 sRGB 값을 쓰게 고친다:
 * three.js는 렌더 타깃에 그릴 때 내장 재질의 sRGB 변환을 끄지만, 공용 PBR 재질은 언제나 sRGB 값을 쓴다.
 */
export function createDepthOfField(
  scene: Object3D,
  focus: Vector3,
  focusPoints: readonly number[],
  overlay?: DepthOfFieldOverlay,
): DepthOfField {
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of [object.material].flat() as Material[]) {
      if (!(material instanceof ShaderMaterial)) writeSrgbToTarget(material);
    }
  });

  // 더할 그림이 없을 때 쓰는 검은 한 점
  const black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const target = new WebGLRenderTarget(1, 1, { samples: MSAA, depthBuffer: true, depthTexture: new DepthTexture(1, 1) });
  const size = new Vector2();
  const geometry = new BufferGeometry();
  // 화면을 덮는 큰 삼각형 하나 (클립 좌표)
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.boundingSphere = new Sphere();
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: resolveShading(FRAGMENT),
    uniforms: {
      uScene: { value: target.texture },
      uDepth: { value: target.depthTexture },
      uResolution: { value: new Vector2(1, 1) },
      uNear: { value: 0.1 },
      uFar: { value: 20 },
      uFocus: { value: new Vector2(0, 1) },
      uScale: { value: 0 },
      uMaxRadius: { value: 0 },
      uOverlay: { value: black },
    },
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(geometry, material);
  quad.frustumCulled = false;
  const postScene = new Scene();
  postScene.add(quad);
  const postCamera = new OrthographicCamera();

  const point = new Vector3();
  const forward = new Vector3();

  return {
    render(renderer, mainScene, camera, blurScale = 1) {
      renderer.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);

      // 초점 구간: 카메라 시선 방향으로 잰 초점 점들의 가장 가까운·먼 거리를 초점 가운데 쪽으로 줄인다.
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      const center = point.copy(focus).sub(camera.position).dot(forward);
      let near = Infinity;
      let far = 0;
      for (let i = 0; i < focusPoints.length; i += 3) {
        point.set(focusPoints[i], focusPoints[i + 1], focusPoints[i + 2]).sub(camera.position);
        const distance = point.dot(forward);
        near = Math.min(near, distance);
        far = Math.max(far, distance);
      }
      near = Math.max(center - (center - near) * DEPTH_OF_FIELD.focusSpread, camera.near);
      far = center + (far - center) * DEPTH_OF_FIELD.focusSpread;

      const uniforms = material.uniforms;
      uniforms.uResolution.value.copy(size);
      uniforms.uNear.value = camera.near;
      uniforms.uFar.value = camera.far;
      uniforms.uFocus.value.set(1 / far, 1 / near);
      uniforms.uScale.value = DEPTH_OF_FIELD.aperture * size.y * blurScale;
      uniforms.uMaxRadius.value = DEPTH_OF_FIELD.maxRadius * size.y * blurScale;

      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(mainScene, camera);
      if (overlay) uniforms.uOverlay.value = overlay.render(renderer, camera, target.depthTexture!, size);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCamera);
    },
    dispose() {
      target.depthTexture?.dispose();
      target.dispose();
      geometry.dispose();
      material.dispose();
      black.dispose();
      overlay?.dispose();
    },
  };
}

/** 렌더 타깃에 그릴 때도 화면에 그릴 때처럼 sRGB 값을 쓰게 한다 (색 변환 뒤, 알파 곱하기 전). */
function writeSrgbToTarget(material: Material): void {
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      '#include <colorspace_fragment>\n\tgl_FragColor = sRGBTransferOETF( gl_FragColor );',
    );
  };
  material.customProgramCacheKey = () => `${previousKey()}|srgb-target`;
}
