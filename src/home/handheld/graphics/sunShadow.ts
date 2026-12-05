import {
  DepthTexture,
  DoubleSide,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OrthographicCamera,
  RedFormat,
  type Scene,
  UnsignedByteType,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { PbrShadow } from '../../../lib/shading';
import { DUSK } from './duskRoom';

/** 햇빛 깊이 그림의 한 변 (픽셀) */
const SIZE = 2048;
/** 깊이 그림이 덮는 책상 둘레 반 너비 (월드 단위, 몸체 너비 1). 화면에 보이는 소품을 모두 덮는다 */
const HALF = 2;
/** 빛 카메라를 놓는 거리 (원점에서 해 쪽으로) */
const DISTANCE = 4;

/**
 * 깊이 텍스처 하나를 단 렌더 타깃. 비교 함수를 달아 공용 PBR 셰이더가 하드웨어 비교 샘플(sampler2DShadow)로 읽는다.
 * three.js `WebGLRenderer`는 색 첨부 없는 타깃을 만들지 못해 색 버퍼를 픽셀당 1바이트(R8)로 줄여 둔다.
 */
const target = (() => {
  const depth = new DepthTexture(SIZE, SIZE);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = LinearFilter;
  depth.magFilter = LinearFilter;
  return new WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth, depthBuffer: true, format: RedFormat, type: UnsignedByteType });
})();

const camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 8);
camera.position.copy(DUSK.sunDirection).normalize().multiplyScalar(DISTANCE);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld(true);

/** 월드 자리 → 깊이 그림 자리(xyz 0~1) */
const matrix = new Matrix4()
  .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  .multiply(camera.projectionMatrix)
  .multiply(camera.matrixWorldInverse);

/**
 * 메인 페이지의 모든 공용 PBR 재질이 함께 쓰는 햇빛 그림자 (`PbrOptions.shadow`).
 * `drawSunShadow`가 그림을 다시 그리면 모든 재질에 바로 들어간다.
 */
export const SUN_SHADOW: PbrShadow = {
  texture: target.depthTexture!,
  matrix,
  bias: 0.0004,
  normalBias: 0.006,
  texel: 1 / SIZE,
};

/** 깊이만 쓰는 재질. 얇은 판(디스크 고리, 표지)도 그림자를 드리우게 양면으로 그린다 */
const depthOnly = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
/** 그림자를 드리우는 메시만 그리는 층. three.js는 층이 안 맞는 물체도 자식은 따라 내려가 본다 */
const CASTER_LAYER = 31;
camera.layers.set(CASTER_LAYER);
const casters: Object3D[] = [];

/**
 * 해 쪽에서 `castShadow`인 메시만 깊이 그림에 그린다. 장면을 그리기 바로 전에 부른다
 * (키캡 누르기, 소품 옮기기, 이어폰 불러오기처럼 그림자를 드리우는 것이 움직일 수 있어 그릴 때마다 다시 그린다).
 */
export function drawSunShadow(renderer: WebGLRenderer, scene: Scene): void {
  scene.traverseVisible((object) => {
    if (object instanceof Mesh && object.castShadow) casters.push(object);
  });
  for (const object of casters) object.layers.enable(CASTER_LAYER);
  const previousTarget = renderer.getRenderTarget();
  const previousOverride = scene.overrideMaterial;
  const previousBackground = scene.background;
  scene.overrideMaterial = depthOnly;
  scene.background = null;
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(previousTarget);
    scene.overrideMaterial = previousOverride;
    scene.background = previousBackground;
    for (const object of casters) object.layers.disable(CASTER_LAYER);
    casters.length = 0;
  }
}

export function disposeSunShadow(): void {
  target.dispose();
  depthOnly.dispose();
}
