import { AmbientLight, Color, DirectionalLight, Group, Matrix4, PerspectiveCamera, Scene, Vector2, Vector3, Vector4 } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { defineEditScene, type CameraPose, type EditScene, type EditableObject, type EditableRig, type Vec3 } from '../../lib/editable';
import { RayPicker } from '../../lib/editable/graphics/rayPicker';
import type { LayoutSceneView } from '../contents';
import { RATIOS, clipToRect, guideLines, planPose, stripCells, type Rect } from '../frames';
import { createCameraRig } from './cameraRig';

/** 자유 카메라·평면도의 가장 먼 거리 */
const FAR = 200;
/** 바탕색 (sRGB) */
const PAPER = 0xf4f1ea;
/** 비율 띠의 바탕색 */
const STRIP = 0xdcd7cc;
/** 평면도에서 카메라 개체 위로 적어도 더 물러날 거리 */
const PLAN_ABOVE_RIG = 4;
/** 카메라 개체의 편집 대상 id (콘텐츠 오브젝트 id와 겹치지 않게) */
export const RIG_IDS = { eye: 'layout-main-camera', target: 'layout-camera-target' } as const;

/** 추상화 보기 화면의 단추들 */
export interface LayoutViewControls {
  /** 평면도(위에서 내려다보기)를 켜고 끈다. 켜졌는지 돌려준다 */
  togglePlan(): boolean;
  /** 구도 안내선을 켜고 끈다. 켜졌는지 돌려준다 */
  toggleGuides(): boolean;
  /** 자유 카메라 시점을 콘텐츠 카메라 값으로 넣는다. 자유 카메라가 아니면 넣지 않고 false */
  cameraFromView(): boolean;
  /** 켜면 편집 장면을 덮고 그리고, 끄면 멈춘다 (장면과 렌더러는 남겨 다시 켤 때 바로 나온다). 처음에는 꺼져 있다 */
  setActive(active: boolean): void;
}

/**
 * 추상화 보기의 그리기 (docs/tools/abstractView.md): 콘텐츠 등록부가 만든 가벼운 장면을 그리고 편집 장면으로 올린다.
 *
 * - **작업 화면(위):** 고르기·손잡이·자유 카메라가 여기서만 된다. 카메라는 편집기 자유 카메라 > 평면도 > 콘텐츠 구도 차례다.
 * - **비율 띠(아래):** PC 화면 비율(4:3 메인 페이지 틀·16:9·16:10)에서 콘텐츠 카메라가 보이는 모습을 작게 나란히 그린다 (같은 자리, 비율만 다름).
 * - **안내선:** 콘텐츠 구도로 볼 때 삼분할 선·안전 여백·가운데 표시(메인 페이지는 게임기 액정 가운데 ✕)를 겹친다.
 * - **카메라 개체:** 콘텐츠 카메라를 몸체·절두체·겨누는 곳으로 장면에 그려 오브젝트처럼 고르고 끈다 (`cameraRig.ts`).
 *   자유 카메라·평면도로 볼 때만 그린다: 콘텐츠 구도와 비율 띠는 그 카메라로 보는 것이라 그리지 않는다.
 *
 * 빛은 위 앞에서 오는 하나와 고른 둘레빛뿐이다. 손에 든 카메라의 흔들림·확대(overscan)는 넣지 않는다.
 */
export async function createLayoutView(container: HTMLElement, content: string, view: LayoutSceneView): Promise<LayoutViewControls> {
  const work = layer(container, 'layout-work');
  const strip = layer(container, 'layout-strip');

  const renderer = new WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  work.append(renderer.domElement);
  const stripRenderer = new WebGPURenderer({ antialias: true });
  stripRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // 칸마다 그리므로 그릴 때 지우지 않는다 (한 번 칠한 바탕을 칸이 덮는다)
  stripRenderer.autoClear = false;
  strip.append(stripRenderer.domElement);
  await Promise.all([renderer.init(), stripRenderer.init()]);
  const workGuides = overlay(work);
  const stripGuides = overlay(strip);

  const scene = new Scene();
  scene.background = new Color(PAPER);
  const rig = createCameraRig();
  // 고르기 뿌리: 콘텐츠 장면과 카메라 개체 (카메라 개체는 월드 좌표라 콘텐츠 뿌리 밖에 둔다)
  const world = new Group();
  world.add(view.root, rig.root);
  scene.add(world);
  scene.add(new AmbientLight(0xffffff, 1.4));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(-1, 2, 3);
  scene.add(sun);

  const camera = new PerspectiveCamera(30, 1, 0.01, FAR);
  const ratioCamera = new PerspectiveCamera(30, 1, 0.01, FAR);
  let editorPose: CameraPose | null = null;
  let plan = false;
  /** 평면도가 적어도 물러날 거리 (켤 때 카메라 개체가 들어오게 잰다) */
  let planMin = 0;
  /** 평면도의 세로 시야각 (도, 켤 때의 콘텐츠 시야각). 카메라 개체의 시야각을 바꿔도 평면도는 확대되지 않는다 */
  let planFov = 30;
  let guides = true;

  /** 콘텐츠 카메라 자리에 놓는다 */
  const compose = (target: PerspectiveCamera) => {
    const framed = view.frame();
    target.fov = framed.fovY;
    target.up.set(...framed.up);
    target.position.set(...framed.position);
    target.lookAt(...framed.target);
    target.updateProjectionMatrix();
    target.updateMatrixWorld();
  };
  /** 작업 화면 카메라: 자유 카메라 > 평면도 > 콘텐츠 구도 */
  const placeCamera = () => {
    compose(camera);
    if (editorPose) {
      camera.position.set(...editorPose.position);
      camera.quaternion.set(...editorPose.orientation);
    } else if (plan) {
      camera.fov = planFov;
      camera.updateProjectionMatrix();
      const pose = planPose(view.plan(), (planFov * Math.PI) / 180, planMin);
      camera.position.set(...pose.position);
      camera.up.set(...pose.up);
      camera.lookAt(...pose.target);
    }
    camera.updateMatrixWorld();
    rig.update(view.frame());
    rig.root.visible = !composing();
  };
  /** 카메라 개체가 평면도 화면 안(세로 시야의 85%)에 들어오는 거리: 판 위 높이에, 판 가운데에서 비껴 난 만큼 그 깊이에서 보이게 */
  const rigPlanDistance = () => {
    const surface = view.plan();
    const normal = new Vector3(...surface.normal);
    const eye = new Vector3(...view.frame().position).sub(new Vector3(...surface.center));
    const height = eye.dot(normal);
    const offset = eye.addScaledVector(normal, -height).length();
    const fov = (planFov * Math.PI) / 180;
    return height + Math.max(PLAN_ABOVE_RIG, offset / (0.85 * Math.tan(fov / 2)));
  };
  /** 콘텐츠 구도로 보고 있는지 (작업 화면의 안내선은 그때만) */
  const composing = () => !editorPose && !plan;

  let cells: Rect[] = [];
  const resize = () => {
    const width = work.clientWidth;
    const height = work.clientHeight;
    if (width && height) {
      renderer.setSize(width, height, false);
      sizeOverlay(workGuides, width, height);
      camera.aspect = width / height;
      const size = renderer.getDrawingBufferSize(new Vector2());
      view.resize(size.x, size.y);
    }
    const stripWidth = strip.clientWidth;
    const stripHeight = strip.clientHeight;
    if (stripWidth && stripHeight) {
      stripRenderer.setSize(stripWidth, stripHeight, false);
      sizeOverlay(stripGuides, stripWidth, stripHeight);
      cells = stripCells(stripWidth, stripHeight, RATIOS.map((r) => r.aspect));
    }
    placeCamera();
  };

  const clip = new Vector4();
  const focusPoint = (target: PerspectiveCamera, rect: Rect) => {
    const [x, y, z] = view.focus();
    clip.set(x, y, z, 1).applyMatrix4(target.matrixWorldInverse).applyMatrix4(target.projectionMatrix);
    return clipToRect([clip.x, clip.y, clip.z, clip.w], rect);
  };
  const drawGuides = (context: CanvasRenderingContext2D, rect: Rect, target: PerspectiveCamera) => {
    const { thirds, safe } = guideLines(rect);
    context.save();
    context.strokeStyle = 'rgba(40, 38, 44, 0.45)';
    context.lineWidth = 1;
    context.setLineDash([4, 4]);
    for (const [x1, y1, x2, y2] of thirds) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    context.strokeStyle = 'rgba(192, 57, 43, 0.6)';
    context.setLineDash([]);
    context.strokeRect(safe.x, safe.y, safe.width, safe.height);
    const focus = focusPoint(target, rect);
    if (focus) {
      const [fx, fy] = focus;
      const r = Math.max(4, Math.min(rect.width, rect.height) * 0.03);
      context.strokeStyle = 'rgba(192, 57, 43, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(fx - r, fy - r);
      context.lineTo(fx + r, fy + r);
      context.moveTo(fx + r, fy - r);
      context.lineTo(fx - r, fy + r);
      context.stroke();
    }
    context.restore();
  };

  const drawStrip = () => {
    const height = strip.clientHeight;
    stripRenderer.setScissorTest(false);
    stripRenderer.setClearColor(STRIP);
    stripRenderer.clear();
    stripRenderer.setScissorTest(true);
    const context = stripGuides.getContext('2d')!;
    context.clearRect(0, 0, strip.clientWidth, height);
    context.font = '12px system-ui, sans-serif';
    context.fillStyle = '#3a3640';
    cells.forEach((cell, i) => {
      if (cell.width < 2 || cell.height < 2) return;
      // WebGPU 뷰포트는 위에서 아래로 잰다 (CSS 픽셀)
      stripRenderer.setViewport(cell.x, cell.y, cell.width, cell.height);
      stripRenderer.setScissor(cell.x, cell.y, cell.width, cell.height);
      ratioCamera.aspect = cell.width / cell.height;
      compose(ratioCamera);
      const shown = rig.root.visible;
      rig.root.visible = false;
      stripRenderer.render(scene, ratioCamera);
      rig.root.visible = shown;
      // 좁은 틀은 이름을 틀 너비에 맞춰 줄인다
      context.fillText(RATIOS[i].label, cell.x, cell.y - 5, cell.width);
      if (guides) drawGuides(context, cell, ratioCamera);
    });
  };

  let raf = 0;
  const tick = () => {
    if (editorPose) placeCamera();
    renderer.render(scene, camera);
    const context = workGuides.getContext('2d')!;
    context.clearRect(0, 0, work.clientWidth, work.clientHeight);
    if (guides && composing()) drawGuides(context, { x: 0, y: 0, width: work.clientWidth, height: work.clientHeight }, camera);
    drawStrip();
    raf = requestAnimationFrame(tick);
  };

  // 카메라 개체: 몸체(자리)와 겨누는 곳이 같은 콘텐츠 카메라 값을 나눠 쓴다
  const axes = (): readonly [Vec3, Vec3, Vec3] => {
    const { normal, up } = view.plan();
    const x = new Vector3(...up).cross(new Vector3(...normal)).normalize().toArray();
    return [x, [...up], [...normal]];
  };
  const rigPart = (part: EditableRig['part']): EditableRig => ({
    part,
    page: view.cameraPage,
    get: () => {
      const framed = view.frame();
      return { position: [...framed.position], target: [...framed.target], fovY: framed.fovY };
    },
    set: (pose) => view.setFrame(pose),
    axes,
    // 그 카메라로 보는 동안 끌면 보는 화면이 함께 움직여 끌기가 엉킨다
    locked: () => (composing() ? '카메라 개체는 평면도나 자유 카메라(오른쪽 끌기, F)에서 끈다. 지금은 그 카메라로 보고 있다.' : null),
  });
  const rigObjects: EditableObject[] = [
    { id: RIG_IDS.eye, label: '메인 카메라', group: '카메라', bounds: () => rig.bodyBounds(), rig: rigPart('eye') },
    { id: RIG_IDS.target, label: '겨누는 곳', group: '카메라', bounds: () => rig.markerBounds(), rig: rigPart('target') },
  ];
  const pickTargets = [...view.pickTargets, { id: RIG_IDS.eye, object: rig.body }, { id: RIG_IDS.target, object: rig.marker }];

  const viewProjection = new Matrix4();
  // 고르기: 누른 점에서 광선을 쏴 등록부 장면만 훑는다 (WebGPU는 한 픽셀을 동기로 읽을 수 없다)
  const picker = new RayPicker();
  const editScene: EditScene = {
    content,
    cover: true,
    canvas: () => (renderer.domElement.isConnected ? renderer.domElement : null),
    viewProjection: () => viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
    pick: (x, y, limit) => picker.pick(world, camera, pickTargets, x, y, limit),
    objects: () => [...view.editables, ...rigObjects],
    camera: {
      // 자유 카메라는 지금 보는 자리(콘텐츠 구도나 평면도)에서 시작한다
      current: () => {
        const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        return { position: camera.position.toArray(), forward: forward.toArray() };
      },
      override: (pose) => {
        editorPose = pose;
        placeCamera();
      },
      fovY: () => (camera.fov * Math.PI) / 180,
      // 책상 장면은 판째 눕혀 있다: 월드 +Y가 아니라 판 법선을 위로 삼아야 둘러볼 때 책상이 기울어 보이지 않는다
      up: () => [...view.plan().normal],
    },
  };
  // 꺼져 있는 동안에도 값은 따라간다 (그래픽스에서 옮긴 자리가 켜는 순간 맞아 있게)
  view.follow(() => {}, placeCamera);
  const observer = new ResizeObserver(resize);
  observer.observe(work);
  observer.observe(strip);
  let stopEditing: (() => void) | null = null;

  return {
    togglePlan() {
      plan = !plan;
      // 켤 때 한 번 잰다: 카메라 개체를 끄는 동안 평면도가 따라 움직이면 끌기가 어긋난다
      if (plan) {
        planFov = view.frame().fovY;
        planMin = rigPlanDistance();
      }
      placeCamera();
      return plan;
    },
    toggleGuides() {
      guides = !guides;
      return guides;
    },
    cameraFromView() {
      if (!editorPose) return false;
      const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      view.setCamera(editorPose.position, forward.toArray());
      return true;
    },
    setActive(active) {
      if (active === (stopEditing !== null)) return;
      if (stopEditing) {
        cancelAnimationFrame(raf);
        stopEditing();
        stopEditing = null;
        return;
      }
      resize();
      stopEditing = defineEditScene(editScene);
      tick();
    },
  };
}

function layer(container: HTMLElement, className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  container.append(element);
  return element;
}

/** 캔버스 위에 겹치는 2D 그림판 (누르기는 아래 캔버스로 지나간다) */
function overlay(parent: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'layout-guides';
  parent.append(canvas);
  return canvas;
}

function sizeOverlay(canvas: HTMLCanvasElement, width: number, height: number): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0);
}
