import {
  DepthTexture,
  DoubleSide,
  InstancedMesh,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  Vector3,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
} from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { PBR_SCREEN_SHADOWS, type PbrScreenShadow } from '../../../../lib/shading';
import { type CasterSnapshot, ShadowCasterTracker } from './shadowCasters';

/**
 * 모니터 화면 빛 그림자 (2026-12-17 사용자 요청: "커튼은 그대로 둬서 그늘진곳에 있지 모니터 빛에의한 그림자가 지게").
 * 커튼 그늘 속 책상 앞줄은 햇빛 대신 모니터 화면 빛(`screenLight.ts`)을 받는데, 그 빛에는 그림자가 없어 소품이 떠 보였다.
 * 두 모니터 화면 가운데에서 앞을 보는 원근 카메라로 깊이 그림을 그리고, 공용 PBR 재질이 화면 빛마다 그 그림으로 가린다.
 *
 * - 그림 한 장(`ATLAS`)을 가로로 반씩 나눠 모니터 하나씩 그린다 (텍스처 하나만 묶는다).
 * - 햇빛 그림자(`sunShadow.ts`)와 같은 캐스터(`castShadow` 메시)와 같은 다시 쓰기 판단(`ShadowCasterTracker`)을 쓰되,
 *   멈춘 것만 그린다: 정적 그림을 다시 그려야 할 때(`bake`: 카메라가 옮겼거나 무엇이 움직이기 시작했거나 멈췄을 때)만 두 칸을 다시 그린다.
 *   늘 도는 선풍기 날개나 눌린 키캡처럼 움직이는 동안의 것은 화면 빛 그림자에 넣지 않는다 (멈추고 30프레임 뒤 들어간다).
 *   그래서 평소 프레임에는 비용이 없다 (모바일 30fps 목표, `docs/lib/profiler/bottlenecks.md`의 "다시 그리기를 줄인다").
 * - 천장 등은 그림자 없이 둔다 (위에서 넓게 퍼지는 약한 빛이라 그림자가 거의 안 보인다).
 */

/** 모니터 한 칸의 한 변 (픽셀). 화면 빛은 넓은 판 광원이라 그림자가 무르고, 모바일 메모리를 아끼려 작게 둔다 */
const TILE = 512;
/** 그림 한 장: 가로로 칸 `PBR_SCREEN_SHADOWS`개 */
const ATLAS = { width: TILE * PBR_SCREEN_SHADOWS, height: TILE } as const;
/**
 * 카메라 시야각 (도). 화면 빛은 화면 앞 반구로 퍼지지만(세기는 앞쪽과 이루는 각의 코사인) 원근 카메라는 180°를 못 본다.
 * 카메라를 `TILT`만큼 아래로 기울여 위로 20°부터 바로 아래를 넘는 곳까지 덮는다. 그 밖(화면 위쪽, 옆으로 비스듬한 곳)은 그림자 없이 비춘다
 */
const FOV = 130;
/**
 * 카메라를 책상 쪽으로 기울이는 각 (도, 2026-12-17 사용자 지적: 모니터 빛이 책상 아래까지 닿았다). 앞만 보면 65°보다 가파른 아래쪽이
 * 그림 밖이라 상판에 가린 책상 밑과 창 아래 벽이 그대로 빛을 받는다. 화면 위쪽에는 그림자를 드리울 것이 거의 없어 그쪽을 내준다
 */
const TILT = 45;
/** 카메라를 화면 앞으로 띄우는 거리 (월드, 1 = 9cm). 화면 유리와 앞 베젤이 깊이 그림을 덮지 않게 한다 */
const LIFT = 0.25;
const NEAR = 0.1;
/** 방 맞은편 벽까지 (월드). 방 상자는 `windowLight.ts`의 `ROOM` */
const FAR = 40;
/** 그림자를 드리우는 메시만 그리는 층 (햇빛 그림자와 같은 31번. 그릴 때만 잠깐 켠다) */
const CASTER_LAYER = 31;

let target: RenderTarget | null = null;
const depthTarget = (): RenderTarget => {
  if (!target) {
    const depth = new DepthTexture(ATLAS.width, ATLAS.height);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    target = new RenderTarget(ATLAS.width, ATLAS.height, { depthTexture: depth, depthBuffer: true, count: 0 });
  }
  return target;
};

/** 깊이 그림 자리: 행이 위부터(y 뒤집기), 깊이 0~1 (WebGL2 대체 길은 깊이 −1~1을 0~1로). `sunShadow.ts`와 같다 */
const TO_TEXTURE_GPU = new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
const TO_TEXTURE_GPU_GL = new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

const cameras = Array.from({ length: PBR_SCREEN_SHADOWS }, () => {
  const camera = new PerspectiveCamera(FOV, 1, NEAR, FAR);
  camera.layers.set(CASTER_LAYER);
  return camera;
});
/** 월드 자리 → 그림 자리(x는 그 칸 자리까지, w로 나누기 전). 재질들이 이 행렬들을 함께 참조하므로 제자리에서 고친다 */
const matrices = Array.from({ length: PBR_SCREEN_SHADOWS }, () => new Matrix4());
/** 지금 그림자를 쓰는 모니터 수 */
const count = { value: 0 };
/** 칸마다 지난번 카메라 자리·앞쪽 (바뀌면 다시 그린다) */
const placed = Array.from({ length: PBR_SCREEN_SHADOWS }, () => ({ position: new Vector3(Infinity, 0, 0), normal: new Vector3() }));
let coordinateSystem: number | null = null;
/** 카메라가 옮겨 정적 그림을 다시 그려야 하는지 */
let refit = true;

const tile = new Matrix4();
const updateMatrix = (i: number) => {
  const camera = cameras[i];
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const toTexture = camera.coordinateSystem === WebGPUCoordinateSystem ? TO_TEXTURE_GPU : TO_TEXTURE_GPU_GL;
  // 칸 i: x를 칸 너비(1 / 칸 수)로 줄이고 i칸만큼 민다
  tile.set(1 / PBR_SCREEN_SHADOWS, 0, 0, i / PBR_SCREEN_SHADOWS, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  matrices[i].copy(tile).multiply(toTexture).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
};

const eye = new Vector3();
const look = new Vector3();

/**
 * 모니터 `i`의 화면 빛 자리(월드 화면 가운데)와 앞쪽으로 그림자 카메라를 놓는다. `handheldView`가 화면 빛을 놓을 때 부른다.
 * `deskUp`은 책상 면 법선(월드)이고, 카메라는 그 반대쪽으로 `TILT`만큼 기운다. `PBR_SCREEN_SHADOWS`번째부터는 그림자 없이 둔다.
 */
export function placeScreenShadow(i: number, position: Vector3, normal: Vector3, deskUp: Vector3): void {
  if (i >= PBR_SCREEN_SHADOWS) return;
  const last = placed[i];
  if (last.position.distanceToSquared(position) < 1e-8 && last.normal.distanceToSquared(normal) < 1e-8) return;
  last.position.copy(position);
  last.normal.copy(normal);
  const camera = cameras[i];
  const forward = look.copy(normal).normalize();
  camera.up.copy(deskUp);
  camera.position.copy(eye.copy(position).addScaledVector(forward, LIFT));
  const tilt = (TILT * Math.PI) / 180;
  camera.lookAt(eye.addScaledVector(forward, Math.cos(tilt)).addScaledVector(deskUp, -Math.sin(tilt)));
  refit = true;
  if (coordinateSystem !== null) updateMatrix(i);
}

/** 그림자를 쓰는 모니터 수를 정한다 (화면 빛 앞 `n`개) */
export function setScreenShadowCount(n: number): void {
  const next = Math.min(n, PBR_SCREEN_SHADOWS);
  if (next === count.value) return;
  count.value = next;
  refit = true;
}

/** 화면 빛 그림자 (`PbrScreenLights.shadow`). 모든 소품 재질이 `SCREEN_LIGHTS`로 함께 참조한다 */
export const SCREEN_SHADOW: PbrScreenShadow = {
  get texture() {
    return depthTarget().depthTexture!;
  },
  matrices,
  count,
  // 원근 깊이라 먼 곳의 깊이 칸이 커서 비교 여유는 거의 법선 쪽 밀기(월드)로 준다
  bias: 0.0002,
  normalBias: 0.04,
  texel: 1 / TILE,
};

const depthOnly = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
const casters: Mesh[] = [];
const tracker = new ShadowCasterTracker<Mesh>();

const snapshot = (mesh: Mesh): CasterSnapshot => {
  const position = mesh.geometry.getAttribute('position');
  const vertices = !position ? -1 : 'isInterleavedBufferAttribute' in position ? position.data.version : position.version;
  const instances = mesh instanceof InstancedMesh ? mesh.instanceMatrix.version : -1;
  return { matrix: mesh.matrixWorld.elements, shape: `${mesh.geometry.id}:${vertices}:${instances}` };
};

/**
 * 모니터 쪽에서 멈춰 있는 `castShadow` 메시만 깊이 그림에 그린다. 햇빛 그림자(`drawSunShadow`) 다음, 장면을 그리기 전에 부른다.
 * 정적 그림을 다시 그릴 일(카메라 자리, 캐스터가 생기거나 빠짐, 움직이기 시작하거나 멈춤)이 없으면 아무것도 그리지 않는다.
 */
export function drawScreenShadows(renderer: WebGPURenderer, scene: Scene): void {
  if (!count.value) return;
  const system = renderer.coordinateSystem === WebGPUCoordinateSystem ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
  if (coordinateSystem !== system) {
    coordinateSystem = system;
    for (let i = 0; i < PBR_SCREEN_SHADOWS; i++) {
      cameras[i].coordinateSystem = system;
      updateMatrix(i);
    }
    refit = true;
  }
  scene.traverseVisible((object) => {
    if (object instanceof Mesh && object.castShadow) casters.push(object);
  });
  const plan = tracker.update(casters, snapshot, refit);
  casters.length = 0;
  refit = false;
  if (!plan.bake) return;
  const into = depthTarget();
  const previousTarget = renderer.getRenderTarget();
  const previousOverride = scene.overrideMaterial;
  const previousBackground = scene.background;
  const previousAutoClear = renderer.autoClear;
  const previousMatrixUpdate = scene.matrixWorldAutoUpdate;
  const objects = plan.still;
  scene.overrideMaterial = depthOnly;
  scene.background = null;
  renderer.autoClear = false;
  scene.matrixWorldAutoUpdate = false;
  for (const object of objects) object.layers.enable(CASTER_LAYER);
  try {
    into.viewport.set(0, 0, ATLAS.width, ATLAS.height);
    renderer.setRenderTarget(into);
    renderer.clear();
    for (let i = 0; i < count.value; i++) {
      // 칸 i만 그린다 (칸들은 가로로 나란해 좌표계의 y 방향과 상관없다)
      into.viewport.set(i * TILE, 0, TILE, TILE);
      renderer.render(scene, cameras[i]);
    }
  } finally {
    into.viewport.set(0, 0, ATLAS.width, ATLAS.height);
    for (const object of objects) object.layers.disable(CASTER_LAYER);
    renderer.autoClear = previousAutoClear;
    scene.matrixWorldAutoUpdate = previousMatrixUpdate;
    renderer.setRenderTarget(previousTarget);
    scene.overrideMaterial = previousOverride;
    scene.background = previousBackground;
  }
}

export function disposeScreenShadows(): void {
  target?.dispose();
  target = null;
  depthOnly.dispose();
  tracker.reset();
  refit = true;
  coordinateSystem = null;
  for (const last of placed) last.position.set(Infinity, 0, 0);
}
