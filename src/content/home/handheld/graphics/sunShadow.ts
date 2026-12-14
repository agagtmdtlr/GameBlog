import {
  type Camera,
  DepthTexture,
  DoubleSide,
  InstancedMesh,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OrthographicCamera,
  RedFormat,
  type Scene,
  RenderTarget,
  Vector3,
  UnsignedByteType,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { PbrShadow } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { pbrBackend } from './pbr';
import { type CasterSnapshot, ShadowCasterTracker } from './shadowCasters';

/** 햇빛 깊이 그림의 한 변 (픽셀) */
const SIZE = 2048;
/** 처음(`fitSunShadow` 전) 깊이 그림이 덮는 책상 둘레 반 너비 (월드 단위, 몸체 너비 1) */
const HALF = 2;
/**
 * 맞춘 범위 둘레 여백 (월드 단위). 책상 위로 솟은 소품(키보드 뒤쪽, 디스크 무더기)은 같은 화면 자리라도 빛 쪽에서 본 자리가
 * 책상 면과 조금 달라 넉넉히 둔다
 */
const MARGIN = 0.4;
/** 맞춘 범위 한 변의 최대 (월드 단위). 방 벽까지 보이는 구도를 덮고, 편집기 자유 카메라처럼 멀리 보면 여기서 자른다 */
const MAX_SPAN = 34;
/**
 * 빛 카메라를 놓는 거리 (원점에서 해 쪽으로)와 깊이 범위. 방(`windowLight.ts`의 `ROOM`) 안의 그림자를 받는 곳이 다 들어오게 잡는다
 * (뒤 벽 오른쪽 위처럼 해에서 먼 곳이 범위 밖이면 그림자가 빠진다)
 */
const DISTANCE = 30;
const NEAR = 1;
const FAR = 70;

/**
 * 깊이 텍스처 하나를 단 렌더 타깃. 비교 함수를 달아 공용 PBR 셰이더가 하드웨어 비교 샘플(sampler2DShadow)로 읽는다.
 * three.js `WebGLRenderer`는 색 첨부 없는 타깃을 만들지 못해 색 버퍼를 픽셀당 1바이트(R8)로 줄여 둔다.
 */
const depthTarget = (): WebGLRenderTarget => {
  const depth = new DepthTexture(SIZE, SIZE);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = LinearFilter;
  depth.magFilter = LinearFilter;
  return new WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth, depthBuffer: true, format: RedFormat, type: UnsignedByteType });
};
/** 재질이 읽는 깊이 그림: 정적 그림을 옮겨 온 위에 움직이는 것을 그린다 */
const target = depthTarget();
/** 멈춘 것만 그려 둔 정적 깊이 그림. 멈춘 것이 바뀔 때만 다시 그린다 (`shadowCasters.ts`) */
const stillTarget = depthTarget();
/**
 * WebGPU 길의 깊이 그림 (단계 8c): 색 첨부 없는 타깃(`count: 0`)이라 R8 색 버퍼가 필요 없다. WebGPU는 깊이 복사 대신
 * 바뀔 때 멈춘 것과 움직이는 것을 한꺼번에 다시 그린다 (2048² 깊이만이라 가볍다). 처음 쓸 때 만든다.
 */
let gpuTarget: RenderTarget | null = null;
const gpuDepthTarget = (): RenderTarget => {
  if (!gpuTarget) {
    const depth = new DepthTexture(SIZE, SIZE);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    gpuTarget = new RenderTarget(SIZE, SIZE, { depthTexture: depth, depthBuffer: true, count: 0 });
  }
  return gpuTarget;
};

const camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, NEAR, FAR);
camera.position.copy(DUSK.sunDirection).normalize().multiplyScalar(DISTANCE);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld(true);

/** 월드 자리 → 깊이 그림 자리(xyz 0~1). 재질들이 이 객체를 함께 참조하므로 `fitSunShadow`가 제자리에서 고친다 */
const matrix = new Matrix4();
/** WebGL 깊이 그림은 행이 아래부터, 깊이는 -1~1이다 */
const TO_TEXTURE = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
/** WebGPU 깊이 그림은 행이 위부터(y 뒤집기), 깊이는 0~1이다 (WebGL2 대체 길도 행이 위부터다: Sponza `textureMatrix`와 같다) */
const TO_TEXTURE_GPU = new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
const TO_TEXTURE_GPU_GL = new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
/** `matrix`를 WebGPU 길 기준으로 만들었는지 */
let matrixForGpu = false;
/** 범위가 바뀌어 정적 그림을 다시 그려야 하는지 */
let refit = true;
const updateMatrix = () => {
  refit = true;
  camera.updateProjectionMatrix();
  const toTexture =
    pbrBackend() !== 'webgpu' ? TO_TEXTURE : camera.coordinateSystem === WebGPUCoordinateSystem ? TO_TEXTURE_GPU : TO_TEXTURE_GPU_GL;
  matrix.copy(toTexture).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
};
updateMatrix();

const ray = new Vector3();
const hit = new Vector3();
const toPlane = new Vector3();

/**
 * 깊이 그림이 덮는 범위를 보는 카메라들(지금 구도를 흔들림 폭만큼 넓힌 시야)에 보이는 책상 면에 맞춘다 (2026-12-06).
 * 화면 가장자리와 안쪽 5 × 5 자리에서 책상 면(`deskPoint`, `deskNormal`, 월드)에 닿는 곳을 빛 쪽에서 보고 그 둘레를 덮는다.
 * 빛 쪽에서 보면 그림자를 드리우는 것과 받는 곳이 같은 자리에 겹치므로, 보이는 곳만 덮으면 화면 밖 소품의 그림자도 들어온다.
 * 화면 크기가 바뀌면 다시 부른다. 고정 범위(±2)는 넓은 화면에서 왼쪽 위 키보드 쪽을 덮지 못했다.
 */
export function fitSunShadow(views: readonly Camera[], deskPoint: Vector3, deskNormal: Vector3, room?: ShadowRoom): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const view of views) {
    view.updateMatrixWorld();
    const origin = view.getWorldPosition(new Vector3());
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        ray.set(-1 + i / 2, -1 + j / 2, 0.5).unproject(view).sub(origin).normalize();
        const facing = ray.dot(deskNormal);
        const exit = room ? roomExit(room, origin, ray) : MAX_SPAN * 2;
        let distance = facing < -1e-4 ? toPlane.copy(deskPoint).sub(origin).dot(deskNormal) / facing : Infinity;
        distance = Math.min(distance, exit, MAX_SPAN * 2);
        // 책상 면에 닿는 곳과 (방이 있으면) 그 뒤로 이어 방 벽에 닿는 곳을 함께 덮는다
        for (const d of room ? [distance, Math.min(exit, MAX_SPAN * 2)] : [distance]) {
          hit.copy(origin).addScaledVector(ray, d).applyMatrix4(camera.matrixWorldInverse);
          minX = Math.min(minX, hit.x);
          maxX = Math.max(maxX, hit.x);
          minY = Math.min(minY, hit.y);
          maxY = Math.max(maxY, hit.y);
        }
      }
    }
  }
  if (!Number.isFinite(minX)) return;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const halfX = Math.min(MAX_SPAN, maxX - minX + MARGIN * 2) / 2;
  const halfY = Math.min(MAX_SPAN, maxY - minY + MARGIN * 2) / 2;
  camera.left = centerX - halfX;
  camera.right = centerX + halfX;
  camera.bottom = centerY - halfY;
  camera.top = centerY + halfY;
  updateMatrix();
}

/** 그림자를 받는 방 상자: 판 좌표 범위와 월드 → 판 좌표 행렬 */
export interface ShadowRoom {
  readonly min: Vector3;
  readonly max: Vector3;
  readonly worldToRoom: Matrix4;
}

const localOrigin = new Vector3();
const localRay = new Vector3();

/** 상자 안 카메라 자리에서 나간 빛살이 상자 벽에 닿는 거리 (상자 밖이면 무한) */
function roomExit(room: ShadowRoom, origin: Vector3, ray: Vector3): number {
  localOrigin.copy(origin).applyMatrix4(room.worldToRoom);
  localRay.copy(ray).transformDirection(room.worldToRoom);
  let exit = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = localRay[axis];
    if (Math.abs(d) < 1e-6) continue;
    const t = ((d > 0 ? room.max[axis] : room.min[axis]) - localOrigin[axis]) / d;
    if (t >= 0) exit = Math.min(exit, t);
  }
  return exit;
}

/**
 * 메인 페이지의 모든 공용 PBR 재질이 함께 쓰는 햇빛 그림자 (`PbrOptions.shadow`).
 * `drawSunShadow`가 그림을 다시 그리면 모든 재질에 바로 들어간다.
 */
export const SUN_SHADOW: PbrShadow = {
  // 재질을 지을 때 읽는다: 백엔드(`usePbrBackend`)가 정해진 뒤라 그 길의 깊이 그림을 준다
  get texture() {
    return pbrBackend() === 'webgpu' ? gpuDepthTarget().depthTexture! : target.depthTexture!;
  },
  matrix,
  // 깊이 비교 여유: 월드 약 0.003 (깊이 범위가 넓어 그림 깊이로는 작다)
  bias: 0.003 / (FAR - NEAR),
  normalBias: 0.006,
  texel: 1 / SIZE,
};

/** 깊이만 쓰는 재질. 얇은 판(디스크 고리, 표지)도 그림자를 드리우게 양면으로 그린다 */
const depthOnly = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
/** 그림자를 드리우는 메시만 그리는 층. three.js는 층이 안 맞는 물체도 자식은 따라 내려가 본다 */
const CASTER_LAYER = 31;
camera.layers.set(CASTER_LAYER);
const casters: Mesh[] = [];
const tracker = new ShadowCasterTracker<Mesh>();
/** 지난 프레임에 정적 그림 위에 움직이는 것을 그렸는지 (멈추면 한 번 정적 그림으로 되돌린다) */
let drewMoving = false;

const snapshot = (mesh: Mesh): CasterSnapshot => {
  const position = mesh.geometry.getAttribute('position');
  const vertices = !position ? -1 : 'isInterleavedBufferAttribute' in position ? position.data.version : position.version;
  const instances = mesh instanceof InstancedMesh ? mesh.instanceMatrix.version : -1;
  return { matrix: mesh.matrixWorld.elements, shape: `${mesh.geometry.id}:${vertices}:${instances}` };
};

/** `objects`만 층을 켜고 해 쪽에서 깊이를 그린다. `clear`가 아니면 타깃의 깊이 위에 더 그린다 */
function drawCasters(renderer: WebGLRenderer, scene: Scene, objects: readonly Object3D[], into: WebGLRenderTarget, clear: boolean): void {
  for (const object of objects) object.layers.enable(CASTER_LAYER);
  const previousAutoClear = renderer.autoClear;
  const previousMatrixUpdate = scene.matrixWorldAutoUpdate;
  renderer.autoClear = false;
  // 월드 행렬은 `drawSunShadow`가 이미 고쳤다
  scene.matrixWorldAutoUpdate = false;
  try {
    renderer.setRenderTarget(into);
    if (clear) renderer.clear();
    renderer.render(scene, camera);
  } finally {
    renderer.autoClear = previousAutoClear;
    scene.matrixWorldAutoUpdate = previousMatrixUpdate;
    for (const object of objects) object.layers.disable(CASTER_LAYER);
  }
}

/**
 * 해 쪽에서 `castShadow`인 메시만 깊이 그림에 그린다. 장면을 그리기 바로 전에 부른다.
 * 키캡 누르기, 소품 옮기기, 이어폰 불러오기, 선풍기 날개·태엽 로봇처럼 그림자를 드리우는 것이 움직일 수 있어 프레임마다 자리를 보되,
 * 멈춘 것은 정적 그림에 한 번 그려 두고 움직이는 것만 그 위에 그린다 (2026-12-14, `shadowCasters.ts`). 아무것도 안 움직이면 아무것도 그리지 않는다.
 * 그리기 직전(`onBeforeRender`)에 자세를 정하는 것(선풍기 날개, 로봇)은 한 프레임 늦게 움직임을 알아챈다.
 */
export function drawSunShadow(renderer: WebGLRenderer | WebGPURenderer, scene: Scene): void {
  scene.updateMatrixWorld();
  if ('isWebGPURenderer' in renderer) {
    drawSunShadowGpu(renderer, scene);
    return;
  }
  scene.traverseVisible((object) => {
    if (object instanceof Mesh && object.castShadow) casters.push(object);
  });
  const plan = tracker.update(casters, snapshot, refit);
  casters.length = 0;
  refit = false;
  if (!plan.bake && !plan.moving.length && !drewMoving) return;
  const previousTarget = renderer.getRenderTarget();
  const previousOverride = scene.overrideMaterial;
  const previousBackground = scene.background;
  scene.overrideMaterial = depthOnly;
  scene.background = null;
  try {
    if (plan.bake) drawCasters(renderer, scene, plan.still, stillTarget, true);
    // 정적 그림을 재질이 읽는 그림으로 옮기고 움직이는 것을 더한다 (깊이 블릿). 블릿은 두 타깃이 GPU에 만들어져 있어야 한다
    renderer.initRenderTarget(stillTarget);
    renderer.initRenderTarget(target);
    renderer.copyTextureToTexture(stillTarget.depthTexture!, target.depthTexture!);
    if (plan.moving.length) drawCasters(renderer, scene, plan.moving, target, false);
    drewMoving = plan.moving.length > 0;
  } finally {
    renderer.setRenderTarget(previousTarget);
    scene.overrideMaterial = previousOverride;
    scene.background = previousBackground;
  }
}

/** WebGPU 길: 카메라를 렌더러의 좌표계로 맞추고(바뀌면 행렬을 다시 만든다), 바뀐 것이 있으면 깊이 그림을 통째로 다시 그린다 */
function drawSunShadowGpu(renderer: WebGPURenderer, scene: Scene): void {
  const system = renderer.coordinateSystem === WebGPUCoordinateSystem ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
  // 행렬은 백엔드·좌표계마다 다르다. 처음 그릴 때 (또는 좌표계가 바뀌면) 다시 만든다
  if (camera.coordinateSystem !== system || !matrixForGpu) {
    camera.coordinateSystem = system;
    matrixForGpu = true;
    updateMatrix();
  }
  scene.traverseVisible((object) => {
    if (object instanceof Mesh && object.castShadow) casters.push(object);
  });
  const plan = tracker.update(casters, snapshot, refit);
  casters.length = 0;
  refit = false;
  if (!plan.bake && !plan.moving.length && !drewMoving) return;
  const into = gpuDepthTarget();
  const previousTarget = renderer.getRenderTarget();
  const previousOverride = scene.overrideMaterial;
  const previousBackground = scene.background;
  scene.overrideMaterial = depthOnly;
  scene.background = null;
  try {
    const objects = [...plan.still, ...plan.moving];
    for (const object of objects) object.layers.enable(CASTER_LAYER);
    const previousAutoClear = renderer.autoClear;
    const previousMatrixUpdate = scene.matrixWorldAutoUpdate;
    renderer.autoClear = false;
    scene.matrixWorldAutoUpdate = false;
    try {
      renderer.setRenderTarget(into);
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = previousAutoClear;
      scene.matrixWorldAutoUpdate = previousMatrixUpdate;
      for (const object of objects) object.layers.disable(CASTER_LAYER);
    }
    drewMoving = plan.moving.length > 0;
  } finally {
    renderer.setRenderTarget(previousTarget);
    scene.overrideMaterial = previousOverride;
    scene.background = previousBackground;
  }
}

export function disposeSunShadow(): void {
  gpuTarget?.dispose();
  gpuTarget = null;
  target.dispose();
  stillTarget.dispose();
  depthOnly.dispose();
  tracker.reset();
  refit = true;
  drewMoving = false;
}
