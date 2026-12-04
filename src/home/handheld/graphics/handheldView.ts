import {
  Box3,
  DirectionalLight,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { BODY, BOOT_SHOT, INTRO_FILL, MODEL_SCALE, POSE, SCREEN, easeInOutCubic, fitDistance, fitPlaneDistance, fitPointsDistance } from '../layout';
import { type HandheldControl, createHandheldModel } from './handheldModel';
import { createSceneEnvironment } from '../../../lib/shading';
import { ENVIRONMENT, ENVIRONMENT_INTENSITY, LIGHT_DIRECTION } from './materials';
import { createWoodDesk } from './woodDesk';
import { createDeskMagazine } from './deskMagazine';
import { createDeskDiscs } from './deskDiscs';
import { createDeskKeyboard } from './deskKeyboard';
import { deskPlacement, placeOnDesk, type DeskPropId } from './deskPlacement';
import { createDeskEarphones } from './deskEarphones';
import { applyDeskSlot, type DeskSlotKey, type DeskSlots } from './deskMaterials';
import { createDeskClock } from './deskClock';
import { GLASS, createDeskGlass } from './deskGlass';
import { msUntilNextTick } from '../clockFace';
import { maskWithWindowLight } from './windowLight';
import { createDustMotes } from './dustMotes';
import { createHandheldScreenPasses } from './screenPasses';
import { HOME_TUNING } from '../tuning';
import { defineEditScene, type Bounds, type CameraPose, type EditableObject } from '../../../lib/editable';
import { DUSK, REFLECTION_STRIP, createDuskRoom, createReflectionStrip, disposeRoom } from './duskRoom';

export type { HandheldControl } from './handheldModel';

export interface HandheldViewOptions {
  /** 액정 그림. 다시 그리면 `lcdChanged`를 부른다. */
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리에 붙일 제목 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 블로그 제목 (책상 위 잡지의 마스트헤드) */
  readonly title: string;
  /** 버튼을 눌렀을 때 (화면은 밀지 않고 눌렀다 뗐을 때) */
  onPress(control: HandheldControl): void;
  /** 화면을 좌우로 밀었을 때. 오른쪽으로 밀면 +1 */
  onSwipe(direction: number): void;
  /**
   * 로딩 화면으로 시작한다: 카메라가 액정 정면에 붙어 액정이 화면 가득 보이고, `playIntro`를 부르면 지금 구도로 옮겨 간다.
   * 그 전까지는 누르기를 받지 않는다.
   */
  readonly intro?: boolean;
  /**
   * 개발용: 로딩 화면 정면샷(`BOOT_SHOT`)을 찍는다. 로딩 화면 구도에서 시야각만 넓혀 정사각형으로 한 번 그리고 그 그림(webp 주소)을 넘긴다.
   * 메인 페이지 주소에 `?capture=boot-shot`을 붙이면 켜진다 (개발 서버에서만).
   */
  readonly onBootShot?: (url: string) => void;
}

export interface HandheldView {
  lcdChanged(): void;
  /** 키보드 등으로 누른 버튼을 잠깐 눌린 모양으로 보여 준다. */
  flash(control: HandheldControl): void;
  /** 로딩이 끝났을 때: 액정 앞에 붙어 있던 카메라를 지금 구도로 옮긴다 (`intro`로 시작했을 때만). */
  playIntro(): void;
  dispose(): void;
}

/** 이만큼(px) 넘게 좌우로 움직여야 누르기가 아니라 밀기로 본다. */
const SWIPE_THRESHOLD = 24;
const FOV = 26;
/** 카메라가 볼 수 있는 가장 먼 거리. 지금 구도는 책상 둘레만 본다 */
const FAR = 20;
/** 편집기 자유 카메라의 가장 먼 거리: 책상에서 멀리 날아가도 장면이 잘리지 않게 늘린다 */
const EDITOR_FAR = 200;
/** 반사띠 방향을 구할 때 쓰는 카메라 거리 (가로로 넓은 화면에서의 거리. 화면 비율이 바뀌어도 반사 방향은 거의 같다) */
const NOMINAL_CAMERA_DISTANCE = 4.6;
/** 세로로 긴 화면(휴대폰)에서 게임기 윤곽이 화면 가로를 채우는 몫 (2026-11-30 사용자 요청) */
const PORTRAIT_FILL = 0.94;
/**
 * 로딩이 끝난 뒤 카메라 무빙 (2026-11-30 사용자 요청): 액정 앞에서 뒤로 물러나 게임기 전체가 정면에서 다 보이는 구도(`front`)까지
 * `PULL_MS` 동안 멀어지고, `FRONT_HOLD_MS` 머문 뒤 지금 구도로 `SETTLE_MS` 동안 옮겨 간다.
 */
const PULL_MS = 1300;
const FRONT_HOLD_MS = 250;
const SETTLE_MS = 1600;
const INTRO_MS = PULL_MS + FRONT_HOLD_MS + SETTLE_MS;
/** 정면 구도에서 게임기 앞면이 화면의 좁은 쪽을 채우는 몫 */
const FRONT_FILL = 0.8;

/**
 * 게임기 3D 모델을 책상 위에 비스듬히 눕혀 그린다. 바닥에는 그림자만 받는 판을 깔고, 바탕은 투명해 페이지 색이 비친다.
 * 움직일 것이 있을 때만 그린다 (떠다니는 먼지가 있어 움직임 줄이기를 켜지 않았으면 늘 그린다). 버튼·화면 누르기는 레이캐스트로 고른다.
 */
export function createHandheldView(container: HTMLElement, options: HandheldViewOptions): HandheldView {
  const shooting = Boolean(options.onBootShot);
  const renderer = new WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: shooting });
  renderer.setPixelRatio(shooting ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.domElement.className = 'handheld-canvas';
  container.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, FAR);

  // 책상 위에 눕힌다: 정면에서 돌린 뒤(turnZ) 위쪽이 멀어지게 눕힌다(tiltX).
  const table = new Group();
  table.rotation.x = -POSE.tiltX;
  const turn = new Group();
  turn.rotation.z = POSE.turnZ;
  table.add(turn);
  scene.add(table);

  const model = createHandheldModel(options.lcdCanvas, options.titleCanvas);
  turn.add(model.root);

  const floor = new Mesh(
    new PlaneGeometry(8, 8),
    maskWithWindowLight(new ShadowMaterial({ color: DUSK.shadowColor, opacity: DUSK.shadowOpacity })),
  );
  floor.position.z = -BODY.depth * MODEL_SCALE - 0.002;
  floor.receiveShadow = true;
  table.add(floor);

  // 나무 책상: 그림자 판 바로 아래에 깐다.
  const desk = createWoodDesk();
  desk.position.z = floor.position.z - 0.001;
  table.add(desk);

  // 게임기 옆 책상에 놓인 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다.
  const magazineProp = createDeskMagazine(options.title, floor.position.z);
  const magazine = magazineProp.group;
  table.add(magazine);
  // 게임기 왼쪽 위 책상에 놓인 옛 키보드 (2026-12-01 사용자 요청). 이것도 화면 가장자리에 걸쳐 일부만 보인다.
  // 키캡은 누르면 눌린다 (2026-12-03 사용자 요청).
  const keyboard = createDeskKeyboard(floor.position.z);
  table.add(keyboard.group);
  // 게임기 오른쪽에 떨어뜨린 듯 어지럽게 쌓인 옛 게임 디스크 무더기 (2026-12-01 사용자 요청). 잡지 아래쪽에 걸친다.
  const discs = createDeskDiscs(floor.position.z);
  table.add(discs.group);
  // 게임기 곁 책상에 풀어 놓은 유선 이어폰 (2026-12-04 사용자 요청, 외부 모델. 저작권 표시는 `src/home/credits.ts`).
  // 모델은 따로 불러오고, 다 오면 다시 그린다.
  const earphones = createDeskEarphones(floor.position.z);
  table.add(earphones.group);
  // 책상 위 디지털 탁상 시계 (2026-12-02 사용자 요청). 보는 사람의 기기 시각을 보이고, 화면 크기마다 늘 보이는 자리를 고른다 (`resize`).
  // 정면샷은 멈춘 그림이라 시계를 넣지 않는다 (찍은 때의 시각이 남지 않게, 정면샷 구도 밖이기도 하다).
  // 시계 곁에는 투명한 물컵을 둔다 (2026-12-03 사용자 요청). 시계 그룹에 들어가 자리마다 함께 옮겨진다.
  const clock = createDeskClock(floor.position.z, { object: createDeskGlass(), height: GLASS.height });
  clock.group.visible = !shooting;
  table.add(clock.group);

  // 책상 위 공기에 떠다니는 먼지. 창 틈새 빛줄기 안에서만 반짝인다 (2026-12-01 사용자 요청).
  // 정면샷은 멈춘 그림이라 먼지를 넣지 않고, 움직임 줄이기를 켰으면 멈춘 채로 둔다.
  const dust = shooting ? null : createDustMotes(floor.position.z);
  if (dust) table.add(dust.points);

  const light = new DirectionalLight(0xffffff, 1);
  light.position.copy(LIGHT_DIRECTION).multiplyScalar(4);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.radius = 6;
  light.shadow.bias = -0.0005;
  Object.assign(light.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 8 });
  scene.add(light);

  // 둘레 반사광: 해 질 녘 방(노을 창, 벽의 햇빛 자국, 작은 전등) 환경 큐브 맵을 한 번 그려 모든 파츠 재질에 넣는다.
  // 화면 가운데에서 카메라 시선이 반사되는 방향을 구해, 그 방향을 사선으로 지나는 반사띠 판을 방에 더한다.
  scene.updateMatrixWorld(true);
  const display = model.root.getObjectByName('display');
  const screenCenter = display ? display.getWorldPosition(new Vector3()) : new Vector3();
  const screenNormal = display ? new Vector3(0, 0, 1).transformDirection(display.matrixWorld) : new Vector3(0, 0, 1);
  const toEye = new Vector3(0, -0.06, NOMINAL_CAMERA_DISTANCE).sub(screenCenter).normalize();
  const reflected = screenNormal.clone().multiplyScalar(2 * screenNormal.dot(toEye)).sub(toEye);
  const room = createDuskRoom([createReflectionStrip({ direction: reflected, ...REFLECTION_STRIP })]);
  const environment = createSceneEnvironment(renderer, room);
  disposeRoom(room);
  ENVIRONMENT.map.value = environment.texture;
  ENVIRONMENT.maxLod.value = environment.maxLod;
  ENVIRONMENT.intensity.value = ENVIRONMENT_INTENSITY;

  // 움직일 것이 있을 때만 그린다.
  let frame = 0;
  let lastTime = 0;
  let shot = false;
  const focusOffset = new Vector3();
  const viewDirection = new Vector3();
  const tick = (now: number) => {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    let moving = model.update(dt);
    if (keyboard.update(dt)) moving = true;
    if (intro.phase === 'moving') {
      const t = (now - intro.start) / INTRO_MS;
      if (t >= 1) intro.phase = 'done';
      else moving = true;
      placeCamera(now);
    }
    // 편집기 자유 카메라가 있으면 구도 대신 그 자리로 그린다
    if (editorPose) applyEditorPose(editorPose);
    if (dust) {
      // 초점은 액정 가운데다. 카메라 시선 방향으로 잰 거리를 넘긴다.
      const focus = focusOffset.copy(screenCenter).sub(camera.position).dot(camera.getWorldDirection(viewDirection));
      dust.update(reduceMotion ? 0 : now / 1000, focus);
      if (!reduceMotion) moving = true;
    }
    screenPasses.render(renderer, scene, camera, shooting ? 1 / BOOT_SHOT.spread : 1);
    if (shooting && !moving && !shot) {
      shot = true;
      options.onBootShot?.(renderer.domElement.toDataURL('image/webp', 0.82));
    }
    frame = moving ? requestAnimationFrame(tick) : 0;
  };
  const invalidate = () => {
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  };

  // 세로 화면 맞추기용: 게임기 모든 꼭짓점의 월드 자리 (누르는 버튼이 들어가도 윤곽은 같다)
  const outline: number[] = [];
  const vertex = new Vector3();
  model.root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      outline.push(vertex.x, vertex.y, vertex.z);
    }
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < outline.length; i += 3) {
    minX = Math.min(minX, outline[i]);
    maxX = Math.max(maxX, outline[i]);
    minY = Math.min(minY, outline[i + 1]);
    maxY = Math.max(maxY, outline[i + 1]);
  }
  const outlineCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };

  // 스크린 패스: 피사계 심도(게임기 몸체가 걸친 깊이는 선명하게, 책상·잡지는 흐리게, 2026-11-30 사용자 요청) →
  // 창 틈새 햇빛이 공기 중에 보이는 부피 빛줄기 (2026-12-01 사용자 요청). 값은 `../tuning.json`에 있다.
  // 책상 위 시계의 숫자 창은 초점 구간 밖(세로 화면에서는 게임기 앞 책상)이어도 읽히게 선명하게 둔다.
  const screenPasses = createHandheldScreenPasses(
    scene,
    table,
    floor.position.z,
    screenCenter,
    outline,
    shooting ? undefined : (target) => clock.display.getWorldPosition(target),
  );

  // 카메라 자리: 지금 구도(rest)와 로딩 화면 구도(액정 정면, start). 로딩이 끝나면 start에서 rest로 옮겨 간다.
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const intro: { phase: 'hold' | 'moving' | 'done'; start: number } = { phase: options.intro ? 'hold' : 'done', start: 0 };
  const rest = { position: new Vector3(), quaternion: new Quaternion() };
  const start = { position: new Vector3(), quaternion: new Quaternion() };
  const front = { position: new Vector3(), quaternion: new Quaternion() };
  // 정면 구도는 몸체 앞면 가운데를 본다 (액정은 몸체 위쪽에 있어 액정 정면에서 내려오며 물러난다).
  const bodyCenter = model.root.getWorldPosition(new Vector3());
  const screenUp = display ? new Vector3(0, 1, 0).transformDirection(display.matrixWorld) : new Vector3(0, 1, 0);
  /** 편집기 자유 카메라 자리 (docs/analysis/tuningEditor.md "카메라 바꾸기"). 있으면 구도 대신 이 자리로 그린다 */
  let editorPose: CameraPose | null = null;
  /** 먼 면을 바꾼다 (바뀔 때만 투영을 다시 만든다. 후처리는 매 프레임 `camera.far`를 읽는다) */
  const setFar = (far: number) => {
    if (camera.far === far) return;
    camera.far = far;
    camera.updateProjectionMatrix();
  };
  const applyEditorPose = (pose: CameraPose) => {
    setFar(EDITOR_FAR);
    camera.position.set(...pose.position);
    camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
  };
  const placeCamera = (now: number) => {
    if (intro.phase === 'done') {
      camera.position.copy(rest.position);
      camera.quaternion.copy(rest.quaternion);
      return;
    }
    const elapsed = intro.phase === 'hold' ? 0 : now - intro.start;
    const settle = elapsed - PULL_MS - FRONT_HOLD_MS;
    const [from, to, k] =
      settle <= 0
        ? [start, front, easeInOutCubic(elapsed / PULL_MS)]
        : [front, rest, easeInOutCubic(settle / SETTLE_MS)];
    camera.position.lerpVectors(from.position, to.position, k);
    camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, k);
  };

  const resize = () => {
    const width = shooting ? BOOT_SHOT.size : container.clientWidth;
    const height = shooting ? BOOT_SHOT.size : container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const fovY = (FOV * Math.PI) / 180;
    // 로딩 화면 구도: 액정 정면에서 액정의 위가 화면 위가 되게 본다. 정면샷은 넓은 화면의 거리에서 시야각만 넓힌다.
    const near = fitPlaneDistance(
      SCREEN.width * MODEL_SCALE,
      SCREEN.height * MODEL_SCALE,
      fovY,
      shooting ? BOOT_SHOT.aspect : camera.aspect,
      INTRO_FILL,
    );
    if (shooting) camera.fov = (2 * Math.atan(BOOT_SHOT.spread * Math.tan(fovY / 2)) * 180) / Math.PI;
    camera.up.copy(screenUp);
    camera.position.copy(screenCenter).addScaledVector(screenNormal, near);
    camera.lookAt(screenCenter);
    start.position.copy(camera.position);
    start.quaternion.copy(camera.quaternion);
    // 정면 구도: 같은 방향(액정의 위가 화면 위)에서 몸체 전체가 들어가게 물러난다. 몸체 두께만큼 더 떨어뜨린다.
    const far = fitPlaneDistance(BODY.width * MODEL_SCALE, BODY.height * MODEL_SCALE, fovY, camera.aspect, FRONT_FILL);
    camera.position.copy(bodyCenter).addScaledVector(screenNormal, far + BODY.depth * MODEL_SCALE);
    camera.lookAt(bodyCenter);
    front.position.copy(camera.position);
    front.quaternion.copy(camera.quaternion);
    camera.up.set(0, 1, 0);
    // 눕힌 게임기는 세운 것보다 화면에서 짧아 보여 공 반지름을 조금 줄여 맞춘다.
    const radius = (Math.hypot(BODY.width, BODY.height) / 2) * MODEL_SCALE * 1.08;
    let distance = fitDistance(radius, fovY, camera.aspect);
    let x = 0;
    let y = -0.06;
    // 세로로 긴 화면에서는 공 대신 실제 윤곽을 화면 가로에 붙여 맞춰 게임기를 꽉 차게 보인다.
    if (camera.aspect < 1) {
      x = outlineCenter.x;
      y = outlineCenter.y;
      distance = Math.min(distance, fitPointsDistance(outline, x, y, fovY, camera.aspect, PORTRAIT_FILL));
    }
    camera.position.set(x, y, distance);
    camera.lookAt(x, y, 0);
    rest.position.copy(camera.position);
    rest.quaternion.copy(camera.quaternion);
    camera.updateProjectionMatrix();
    // 시계는 지금 구도에서 화면 안에 다 들어오는 자리에 둔다 (로딩 화면 구도가 아니라).
    camera.updateMatrixWorld();
    clock.place(camera);
    placeCamera(performance.now());
    dust?.resize(renderer.getDrawingBufferSize(new Vector2()).y, (camera.fov * Math.PI) / 180);
    invalidate();
  };
  // 편집기의 오브젝트 모드에서 고를 수 있는 것 (docs/analysis/tuningEditor.md). 정면샷은 편집하지 않는다.
  // 상자는 오브젝트 제 방향(크기는 뺀 자리·회전) 좌표로 잰다. 월드 축이나 판 축 상자는 기운 판·돌린 소품 때문에 부풀어 몸에 붙지 않는다.
  // 크기를 빼므로 상자 크기는 월드 단위다.
  const box = new Box3();
  const part = new Box3();
  const ownFrame = new Matrix4();
  const fromFrame = new Matrix4();
  const toFrame = new Matrix4();
  const framePosition = new Vector3();
  const frameRotation = new Quaternion();
  const frameScale = new Vector3();
  const unitScale = new Vector3(1, 1, 1);
  const boundsOf = (object: Object3D) => (): Bounds | null => {
    if (!object.visible) return null;
    object.updateWorldMatrix(true, true);
    object.matrixWorld.decompose(framePosition, frameRotation, frameScale);
    ownFrame.compose(framePosition, frameRotation, unitScale);
    fromFrame.copy(ownFrame).invert();
    box.makeEmpty();
    object.traverseVisible((child) => {
      const geometry = (child as Mesh).geometry;
      if (!geometry) return;
      geometry.boundingBox ?? geometry.computeBoundingBox();
      if (!geometry.boundingBox) return;
      // 부품 → 제 좌표를 한 행렬로 묶어 한 번만 옮긴다 (월드를 거치면 상자가 두 번 부푼다).
      part.copy(geometry.boundingBox).applyMatrix4(toFrame.multiplyMatrices(fromFrame, child.matrixWorld));
      box.union(part);
    });
    return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray(), matrix: ownFrame.toArray() };
  };
  // 책상 소품의 기준 자리는 튜닝 `objects`에 있고 편집기가 끌어 바꾼다. 놓이는 판은 눕힌 책상 판의 바닥 면이다 (판 좌표 z = 0).
  const deskFrame = new Matrix4();
  const floorLift = new Matrix4().makeTranslation(0, 0, floor.position.z);
  const onDesk = (key: DeskPropId) => ({
    page: 'objects',
    key,
    frame: () => {
      table.updateWorldMatrix(true, false);
      return deskFrame.multiplyMatrices(table.matrixWorld, floorLift).elements;
    },
  });
  // 재질 슬롯 (튜닝 `objects`의 `material` 값). 바뀌면 그 재질의 uniform을 바꾼다.
  const slots: DeskSlots = { ...magazineProp.slots, ...keyboard.slots };
  const slotLink = (key: DeskSlotKey, label: string) => ({ page: 'objects', key, label });
  const editables: EditableObject[] = [
    { id: 'handheld', label: '게임기', bounds: boundsOf(model.root) },
    {
      id: 'magazine',
      label: '잡지',
      group: '책상 소품',
      bounds: boundsOf(magazine),
      placement: onDesk('magazine'),
      materials: [slotLink('magazineCover', '표지'), slotLink('magazinePages', '종이 옆면')],
    },
    {
      id: 'keyboard',
      label: '옛 키보드',
      group: '책상 소품',
      bounds: boundsOf(keyboard.group),
      placement: onDesk('keyboard'),
      materials: [slotLink('keyboardCase', '몸통'), slotLink('keyboardKeys', '키캡')],
    },
    { id: 'discs', label: '게임 디스크 무더기', group: '책상 소품', bounds: boundsOf(discs.group), placement: onDesk('discs') },
    {
      id: 'earphones',
      label: '유선 이어폰',
      group: '책상 소품',
      bounds: boundsOf(earphones.group),
      placement: onDesk('earphones'),
      materials: [slotLink('earphonesBody', '몸체·줄')],
    },
    { id: 'clock', label: '탁상 시계', group: '책상 소품', bounds: boundsOf(clock.group) },
    { id: 'desk', label: '나무 책상', group: '바닥', bounds: boundsOf(desk) },
  ];
  const viewProjection = new Matrix4();
  const stopEditing = shooting
    ? () => {}
    : defineEditScene({
        content: 'home',
        canvas: () => (renderer.domElement.isConnected ? renderer.domElement : null),
        viewProjection: () => viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
        objects: () => editables,
        camera: {
          current: () => {
            // 지금 구도(rest)의 자리와 보는 방향 (카메라는 -Z를 본다)
            const forward = new Vector3(0, 0, -1).applyQuaternion(rest.quaternion);
            return { position: rest.position.toArray(), forward: forward.toArray() };
          },
          override: (pose) => {
            editorPose = pose;
            if (pose) applyEditorPose(pose);
            else {
              setFar(FAR);
              placeCamera(performance.now());
              camera.updateMatrixWorld();
            }
            invalidate();
          },
          fovY: () => (camera.fov * Math.PI) / 180,
        },
      });
  // 편집기에서 값을 바꾸면 다시 그린다 (먼지가 멈춰 있으면 움직일 것이 없어 그리지 않으므로).
  // 소품 자리가 바뀌면 옮기고, 잡지나 무더기가 움직이면 무더기를 다시 떨어뜨려 쌓는다.
  const stopTuning = HOME_TUNING.onChange((change) => {
    if (change.page === 'objects') {
      if (change.key === 'magazine') placeOnDesk(magazine, deskPlacement('magazine'), floor.position.z);
      if (change.key === 'keyboard') placeOnDesk(keyboard.group, deskPlacement('keyboard'), floor.position.z);
      if (change.key === 'earphones') placeOnDesk(earphones.group, deskPlacement('earphones'), floor.position.z);
      if (change.key === 'magazine' || change.key === 'discs') discs.place(deskPlacement('discs'), deskPlacement('magazine'));
      const slot = slots[change.key as DeskSlotKey] ?? earphones.slots[change.key as DeskSlotKey];
      if (slot) applyDeskSlot(slot, change.key as DeskSlotKey);
    }
    invalidate();
  });
  // 시계: 0.5초 경계마다 시각을 읽어 숫자나 콜론이 바뀌었을 때만 다시 그린다. 움직임 줄이기를 켰으면 콜론은 깜빡이지 않는다.
  let clockTimer = 0;
  const tickClock = () => {
    const now = new Date();
    if (clock.update(now, !reduceMotion)) invalidate();
    clockTimer = window.setTimeout(tickClock, msUntilNextTick(now) + 5);
  };
  if (!shooting) tickClock();
  void earphones.loaded.then(invalidate);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  // 누르기: 버튼은 누르는 순간 움직이고 동작한다. 화면은 뗄 때 밀었는지 눌렀는지 가린다.
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  /** 누른 곳: 게임기 버튼·화면, 또는 책상 위 키보드의 키캡 */
  type Target = { kind: 'handheld'; control: HandheldControl } | { kind: 'key'; mesh: Mesh };
  const pickables = [...model.pickables, ...keyboard.keys];
  const keyMeshes = new Set<object>(keyboard.keys);
  const pick = (event: PointerEvent): Target | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables as never[], false)[0];
    if (!hit) return null;
    if (keyMeshes.has(hit.object)) return { kind: 'key', mesh: hit.object as Mesh };
    const control = model.controlAt(hit);
    return control ? { kind: 'handheld', control } : null;
  };

  let down: { id: number; target: Target; x: number; y: number } | null = null;
  const release = () => {
    if (down?.target.kind === 'handheld') model.hold(down.target.control, false);
    else if (down?.target.kind === 'key') keyboard.hold(down.target.mesh, false);
    down = null;
    invalidate();
  };
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || intro.phase !== 'done') return;
    const target = pick(event);
    if (!target) return;
    event.preventDefault();
    down = { id: event.pointerId, target, x: event.clientX, y: event.clientY };
    try {
      renderer.domElement.setPointerCapture(event.pointerId);
    } catch {
      // 붙잡지 못해도 누르기는 된다.
    }
    if (target.kind === 'key') keyboard.hold(target.mesh, true);
    else if (target.control !== 'screen') {
      model.hold(target.control, true);
      options.onPress(target.control);
    }
    invalidate();
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!down || event.pointerId !== down.id) return;
    const { target, x, y } = down;
    release();
    if (target.kind !== 'handheld' || target.control !== 'screen') return;
    const dx = event.clientX - x;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(event.clientY - y)) options.onSwipe(Math.sign(dx));
    else {
      const again = pick(event);
      if (again?.kind === 'handheld' && again.control === 'screen') options.onPress('screen');
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    if (down || intro.phase !== 'done') return;
    renderer.domElement.style.cursor = pick(event) ? 'pointer' : '';
  };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointermove', onPointerMove);

  const flashTimers = new Set<number>();

  return {
    lcdChanged() {
      model.lcdChanged();
      invalidate();
    },
    playIntro() {
      if (intro.phase !== 'hold') return;
      intro.phase = reduceMotion ? 'done' : 'moving';
      intro.start = performance.now();
      placeCamera(intro.start);
      invalidate();
    },
    flash(control) {
      model.hold(control, true);
      invalidate();
      const timer = window.setTimeout(() => {
        flashTimers.delete(timer);
        model.hold(control, false);
        invalidate();
      }, 140);
      flashTimers.add(timer);
    },
    dispose() {
      observer.disconnect();
      stopTuning();
      stopEditing();
      window.clearTimeout(clockTimer);
      cancelAnimationFrame(frame);
      for (const timer of flashTimers) window.clearTimeout(timer);
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          const material = object.material as {
            map?: { dispose(): void } | null;
            uniforms?: { uMap?: { value: { dispose(): void } | null } };
            dispose(): void;
          };
          material.map?.dispose();
          material.uniforms?.uMap?.value?.dispose();
          material.dispose();
        }
      });
      screenPasses.dispose();
      environment.dispose();
      ENVIRONMENT.map.value = null;
      ENVIRONMENT.intensity.value = 0;
      renderer.dispose();
      canvas.remove();
    },
  };
}
