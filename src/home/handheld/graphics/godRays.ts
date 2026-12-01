import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  type Object3D,
  OrthographicCamera,
  type PerspectiveCamera,
  RawShaderMaterial,
  Scene,
  Sphere,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { DUSK } from './duskRoom';
import { windowLightMask } from './windowLight';

/**
 * 창 틈새로 드는 햇빛의 부피 빛줄기 (volumetric god ray, 2026-12-01 사용자 요청).
 * 공기 중 먼지가 빛을 흩뜨려, 블라인드 틈을 지난 햇빛이 책상 위 공간에 사선 빛기둥으로 보인다.
 *
 * 화면 픽셀마다 카메라 시선을 따라 빛 상자(책상 판 좌표) 안을 걸으며(레이마칭), 걸음마다 창 틈새 빛 가림 그림(`windowLightMask`)을
 * 읽어 빛줄기 안에 있는 길이만큼 빛을 더한다. 장면 깊이에서 멈춰 게임기·책상 뒤로는 그리지 않는다.
 * 그림 버퍼의 절반 크기로 그려 피사계 심도 패스가 흐린 장면 위에 더한다 (`DepthOfFieldOverlay`).
 */
export const GOD_RAYS = {
  /** 빛 상자 (책상 판 좌표, 게임기 너비 1). z는 책상 면에서 위로 잰 높이 */
  box: { x: [-2.6, 2.6], y: [-2.6, 2.6], z: [0, 1.8] },
  /** 상자 가장자리에서 옅어지는 폭 (상자 크기에 대한 몫). 상자 경계가 드러나지 않게 한다. */
  edgeFade: 0.22,
  /** 빛 길이 1(월드)당 더하는 밝기. 햇빛 색(`DUSK.sunColor`)에 곱한다. */
  density: 0.04,
  /** 책상 면 가까이(먼지가 많은 곳)를 더 밝게: 높이 0에서 이만큼 곱하고, 상자 맨 위에서 1 */
  floorBoost: 1.3,
  /** 한 픽셀이 걷는 걸음 수 */
  steps: 40,
  /** 그림 버퍼에 대한 크기 몫 */
  resolution: 0.5,
} as const;

const VERTEX = `
in vec3 position;
out vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;

uniform sampler2D uDepth;
uniform sampler2D uMask;
uniform mat4 uMaskMatrix;
uniform mat4 uProjectionInverse;
uniform mat4 uCameraWorld;
/** 월드 → 책상 판 좌표 */
uniform mat4 uToBox;
/** 책상 판 좌표 → 월드 */
uniform mat4 uFromBox;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform float uNear;
uniform float uFar;
uniform float uEdgeFade;
uniform float uFloorBoost;
uniform vec3 uColor;

in vec2 vUv;
out vec4 fragColor;

const int STEPS = ${GOD_RAYS.steps};

float sceneDepth(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  return uNear * uFar / (uFar - depth * (uFar - uNear));
}

// 걸음 시작을 픽셀마다 어긋나게 해 띠 무늬 대신 고운 잡음이 지게 한다 (Jimenez의 interleaved gradient noise).
float jitter(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec4 view = uProjectionInverse * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dirView = normalize(view.xyz / view.w);
  // 장면 깊이(시선 축 거리)를 시선 길이로 바꾼다.
  float sceneLength = sceneDepth(vUv) / -dirView.z;

  vec3 origin = (uToBox * vec4(uCameraWorld[3].xyz, 1.0)).xyz;
  vec3 dir = mat3(uToBox) * (mat3(uCameraWorld) * dirView);
  vec3 inv = 1.0 / dir;
  vec3 t0 = (uBoxMin - origin) * inv;
  vec3 t1 = (uBoxMax - origin) * inv;
  vec3 tMin = min(t0, t1);
  vec3 tMax = max(t0, t1);
  float enter = max(max(max(tMin.x, tMin.y), tMin.z), 0.0);
  float exit = min(min(min(tMax.x, tMax.y), tMax.z), sceneLength);
  if (exit <= enter) {
    fragColor = vec4(0.0);
    return;
  }

  float stepLength = (exit - enter) / float(STEPS);
  float t = enter + stepLength * jitter(gl_FragCoord.xy);
  vec3 boxSize = uBoxMax - uBoxMin;
  float light = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 local = origin + dir * t;
    vec3 inBox = (local - uBoxMin) / boxSize;
    vec3 edge = min(inBox, 1.0 - inBox) / uEdgeFade;
    float fade = clamp(min(min(edge.x, edge.y), edge.z), 0.0, 1.0);
    fade *= mix(uFloorBoost, 1.0, inBox.z);
    vec3 world = (uFromBox * vec4(local, 1.0)).xyz;
    vec2 maskUv = (uMaskMatrix * vec4(world, 1.0)).xy;
    float inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
    light += texture(uMask, clamp(maskUv, 0.0, 1.0)).r * inside * fade;
    t += stepLength;
  }
  fragColor = vec4(uColor * light * stepLength, 1.0);
}
`;

/** 피사계 심도 패스가 흐린 장면 위에 더하는 그림 (선형 RGB) */
export interface DepthOfFieldOverlay {
  /** 장면 깊이로 그림을 그려 돌려준다. `size`는 그림 버퍼 크기(px)다. */
  render(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture, size: Vector2): Texture;
  dispose(): void;
}

/** `box`(책상 판, 눕힌 `table`)의 좌표로 빛 상자를 둔다. `floorZ`는 책상 면의 판 좌표 높이다. */
export function createGodRays(box: Object3D, floorZ: number): DepthOfFieldOverlay {
  const { x, y, z } = GOD_RAYS.box;
  const mask = windowLightMask();
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.boundingSphere = new Sphere();
  const [r, g, b] = DUSK.sunColor;
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uDepth: { value: null },
      uMask: { value: mask.texture },
      uMaskMatrix: { value: mask.matrix },
      uProjectionInverse: { value: new Matrix4() },
      uCameraWorld: { value: new Matrix4() },
      uToBox: { value: new Matrix4() },
      uFromBox: { value: new Matrix4() },
      uBoxMin: { value: new Vector3(x[0], y[0], floorZ + z[0]) },
      uBoxMax: { value: new Vector3(x[1], y[1], floorZ + z[1]) },
      uNear: { value: 0.1 },
      uFar: { value: 20 },
      uEdgeFade: { value: GOD_RAYS.edgeFade },
      uFloorBoost: { value: GOD_RAYS.floorBoost },
      uColor: { value: new Vector3(r, g, b).multiplyScalar(GOD_RAYS.density) },
    },
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(geometry, material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const postCamera = new OrthographicCamera();

  return {
    render(renderer, camera, depth, size) {
      const width = Math.max(1, Math.round(size.x * GOD_RAYS.resolution));
      const height = Math.max(1, Math.round(size.y * GOD_RAYS.resolution));
      if (target.width !== width || target.height !== height) target.setSize(width, height);
      const uniforms = material.uniforms;
      uniforms.uDepth.value = depth;
      uniforms.uProjectionInverse.value.copy(camera.projectionMatrixInverse);
      uniforms.uCameraWorld.value.copy(camera.matrixWorld);
      box.updateWorldMatrix(true, false);
      uniforms.uFromBox.value.copy(box.matrixWorld);
      uniforms.uToBox.value.copy(box.matrixWorld).invert();
      uniforms.uNear.value = camera.near;
      uniforms.uFar.value = camera.far;
      renderer.setRenderTarget(target);
      renderer.render(scene, postCamera);
      return target.texture;
    },
    dispose() {
      target.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
