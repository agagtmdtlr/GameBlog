import {
  axisParam,
  boxSize,
  clientToNdc,
  dragInSpace,
  fovRig,
  lookRig,
  LOOK_PER_PIXEL,
  moveRig,
  planePoint,
  projectRigHandles,
  RIG_SNAP,
  rigHandleAt,
  rigHandleWorld,
  rigRight,
  ringAngle,
  roundRig,
  snapDelta,
  framePoints,
  invert4,
  nextPick,
  placementFrameIn,
  placementSpace,
  projectBoxEdges,
  projectPoint,
  rayFromScreen,
  readPlacement,
  roundPlacement,
  spaceHit,
  spacePointToWorld,
  SURFACE_SNAP,
  transform4,
  type Bounds,
  type EditableObject,
  type EditablePlacement,
  type EditableRig,
  type EditScene,
  type PlaceTool,
  type Placement,
  type PlacementSpace,
  type Ray,
  type RigHandle,
  type RigHandleShape,
  type RigPose,
  type SpacePoint,
  type Vec3,
} from '../lib/editable';
import { TRANSFORM_AXES, transformAxisEditable, type TransformParam, type Tuning } from '../lib/tuning';
import { materialLabel } from '../lib/shading/materialPresets';
import { FreeCamera, type CameraMode } from './freeCamera';

/** 이만큼(px) 넘게 움직이면 누르기가 아니라 끌기로 본다 */
const CLICK_SLOP = 4;
/** 누른 점에서 앞에서 뒤로 찾을 겹친 대상 수 (같은 자리를 다시 누르면 이 차례로 넘어간다) */
const PICK_DEPTH = 8;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fixed = (n: number) => (Math.abs(n) < 1e-9 ? '0' : n.toFixed(3));

const DEG = 180 / Math.PI;

/** 끌어서 바꾸는 것의 이름과 단축키 */
const TOOLS: readonly { tool: PlaceTool; label: string; key: string; help: string }[] = [
  { tool: 'move', label: '옮기기', key: 'W', help: '고른 것을 끌어 놓인 면 위에서 옮긴다' },
  { tool: 'turn', label: '돌리기', key: 'E', help: '고른 것을 끌어 놓인 면의 법선 둘레로 돌린다' },
  { tool: 'scale', label: '크기', key: 'R', help: '고른 것을 끌어 가운데에서 멀어지면 커지고 가까워지면 작아진다' },
];

/** 자리 칸 (값 차례 x, y, turn, scale). 돌린 각은 도(°)로 보인다. 구 표면은 위도·경도(°)·방향 */
const FIELDS: Readonly<Record<TransformParam['space'], readonly { label: string; step: number; scale: number }[]>> = {
  plane: [
    { label: 'x', step: 0.01, scale: 1 },
    { label: 'y', step: 0.01, scale: 1 },
    { label: '돌린 각 (°)', step: 1, scale: DEG },
    { label: '크기', step: 0.01, scale: 1 },
    { label: '높이 z', step: 0.01, scale: 1 },
  ],
  sphere: [
    { label: '위도 (°)', step: 0.1, scale: 1 },
    { label: '경도 (°)', step: 0.1, scale: 1 },
    { label: '방향 (°)', step: 1, scale: DEG },
    { label: '크기', step: 0.01, scale: 1 },
    { label: '높이', step: 0.01, scale: 1 },
  ],
};

/** 카메라 개체를 골랐을 때 도구 이름과 도움말 */
const RIG_TOOLS: Readonly<Record<PlaceTool, { label: string; help: string }>> = {
  move: { label: '옮기기', help: '화살표를 끌면 그 축으로, 몸체를 끌면 화면과 나란히 옮긴다. 몸체는 보는 방향 그대로 겨누는 곳과 함께 간다' },
  turn: { label: '돌리기', help: '파란 고리는 좌우, 빨간 고리는 숙이기, 몸체를 끌면 고개를 돌린다 (자리는 그대로)' },
  scale: { label: '시야각', help: '몸체를 위로 끌면 시야각이 좁아지고(크게 보임) 아래로 끌면 넓어진다' },
};

/** 카메라 개체 손잡이 색 */
const RIG_COLORS: Readonly<Record<RigHandle, string>> = {
  x: '#ff6b6b',
  y: '#7ee08a',
  z: '#5a9bff',
  yaw: '#5a9bff',
  pitch: '#ff6b6b',
  free: '#ffcf5a',
  look: '#ffcf5a',
  fov: '#ffcf5a',
};

/** 시야각 끌기: 위로 이만큼(px) 끌면 시야각이 1/e배 */
const FOV_PIXELS = 200;

/** 이만큼(px) 안이면 카메라 개체 손잡이를 누른 것으로 본다 */
const HANDLE_SLOP = 8;

/** 끄는 중인 카메라 개체 */
interface RigDrag {
  readonly kind: 'rig';
  readonly rig: EditableRig;
  readonly handle: RigHandle;
  readonly start: RigPose;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  /** 손잡이 가운데 (월드, 누른 때) */
  readonly center: Vec3;
  /** 손잡이 가운데와 누른 점 (캔버스 CSS px) */
  readonly centerPx: readonly [number, number];
  readonly grabPx: readonly [number, number];
  /** 보는 사람에서 장면 쪽 (누른 광선) */
  readonly view: Vec3;
  /** 축 옮기기의 누른 자리 (축 위 t) 또는 화면 평면 옮기기의 누른 점 */
  readonly grabT: number | null;
  readonly grabPoint: Vec3 | null;
  moved: boolean;
}

type Drag = PlaceDrag | RigDrag;

/** 끄는 중인 기준 자리 */
interface PlaceDrag {
  readonly kind: 'place';
  readonly placement: EditablePlacement;
  readonly param: TransformParam;
  /** 누른 때의 놓이는 공간 (끄는 동안 고정) */
  readonly space: PlacementSpace;
  readonly start: Placement;
  readonly grab: SpacePoint;
  point: SpacePoint;
  moved: boolean;
  /** 높이 화살표(파랑)를 잡았으면: 판 법선 축(월드, 단위)과 그 위 누른 자리, 판 단위 1의 월드 길이 */
  readonly lift?: { readonly origin: Vec3; readonly axis: Vec3; readonly grabT: number; readonly unit: number };
}

/** 높이 맞춤 (Shift) */
const LIFT_SNAP = 0.05;

/**
 * 편집기의 오브젝트 모드 (docs/tools/editor.md): 콘텐츠가 올린 편집 장면(`lib/editable`)의 오브젝트를
 * 목록과 화면에서 고른다. 모드가 켜진 동안 콘텐츠 캔버스 위에 투명한 겹 캔버스를 덮어 누르기를 받고(콘텐츠로 가지 않는다),
 * 마우스가 가리키는 것과 고른 것의 경계 상자를 그린다. 고르기는 콘텐츠의 픽셀 고르기(`EditScene.pick`)로, 누른 픽셀에 그려진 것을 고르고
 * 같은 자리를 다시 누르면 그 뒤에 겹쳐 그려진 것을 고른다.
 */
export class ObjectsView {
  readonly root = el('section', 'te-objects');
  private readonly list = el('div', 'te-object-list');
  private readonly info = el('div', 'te-object-info');
  private readonly overlay = el('canvas', 'te-overlay');
  private scene: EditScene | null = null;
  private selected: string | null = null;
  private hovered: string | null = null;
  private active = false;
  private frame = 0;
  private down: { x: number; y: number } | null = null;
  /** 누른 점에 겹친 대상 (앞에서 뒤로). 누를 때 한 번 고르고 뗄 때 다시 쓴다 */
  private downHits: readonly string[] = [];
  /** 겹 캔버스 위 마우스 자리. 움직이면 다음 그리기에서 한 번만 가리킨 것을 고른다 (픽셀 고르기는 GPU를 기다린다) */
  private pointer: { x: number; y: number } | null = null;
  private hoverDirty = false;
  /** 목록 단추 (id → 단추). 보이는지·고른 것 표시를 매 프레임 맞춘다 */
  private buttons = new Map<string, HTMLButtonElement>();
  private tool: PlaceTool = 'move';
  private drag: Drag | null = null;
  /** 고른 것의 자리 칸 (값 차례), 도구 단추, ↺ ⌂. 고른 것에 자리가 없으면 비었다 */
  private fields: HTMLInputElement[] = [];
  private toolButtons = new Map<PlaceTool, HTMLButtonElement>();
  private placeButtons: { saved: HTMLButtonElement; reset: HTMLButtonElement } | null = null;
  /** 고른 카메라 개체의 값 줄 */
  private rigFacts: { position: HTMLElement; target: HTMLElement; fov: HTMLElement } | null = null;
  /** 마우스 밑의 카메라 개체 손잡이 (밝게 그린다) */
  private hoverHandle: RigHandle | null = null;
  /** 고른 것의 재질 슬롯 칸 (튜닝 페이지·키 → 고르기) */
  private slotFields: { page: string; key: string; select: HTMLSelectElement }[] = [];
  private shownValue = '';
  /** 콘텐츠 카메라와 편집기 자유 카메라 ("카메라 바꾸기") */
  private readonly camera: FreeCamera;
  private readonly cameraRow = el('section', 'te-camera');
  private readonly cameraButtons = new Map<CameraMode, HTMLButtonElement>();
  private readonly cameraExtras: HTMLButtonElement[] = [];
  private readonly cameraHelp = el('p', 'te-chain-help');
  private lastFrame = 0;
  private readonly onBlur = () => this.camera.stopInput();
  /** 자리를 여기서 바꾸지 않는 콘텐츠(배치 앱에 올라간 것, L8)에서 맨 위에 보이는 안내와 배치 앱 단추 */
  private readonly layoutNote = el('div', 'te-layout-note');
  /** 배치 앱으로 넘어가기 (`setLayoutApp`이 넣는다) */
  private openLayoutApp: (() => void) | null = null;

  /**
   * 자리를 여기서 바꾸지 않을 때, 오브젝트 탭 맨 위에 "자리·카메라는 배치 앱에서" 안내와 넘어가는 단추를 보인다.
   * 오브젝트 탭이 배치 앱과 같은 모양이라 끌어도 안 움직이는 까닭을 몰랐다 (2026-12-13 사용자 제보).
   */
  setLayoutApp(open: () => void): void {
    if (this.placement) return;
    this.openLayoutApp = open;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'te-action te-save';
    go.textContent = '배치 앱으로 열기';
    go.title = '같은 창에서 배치 조정 앱을 연다 (서버는 그대로). 저장 안 한 값은 저장할지 먼저 묻는다';
    go.addEventListener('click', () => open());
    this.layoutNote.replaceChildren(el('p', 'te-layout-note-text', '이 화면에서는 재질만 바꿉니다. 자리·카메라 구도는 배치 앱에서 옮깁니다.'), go);
    this.layoutNote.hidden = false;
  }

  constructor(
    private readonly onSelect: (id: string | null) => void,
    private readonly setStatus: (text: string, error?: boolean) => void,
    /** 편집기가 붙인 콘텐츠의 튜닝 (기준 자리 값이 있는 곳) */
    private readonly tuning: () => Tuning | null,
    /** 끌기를 시작하고 끝낼 때 (그동안의 바뀜을 실행 취소 한 묶음으로) */
    private readonly onDragging: (dragging: boolean) => void = () => {},
    /** 자리를 여기서 바꾸는지. 거짓이면 고르기·재질만 (배치는 배치 앱에서, 결정 L8) */
    private readonly placement = true,
    /** 셰이더 탭의 그 페이지를 연다 (카메라 개체의 "숫자로 고치기") */
    private readonly openPage: ((page: string) => void) | null = null,
  ) {
    this.camera = new FreeCamera(
      () => this.scene,
      () => [...this.boxes().values()].filter((box): box is Bounds => box !== null),
      (mode) => this.renderCamera(mode),
    );
    this.buildCameraRow();
    this.layoutNote.hidden = true;
    this.root.append(
      this.layoutNote,
      this.cameraRow,
      el('p', 'te-chain-help', '왼쪽 화면이나 목록에서 고른다. 같은 자리를 다시 누르면 뒤에 겹친 것, Esc는 고르기 풀기.'),
      this.list,
      this.info,
    );
    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.addEventListener('pointerdown', (event) => {
      if (this.camera.pointerDown(event)) {
        this.capture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (!event.isPrimary || event.button !== 0) return;
      this.down = { x: event.clientX, y: event.clientY };
      this.downHits = this.hitsAt(event.clientX, event.clientY, PICK_DEPTH);
      this.drag = this.startDrag(event.clientX, event.clientY);
      if (this.drag) {
        this.onDragging(true);
        this.capture(event.pointerId);
      }
      event.preventDefault();
    });
    this.overlay.addEventListener('pointerup', (event) => {
      if (this.camera.pointerUp(event)) {
        if (!this.down && this.overlay.hasPointerCapture(event.pointerId)) this.overlay.releasePointerCapture(event.pointerId);
        return;
      }
      const down = this.down;
      const drag = this.drag;
      this.down = null;
      this.drag = null;
      if (drag) this.onDragging(false);
      if (this.overlay.hasPointerCapture(event.pointerId)) this.overlay.releasePointerCapture(event.pointerId);
      this.hoverDirty = true;
      if (drag?.moved) {
        const text = drag.kind === 'rig' ? describeRig(drag.rig.get()) : describe(drag.param, this.placementValue(drag.placement) ?? drag.start);
        this.setStatus(`${this.labelOf(this.selected)}: ${text}.`);
        return;
      }
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) return;
      const hits = this.downHits;
      this.select(nextPick(hits, this.selected));
      if (hits.length > 1) this.setStatus(`여기 겹친 것 ${hits.length}개. 다시 누르면 다음 것을 고른다.`);
    });
    this.overlay.addEventListener('pointercancel', () => {
      if (this.drag) this.onDragging(false);
      this.down = null;
      this.drag = null;
    });
    this.overlay.addEventListener('pointermove', (event) => {
      if (this.camera.pointerMove(event)) return;
      if (this.drag && this.down) {
        this.moveDrag(this.drag, event.clientX, event.clientY, event.shiftKey);
        return;
      }
      this.pointer = { x: event.clientX, y: event.clientY };
      this.hoverDirty = true;
    });
    this.overlay.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.hovered = null;
      this.overlay.style.cursor = '';
    });
    this.overlay.addEventListener(
      'wheel',
      (event) => {
        const result = this.camera.wheel(event);
        if (!result) return;
        event.preventDefault();
        if (typeof result === 'string') this.setStatus(result);
      },
      { passive: false },
    );
    // 오른쪽 버튼은 둘러보기, 가운데 버튼은 밀기다 (메뉴·자동 스크롤을 띄우지 않는다)
    this.overlay.addEventListener('contextmenu', (event) => event.preventDefault());
    this.overlay.addEventListener('mousedown', (event) => event.button === 1 && event.preventDefault());
    // 겹 캔버스의 입력은 콘텐츠·창으로 가지 않는다.
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mousemove', 'click', 'wheel', 'contextmenu']) {
      this.overlay.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  get selection(): string | null {
    return this.selected;
  }

  /** 끌어서 바꿀 것 (W 옮기기, E 돌리기, R 크기) */
  setTool(tool: PlaceTool): void {
    this.tool = tool;
    for (const [name, item] of this.toolButtons) item.classList.toggle('te-on', name === tool);
    const meta = TOOLS.find((t) => t.tool === tool);
    const rig = this.rigOf(this.selected) ? RIG_TOOLS[tool] : null;
    if (meta) this.setStatus(`${rig?.label ?? meta.label} (${meta.key}): ${rig?.help ?? meta.help}. Shift는 격자 맞춤.`);
  }

  /** 콘텐츠의 편집 장면을 붙인다 (없으면 빈 목록). 고른 것이 새 장면에 없으면 푼다. */
  attach(scene: EditScene | null, wanted: string | null = this.selected): void {
    this.scene = scene;
    this.renderList();
    const ids = new Set(scene?.objects().map((o) => o.id) ?? []);
    this.selected = wanted && ids.has(wanted) ? wanted : null;
    this.renderInfo();
    // 장면이 바뀌면 자유 카메라를 새 장면에 다시 넣는다 (받지 않는 장면이면 콘텐츠 카메라로)
    this.camera.sync(this.active);
    this.renderCamera(this.camera.mode);
  }

  /** 카메라 키: F는 고른 것 보기, 자유 카메라면 날기 키. 받았으면 `true` */
  cameraKey(event: KeyboardEvent, down: boolean): boolean {
    if (!this.active) return false;
    if (event.code === 'KeyF' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (down && !event.repeat) this.frameSelected();
      return true;
    }
    return this.camera.key(event, down);
  }

  /** 모드를 켜고 끈다. 켜면 겹 캔버스를 덮고 그리기 고리를 돈다. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      document.body.append(this.overlay);
      window.addEventListener('blur', this.onBlur);
      this.camera.sync(true);
      this.lastFrame = performance.now();
      const loop = (now = performance.now()) => {
        this.camera.step((now - this.lastFrame) / 1000);
        this.lastFrame = now;
        this.draw();
        this.frame = requestAnimationFrame(loop);
      };
      loop();
    } else {
      cancelAnimationFrame(this.frame);
      window.removeEventListener('blur', this.onBlur);
      // 편집 모드를 벗어나면 콘텐츠 카메라로 돌아간다 (다시 켜면 자유 카메라 자리 그대로)
      this.camera.sync(false);
      this.overlay.remove();
      this.hovered = null;
      this.pointer = null;
    }
  }

  select(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.renderInfo();
    this.onSelect(id);
  }

  dispose(): void {
    this.setActive(false);
    this.camera.dispose();
    this.root.remove();
  }

  /** 겹 캔버스 밖으로 끌어도 받는다 (펜·터치 등에서 잡을 수 없는 포인터면 그냥 둔다) */
  private capture(pointerId: number): void {
    try {
      this.overlay.setPointerCapture(pointerId);
    } catch {
      // 잡지 못해도 겹 캔버스 안에서는 끌린다
    }
  }

  /** 고른 것이 화면에 들어오게 자유 카메라를 물러세운다 (F) */
  private frameSelected(): void {
    if (!this.camera.available) {
      this.setStatus('이 콘텐츠는 자유 카메라를 받지 않는다.');
      return;
    }
    const box = this.selected ? (this.boxes().get(this.selected) ?? null) : null;
    if (!box) {
      this.setStatus(this.selected ? `${this.labelOf(this.selected)}: 지금 보이지 않아 볼 수 없다.` : '먼저 오브젝트를 고른다.');
      return;
    }
    if (this.camera.frame(box)) this.setStatus(`${this.labelOf(this.selected)}이 화면에 들어오게 자유 카메라를 옮겼다.`);
  }

  /** 카메라 줄: 콘텐츠·자유 단추, F 고른 것 보기, 콘텐츠 카메라 자리로 */
  private buildCameraRow(): void {
    const modes = el('div', 'te-actions te-camera-modes');
    const label = el('span', 'te-camera-label', '카메라');
    modes.append(label);
    const add = (mode: CameraMode, text: string, help: string) => {
      const item = el('button', 'te-action', text);
      item.type = 'button';
      item.title = help;
      item.addEventListener('click', () => {
        if (!this.camera.setMode(mode)) this.setStatus('이 콘텐츠는 자유 카메라를 받지 않는다.');
        else this.setStatus(mode === 'free' ? '자유 카메라: 오른쪽 버튼을 끌어 둘러보고, 누른 채 WASD·Q·E로 난다.' : '콘텐츠 카메라로 돌아왔다.');
      });
      this.cameraButtons.set(mode, item);
      modes.append(item);
    };
    add('content', '콘텐츠', '콘텐츠가 정한 카메라로 본다');
    add('free', '자유', '편집기가 움직이는 카메라로 본다');
    const frame = el('button', 'te-action', 'F 고른 것 보기');
    frame.type = 'button';
    frame.title = '고른 오브젝트가 화면에 들어오게 자유 카메라를 옮긴다 (F)';
    frame.addEventListener('click', () => this.frameSelected());
    const reset = el('button', 'te-action', '콘텐츠 카메라 자리로');
    reset.type = 'button';
    reset.title = '자유 카메라를 콘텐츠 카메라가 있는 자리로 옮긴다';
    reset.addEventListener('click', () => this.camera.resetToContent());
    this.cameraExtras.push(frame, reset);
    const extras = el('div', 'te-actions');
    extras.append(frame, reset);
    this.cameraRow.append(modes, extras, this.cameraHelp);
    this.renderCamera(this.camera.mode);
  }

  private renderCamera(mode: CameraMode): void {
    const available = this.camera.available;
    for (const [name, item] of this.cameraButtons) {
      item.classList.toggle('te-on', name === mode);
      item.disabled = name === 'free' && !available;
    }
    for (const item of this.cameraExtras) item.disabled = !available;
    this.cameraExtras[1].disabled = !available || mode !== 'free';
    this.cameraHelp.textContent = !available
      ? '이 콘텐츠는 자유 카메라를 받지 않는다 (콘텐츠 카메라로만 본다).'
      : mode === 'free'
        ? '오른쪽 버튼 끌기: 둘러보기, 누른 채 WASD·Q·E: 날기(Shift 빠르게, 휠: 빠르기). 가운데 버튼 끌기: 밀기, 휠: 다가가기.'
        : '오른쪽 버튼으로 끌거나 F를 누르면 자유 카메라로 바뀐다.';
  }

  private objects(): readonly EditableObject[] {
    return this.scene?.objects() ?? [];
  }

  private boxes(): Map<string, Bounds | null> {
    return new Map(this.objects().map((o) => [o.id, o.bounds()]));
  }

  /** 화면 좌표(client px)에서 장면으로 나가는 광선 */
  private rayAt(clientX: number, clientY: number): Ray | null {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    if (!canvas || !viewProjection) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return rayFromScreen(viewProjection, ((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
  }

  /** 화면 좌표(client px)에 그려진 오브젝트 id, 앞의 것부터 `limit`개까지 (콘텐츠의 픽셀 고르기) */
  private hitsAt(clientX: number, clientY: number, limit: number): readonly string[] {
    const canvas = this.scene?.canvas();
    const ndc = canvas ? clientToNdc(canvas.getBoundingClientRect(), clientX, clientY) : null;
    if (!this.scene || !ndc) return [];
    const ids = new Set(this.objects().map((o) => o.id));
    return this.scene.pick(ndc[0], ndc[1], limit).filter((id) => ids.has(id));
  }

  /** 마우스가 움직였으면 가리킨 것을 다시 고르고 커서를 맞춘다 (그리기 고리에서 프레임마다 많아야 한 번) */
  private updateHover(): void {
    this.hoverDirty = false;
    const pointer = this.pointer;
    this.hovered = pointer && !this.drag ? (this.hitsAt(pointer.x, pointer.y, 1)[0] ?? null) : null;
    this.hoverHandle = pointer && !this.drag ? this.rigHandleUnder(pointer.x, pointer.y) : null;
    const grabbable =
      this.hoverHandle !== null ||
      (this.hovered !== null && this.hovered === this.selected && (this.placementOf(this.selected) !== null || this.rigOf(this.selected) !== null));
    this.overlay.style.cursor = grabbable ? (this.tool === 'move' ? 'move' : 'grab') : this.hovered ? 'pointer' : '';
  }

  private labelOf(id: string | null): string {
    return this.objects().find((o) => o.id === id)?.label ?? id ?? '';
  }

  /** 오브젝트의 기준 자리 연결과 그 값의 스키마. 튜닝에 맞는 값이 없으면 `null` */
  private placementOf(id: string | null): { link: EditablePlacement; param: TransformParam } | null {
    if (!this.placement) return null;
    const link = this.objects().find((o) => o.id === id)?.placement;
    const tuning = this.tuning();
    if (!link || !tuning || !tuning.pageIds().includes(link.page)) return null;
    const param = tuning.page(link.page).params[link.key];
    return param?.type === 'transform' ? { link, param } : null;
  }

  private placementValue(link: EditablePlacement): Placement | null {
    const value = this.tuning()?.get(link.page as never, link.key as never) as unknown;
    return readPlacement(value);
  }

  private setPlacement(link: EditablePlacement, value: Placement): void {
    this.tuning()?.set(link.page, link.key, [...roundPlacement(value)]);
  }

  /** 카메라 개체 (자리를 여기서 바꿀 때만) */
  private rigOf(id: string | null): EditableRig | null {
    if (!this.placement || id === null) return null;
    return this.objects().find((o) => o.id === id)?.rig ?? null;
  }

  /** 고른 카메라 개체의 손잡이를 캔버스 CSS px(`width`·`height`) 또는 겹 캔버스 픽셀로 투영한다 */
  private rigShapes(rig: EditableRig, width: number, height: number): { shapes: RigHandleShape[]; center: Vec3; reach: number } | null {
    const viewProjection = this.scene?.viewProjection();
    if (!viewProjection || rig.locked?.()) return null;
    const pose = rig.get();
    const center = rig.part === 'eye' ? pose.position : pose.target;
    // 손잡이는 화면에서 늘 비슷한 크기로: 보는 사람과의 거리에 비례
    const viewer = rayFromScreen(viewProjection, 0, 0)?.origin;
    const distance = viewer ? Math.hypot(center[0] - viewer[0], center[1] - viewer[1], center[2] - viewer[2]) : 1;
    const reach = Math.max(0.05, distance * 0.14);
    const shapes = projectRigHandles(rigHandleWorld(this.tool, rig.part, pose, rig.axes(), reach), viewProjection, width, height);
    return { shapes, center, reach };
  }

  /** 화면 좌표(client px) 밑의 카메라 개체 손잡이 */
  private rigHandleUnder(clientX: number, clientY: number): RigHandle | null {
    const rig = this.rigOf(this.selected);
    const canvas = this.scene?.canvas();
    if (!rig || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const found = this.rigShapes(rig, rect.width, rect.height);
    return found ? rigHandleAt(found.shapes, [clientX - rect.left, clientY - rect.top], HANDLE_SLOP) : null;
  }

  /** 카메라 개체 끌기 시작: 손잡이를 눌렀으면 그것, 아니면 몸체를 누른 때 도구의 기본 손잡이 */
  private startRigDrag(rig: EditableRig, clientX: number, clientY: number): RigDrag | null {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    const ray = this.rayAt(clientX, clientY);
    if (!canvas || !viewProjection || !ray) return null;
    const locked = rig.locked?.();
    if (locked) {
      this.setStatus(locked);
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    const fallback: RigHandle | null =
      this.tool === 'move' ? 'free' : this.tool === 'scale' ? 'fov' : rig.part === 'eye' ? 'look' : null;
    const handle = this.rigHandleUnder(clientX, clientY) ?? (this.downHits.includes(this.selected as string) ? fallback : null);
    if (!handle) return null;
    const start = rig.get();
    const center = rig.part === 'eye' ? start.position : start.target;
    const axes = rig.axes();
    const centerPx = projectPoint(viewProjection, center, rect.width, rect.height) ?? [clientX - rect.left, clientY - rect.top];
    const axis = handle === 'x' ? axes[0] : handle === 'y' ? axes[1] : handle === 'z' ? axes[2] : null;
    const grabT = axis ? axisParam(ray, center, axis) : null;
    if (axis && grabT === null) return null;
    const grabPoint = handle === 'free' ? planePoint(ray, center, ray.direction) : null;
    if (handle === 'free' && !grabPoint) return null;
    return {
      kind: 'rig',
      rig,
      handle,
      start,
      axes,
      center,
      centerPx,
      grabPx: [clientX - rect.left, clientY - rect.top],
      view: ray.direction,
      grabT,
      grabPoint,
      moved: false,
    };
  }

  private moveRigDrag(drag: RigDrag, clientX: number, clientY: number, snap: boolean): void {
    const canvas = this.scene?.canvas();
    const ray = this.rayAt(clientX, clientY);
    if (!canvas || !ray) return;
    const rect = canvas.getBoundingClientRect();
    const point: [number, number] = [clientX - rect.left, clientY - rect.top];
    const { start, axes, handle } = drag;
    const up = axes[2];
    let next: RigPose | null = null;
    if (handle === 'x' || handle === 'y' || handle === 'z') {
      const axis = axes[handle === 'x' ? 0 : handle === 'y' ? 1 : 2];
      const t = axisParam(ray, drag.center, axis);
      if (t === null || drag.grabT === null) return;
      const amount = t - drag.grabT;
      let delta: Vec3 = [axis[0] * amount, axis[1] * amount, axis[2] * amount];
      if (snap) delta = snapDelta(drag.center, delta);
      next = moveRig(start, drag.rig.part, delta);
    } else if (handle === 'free') {
      const hit = drag.grabPoint ? planePoint(ray, drag.grabPoint, drag.view) : null;
      if (!hit || !drag.grabPoint) return;
      let delta: Vec3 = [hit[0] - drag.grabPoint[0], hit[1] - drag.grabPoint[1], hit[2] - drag.grabPoint[2]];
      if (snap) delta = snapDelta(drag.center, delta);
      next = moveRig(start, drag.rig.part, delta);
    } else if (handle === 'yaw' || handle === 'pitch') {
      const axis = handle === 'yaw' ? up : rigRight(start, up);
      if (!axis) return;
      let angle = ringAngle(drag.centerPx, drag.grabPx, point, axis, drag.view);
      if (snap) angle = Math.round(angle / RIG_SNAP.turn) * RIG_SNAP.turn;
      next = handle === 'yaw' ? lookRig(start, up, angle, 0) : lookRig(start, up, 0, angle);
    } else if (handle === 'look') {
      let yaw = -(point[0] - drag.grabPx[0]) * LOOK_PER_PIXEL;
      let pitch = -(point[1] - drag.grabPx[1]) * LOOK_PER_PIXEL;
      if (snap) [yaw, pitch] = [yaw, pitch].map((a) => Math.round(a / RIG_SNAP.turn) * RIG_SNAP.turn);
      next = lookRig(start, up, yaw, pitch);
    } else {
      // 위로 끌면 좁아진다 (FOV_PIXELS px마다 e배)
      next = fovRig(start, Math.exp(-(point[1] - drag.grabPx[1]) / FOV_PIXELS), snap);
    }
    drag.moved = true;
    drag.rig.set(roundRig(next));
  }

  /** 고른 것을 누르면 끌기를 시작한다 (자리를 바꿀 수 있고, 누른 점에 그것이 그려져 있을 때. 앞에 다른 것이 겹쳐도 된다) */
  private startDrag(clientX: number, clientY: number): Drag | null {
    const rig = this.rigOf(this.selected);
    if (rig) return this.startRigDrag(rig, clientX, clientY);
    const found = this.placementOf(this.selected);
    const lift = found && this.tool === 'move' ? this.liftDragAt(found, clientX, clientY) : null;
    if (lift) return lift;
    if (!found && !this.placement && this.selected !== null && this.downHits.includes(this.selected)) {
      // 배치 앱에 올라간 콘텐츠: 끌어도 움직이지 않는 까닭을 알린다
      if (this.objects().find((o) => o.id === this.selected)?.placement) {
        this.setStatus(this.openLayoutApp ? '자리는 배치 앱에서 옮깁니다. 오브젝트 탭 맨 위의 "배치 앱으로 열기"를 누릅니다.' : '자리는 배치 앱(npm run edit -- --layout)에서 옮깁니다.', true);
      }
      return null;
    }
    if (!found || !this.downHits.includes(this.selected as string)) return null;
    const ray = this.rayAt(clientX, clientY);
    const space = placementSpace(found.link);
    const grab = ray ? spaceHit(space, ray) : null;
    const start = this.placementValue(found.link);
    if (!grab || !start) return null;
    return { kind: 'place', placement: found.link, param: found.param, space, start, grab, point: grab, moved: false };
  }

  /**
   * 판 위 오브젝트의 높이 화살표(파랑, 판 법선 쪽): 손잡이 그림과 같은 자리·길이. 화면 좌표(canvas px)로 준다.
   * 판 위가 아니거나 높이를 바꿀 수 없으면 `null`.
   */
  private liftHandle(found: { link: EditablePlacement; param: TransformParam }, width: number, height: number) {
    const value = this.placementValue(found.link);
    const box = this.selected ? (this.boxes().get(this.selected) ?? null) : null;
    const viewProjection = this.scene?.viewProjection();
    const space = placementSpace(found.link);
    if (!value || !box || !viewProjection || space.kind !== 'plane' || !transformAxisEditable(found.param, 'z')) return null;
    const frame = placementFrameIn(space, value);
    const { size } = boxSize(box);
    const reach = Math.max(0.3, Math.max(size[0], size[1]) * 0.6) * 0.8;
    const world = (z: number): Vec3 => {
      const [x, y, w, d] = transform4(frame, [0, 0, z]);
      return [x / d, y / d, w / d];
    };
    const origin = world(0);
    const tip = world(reach);
    const unit = Math.hypot(tip[0] - origin[0], tip[1] - origin[1], tip[2] - origin[2]) / reach;
    if (!(unit > 0)) return null;
    const axis: Vec3 = [(tip[0] - origin[0]) / (unit * reach), (tip[1] - origin[1]) / (unit * reach), (tip[2] - origin[2]) / (unit * reach)];
    const a = projectPoint(viewProjection, origin, width, height);
    const b = projectPoint(viewProjection, tip, width, height);
    return a && b ? { origin, axis, unit, screen: [a, b] as const } : null;
  }

  /** 누른 점이 높이 화살표 위면 높이 끌기를 시작한다 */
  private liftDragAt(found: { link: EditablePlacement; param: TransformParam }, clientX: number, clientY: number): PlaceDrag | null {
    const canvas = this.scene?.canvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const handle = this.liftHandle(found, rect.width, rect.height);
    if (!handle) return null;
    const hit = rigHandleAt([{ handle: 'z', points: [...handle.screen], closed: false }], [clientX - rect.left, clientY - rect.top], HANDLE_SLOP);
    const ray = this.rayAt(clientX, clientY);
    const start = this.placementValue(found.link);
    const grabT = hit && ray ? axisParam(ray, handle.origin, handle.axis) : null;
    if (grabT === null || !start) return null;
    const space = placementSpace(found.link);
    const grab: SpacePoint = [start[0], start[1], 0];
    return { kind: 'place', placement: found.link, param: found.param, space, start, grab, point: grab, moved: false, lift: { origin: handle.origin, axis: handle.axis, grabT, unit: handle.unit } };
  }

  private moveDrag(drag: Drag, clientX: number, clientY: number, snap: boolean): void {
    const down = this.down;
    if (!drag.moved && down && Math.hypot(clientX - down.x, clientY - down.y) <= CLICK_SLOP) return;
    if (drag.kind === 'rig') {
      this.moveRigDrag(drag, clientX, clientY, snap);
      return;
    }
    if (drag.lift) {
      const liftRay = this.rayAt(clientX, clientY);
      const t = liftRay ? axisParam(liftRay, drag.lift.origin, drag.lift.axis) : null;
      if (t === null) return;
      drag.moved = true;
      let lift = drag.start[4] + (t - drag.lift.grabT) / drag.lift.unit;
      if (snap) lift = Math.round(lift / LIFT_SNAP) * LIFT_SNAP;
      const [x, y, turn, scale] = drag.start;
      this.setPlacement(drag.placement, [x, y, turn, scale, lift]);
      return;
    }
    const ray = this.rayAt(clientX, clientY);
    const point = ray ? spaceHit(drag.space, ray) : null;
    if (!point) return;
    drag.moved = true;
    drag.point = point;
    this.setPlacement(drag.placement, dragInSpace(drag.space, this.tool, drag.start, drag.grab, point, snap));
  }

  private renderList(): void {
    this.list.replaceChildren();
    this.buttons.clear();
    const objects = this.objects();
    if (objects.length === 0) {
      this.list.append(el('p', 'te-empty', this.scene ? '고를 오브젝트가 없다.' : '이 콘텐츠는 아직 오브젝트를 올리지 않았다.'));
      return;
    }
    let group: string | undefined;
    for (const object of objects) {
      if (object.group !== group) {
        group = object.group;
        if (group) this.list.append(el('p', 'te-object-group', group));
      }
      const item = el('button', 'te-object-item', object.label);
      item.type = 'button';
      item.title = object.id;
      item.addEventListener('click', () => this.select(object.id));
      this.buttons.set(object.id, item);
      this.list.append(item);
    }
  }

  private renderInfo(): void {
    for (const [id, item] of this.buttons) item.classList.toggle('te-on', id === this.selected);
    const object = this.objects().find((o) => o.id === this.selected);
    if (!object) {
      this.info.replaceChildren(el('p', 'te-chain-help', '고른 것 없음'));
      return;
    }
    const box = object.bounds();
    const rows: [string, string][] = [
      ['id', object.id],
      ['무리', object.group ?? '-'],
    ];
    if (box) {
      const { size, center } = boxSize(box);
      rows.push(['가운데', center.map(fixed).join(', ')], ['크기', size.map(fixed).join(' × ')]);
    } else {
      rows.push(['상자', '지금 보이지 않는다']);
    }
    const table = el('dl', 'te-object-facts');
    for (const [name, value] of rows) table.append(el('dt', undefined, name), el('dd', undefined, value));
    this.info.replaceChildren(el('strong', 'te-object-title', object.label), table, this.renderPlacement(object), this.renderMaterials(object));
  }

  /** 재질 슬롯 칸: 슬롯마다 처음 재질이나 같은 스타일의 프리셋을 고른다 (결정 C6) */
  private renderMaterials(object: EditableObject): HTMLElement {
    this.slotFields = [];
    const wrap = el('section', 'te-place te-slots');
    const tuning = this.tuning();
    const links = (object.materials ?? []).filter((link) => {
      if (!tuning || !tuning.pageIds().includes(link.page)) return false;
      return tuning.page(link.page).params[link.key]?.type === 'material';
    });
    if (!tuning || links.length === 0) return wrap;
    wrap.append(el('p', 'te-object-group', '재질'));
    for (const link of links) {
      const param = tuning.page(link.page).params[link.key];
      if (param.type !== 'material') continue;
      const select = el('select', 'te-place-field');
      for (const id of param.options) {
        const option = el('option', undefined, materialLabel(id));
        option.value = id;
        select.append(option);
      }
      select.title = param.help ?? '';
      select.addEventListener('change', () => {
        tuning.set(link.page, link.key, select.value);
        this.setStatus(`${object.label} ${link.label}: ${materialLabel(select.value)}. 저장해야 파일에 남는다.`);
      });
      const label = el('label', 'te-place-label', link.label);
      label.append(select);
      wrap.append(label);
      this.slotFields.push({ page: link.page, key: link.key, select });
    }
    wrap.append(el('p', 'te-chain-help', '처음 재질은 콘텐츠가 만든 그대로다. 프리셋은 같은 스타일(PBR) 재질 목록에서 고르고, 그림이 있는 면은 그림 위에 바탕색·거칠기·결을 입힌다.'));
    this.syncSlots();
    return wrap;
  }

  /** 재질 칸을 지금 값으로 맞춘다 (펼친 칸은 건드리지 않는다) */
  private syncSlots(): void {
    const tuning = this.tuning();
    if (!tuning) return;
    for (const { page, key, select } of this.slotFields) {
      const value = String(tuning.get(page as never, key as never));
      if (document.activeElement !== select && select.value !== value) select.value = value;
      select.classList.toggle('te-dirty', tuning.isDirty(page, key));
    }
  }

  /** 기준 자리 칸: 도구 단추, x·y·돌린 각·크기, ↺ ⌂. 자리를 바꿀 수 없는 것은 그 까닭 */
  private renderPlacement(object: EditableObject): HTMLElement {
    this.fields = [];
    this.toolButtons.clear();
    this.placeButtons = null;
    this.shownValue = '';
    this.rigFacts = null;
    if (object.rig && this.placement) return this.renderRig(object.rig);
    const found = this.placementOf(object.id);
    if (!found && object.placement && !this.placement) return el('p', 'te-chain-help', '자리는 배치 앱에서 바꾼다 (오브젝트 탭 맨 위 "배치 앱으로 열기"). 여기서는 재질만 바꾼다.');
    if (!found) return el('p', 'te-chain-help', object.placement ? '이 콘텐츠의 튜닝에 이 오브젝트의 자리 값이 없다.' : '이것은 자리를 바꾸지 않는다 (고르기만 된다).');
    const { link, param } = found;
    const wrap = el('section', 'te-place');
    const tools = el('div', 'te-actions te-place-tools');
    for (const meta of TOOLS) {
      const item = el('button', 'te-action', `${meta.label} ${meta.key}`);
      item.type = 'button';
      item.title = `${meta.help} (${meta.key})`;
      item.classList.toggle('te-on', meta.tool === this.tool);
      item.addEventListener('click', () => this.setTool(meta.tool));
      this.toolButtons.set(meta.tool, item);
      tools.append(item);
    }
    const grid = el('div', 'te-place-fields');
    const fields = FIELDS[param.space];
    TRANSFORM_AXES.forEach((axis, i) => {
      const meta = fields[i];
      const input = el('input', 'te-place-field');
      input.type = 'number';
      input.step = String(meta.step);
      input.disabled = !transformAxisEditable(param, axis);
      input.title = input.disabled ? '이 오브젝트는 이 축을 바꾸지 않는다' : '';
      input.addEventListener('change', () => {
        const value = this.placementValue(link);
        const number = Number(input.value);
        if (!value || !Number.isFinite(number)) return;
        const next = [...value] as [number, number, number, number, number];
        next[i] = number / meta.scale;
        this.setPlacement(link, next);
      });
      const label = el('label', 'te-place-label', meta.label);
      label.append(input);
      grid.append(label);
      this.fields.push(input);
    });
    const tuning = this.tuning();
    const saved = el('button', 'te-action', '↺ 저장된 자리');
    saved.type = 'button';
    saved.title = '저장 파일의 자리로 되돌린다';
    saved.addEventListener('click', () => tuning?.resetToSaved(link.page, link.key));
    const reset = el('button', 'te-action', '⌂ 기본 자리');
    reset.type = 'button';
    reset.title = '코드의 기본 자리로 되돌린다';
    reset.addEventListener('click', () => tuning?.resetToDefault(link.page, link.key));
    this.placeButtons = { saved, reset };
    const actions = el('div', 'te-actions');
    actions.append(saved, reset);
    const snapHelp = param.space === 'sphere' ? `위도·경도 ${SURFACE_SNAP}°, 15°` : '0.05, 15°';
    const where = param.space === 'sphere' ? '표면을 따라 옮기고 표면 법선 둘레로 돌린다. ' : '';
    const help = el('p', 'te-chain-help', `화면에서 고른 것을 끌어 바꾼다. ${where}Shift는 격자 맞춤(${snapHelp}). 저장해야 파일에 남는다.`);
    if (param.help) wrap.title = param.help;
    wrap.append(tools, grid, actions, help);
    this.syncPlacement();
    return wrap;
  }

  /** 카메라 개체 칸: 도구 단추(R은 시야각), 지금 값, 숫자로 고치기 */
  private renderRig(rig: EditableRig): HTMLElement {
    const wrap = el('section', 'te-place');
    const tools = el('div', 'te-actions te-place-tools');
    for (const meta of TOOLS) {
      const item = el('button', 'te-action', `${RIG_TOOLS[meta.tool].label} ${meta.key}`);
      item.type = 'button';
      item.title = `${RIG_TOOLS[meta.tool].help} (${meta.key})`;
      item.classList.toggle('te-on', meta.tool === this.tool);
      item.addEventListener('click', () => this.setTool(meta.tool));
      this.toolButtons.set(meta.tool, item);
      tools.append(item);
    }
    const facts = el('dl', 'te-object-facts');
    const position = el('dd');
    const target = el('dd');
    const fov = el('dd');
    facts.append(el('dt', undefined, '자리'), position, el('dt', undefined, '겨누는 곳'), target, el('dt', undefined, '시야각'), fov);
    this.rigFacts = { position, target, fov };
    wrap.append(tools, facts);
    if (rig.page && this.openPage) {
      const page = rig.page;
      const open = el('button', 'te-action', '숫자로 고치기');
      open.type = 'button';
      open.title = '셰이더 탭의 카메라 값 페이지를 연다 (되돌리기·기본값도 거기서)';
      open.addEventListener('click', () => this.openPage?.(page));
      const actions = el('div', 'te-actions');
      actions.append(open);
      wrap.append(actions);
    }
    const help =
      rig.part === 'eye'
        ? 'W: 화살표를 끌면 그 축으로, 몸체를 끌면 화면과 나란히 (겨누는 곳도 함께). E: 파란 고리 좌우, 빨간 고리 숙이기, 몸체 끌기는 고개 돌리기. R: 몸체를 위로 끌면 시야각이 좁아지고 아래로 끌면 넓어진다. Shift는 맞춤(0.05, 5°, 0.5°).'
        : 'W: 화살표를 끌면 그 축으로, ✕를 끌면 화면과 나란히 옮긴다. 카메라는 제자리에서 이곳을 본다. R: 시야각. Shift는 맞춤(0.05, 0.5°).';
    // 장면이 막을 때가 있다 (배치 앱은 그 카메라로 보는 동안): 그때 끌면 상태 줄에 까닭이 나온다
    wrap.append(el('p', 'te-chain-help', `${help} 손잡이가 안 보이면 평면도나 자유 카메라로 본다.`));
    this.syncPlacement();
    return wrap;
  }

  /** 자리 칸을 지금 값으로 맞춘다 (입력 중인 칸은 건드리지 않는다) */
  private syncPlacement(): void {
    const rig = this.rigOf(this.selected);
    if (rig && this.rigFacts) {
      const pose = rig.get();
      const key = `${pose.position}|${pose.target}|${pose.fovY}`;
      if (key === this.shownValue) return;
      this.shownValue = key;
      this.rigFacts.position.textContent = pose.position.map(fixed).join(', ');
      this.rigFacts.target.textContent = pose.target.map(fixed).join(', ');
      this.rigFacts.fov.textContent = `${pose.fovY.toFixed(1)}°`;
      return;
    }
    const found = this.placementOf(this.selected);
    if (!found || this.fields.length === 0) return;
    const value = this.placementValue(found.link);
    if (!value) return;
    const tuning = this.tuning();
    const key = value.join(',');
    if (key !== this.shownValue) {
      this.shownValue = key;
      this.fields.forEach((input, i) => {
        if (document.activeElement !== input) input.value = String(Math.round(value[i] * FIELDS[found.param.space][i].scale * 1000) / 1000);
      });
      // 크기·가운데 줄도 새 자리를 따른다
      const box = this.objects().find((o) => o.id === this.selected)?.bounds();
      const facts = this.info.querySelectorAll('.te-object-facts dd');
      if (box && facts.length >= 4) {
        const { size, center } = boxSize(box);
        facts[2].textContent = center.map(fixed).join(', ');
        facts[3].textContent = size.map(fixed).join(' × ');
      }
    }
    if (this.placeButtons && tuning) {
      this.placeButtons.saved.disabled = !tuning.isDirty(found.link.page, found.link.key);
      const fallback = tuning.defaultOf(found.link.page, found.link.key) as number[];
      this.placeButtons.reset.disabled = value.every((c, i) => c === fallback[i]);
    }
  }

  /** 겹 캔버스를 콘텐츠 캔버스에 맞추고 가리킨 것·고른 것의 상자를 그린다. */
  private draw(): void {
    if (this.hoverDirty && !this.drag) this.updateHover();
    const canvas = this.scene?.canvas() ?? null;
    const viewProjection = this.scene?.viewProjection() ?? null;
    const overlay = this.overlay;
    if (!canvas) {
      overlay.style.display = 'none';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    Object.assign(overlay.style, { display: '', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    const context = overlay.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (!viewProjection) return;
    const boxes = this.boxes();
    for (const [id, item] of this.buttons) item.disabled = !boxes.get(id);
    const stroke = (id: string | null, color: string, lineWidth: number, dash: number[]) => {
      const box = id ? boxes.get(id) : null;
      if (!box) return null;
      const lines = projectBoxEdges(box, viewProjection, width, height);
      context.save();
      context.strokeStyle = color;
      context.lineWidth = lineWidth * ratio;
      context.setLineDash(dash.map((d) => d * ratio));
      context.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        context.moveTo(x0, y0);
        context.lineTo(x1, y1);
      }
      context.stroke();
      context.restore();
      return lines;
    };
    if (this.hovered !== this.selected) stroke(this.hovered, 'rgba(255, 255, 255, 0.85)', 1, [4, 3]);
    const lines = stroke(this.selected, '#ffcf5a', 2, []);
    this.drawHandles(context, viewProjection, boxes.get(this.selected ?? '') ?? null, width, height, ratio);
    this.syncPlacement();
    this.syncSlots();
    const object = this.objects().find((o) => o.id === this.selected);
    if (lines?.length && object) {
      // 이름표: 상자 그림의 왼쪽 위
      const x = Math.max(4 * ratio, Math.min(...lines.flatMap(([a, , c]) => [a, c])));
      const y = Math.max(16 * ratio, Math.min(...lines.flatMap(([, b, , d]) => [b, d])) - 6 * ratio);
      context.font = `${12 * ratio}px system-ui, sans-serif`;
      const text = object.label;
      const w = context.measureText(text).width + 8 * ratio;
      context.fillStyle = 'rgba(30, 31, 36, 0.85)';
      context.fillRect(x, y - 14 * ratio, w, 18 * ratio);
      context.fillStyle = '#ffcf5a';
      context.fillText(text, x + 4 * ratio, y);
    }
  }

  /** 고른 것의 기준 자리 손잡이: 판 위 x(빨강)·y(초록) 축, 돌리기 고리, 크기 선. 지금 도구를 밝게 그린다 */
  private drawHandles(context: CanvasRenderingContext2D, viewProjection: readonly number[], box: Bounds | null, width: number, height: number, ratio: number): void {
    const rig = this.rigOf(this.selected);
    if (rig) {
      this.drawRigHandles(context, rig, viewProjection, width, height, ratio);
      return;
    }
    const found = this.placementOf(this.selected);
    const value = found ? this.placementValue(found.link) : null;
    if (!found || !value || !box) return;
    const space = placementSpace(found.link);
    const frame = placementFrameIn(space, value);
    const { size } = boxSize(box);
    const reach = Math.max(0.3, Math.max(size[0], size[1]) * 0.6);
    const toScreen = (points: readonly (readonly [number, number])[]) =>
      framePoints(frame, points).map((p) => projectPoint(viewProjection, p, width, height));
    const line = (points: readonly (readonly [number, number])[], color: string, lineWidth: number, dash: number[] = [], close = false) => {
      const screen = toScreen(points);
      if (screen.some((p) => !p)) return;
      context.save();
      context.strokeStyle = color;
      context.lineWidth = lineWidth * ratio;
      context.setLineDash(dash.map((d) => d * ratio));
      context.beginPath();
      screen.forEach((p, i) => (i === 0 ? context.moveTo(p![0], p![1]) : context.lineTo(p![0], p![1])));
      if (close) context.closePath();
      context.stroke();
      context.restore();
    };
    const active = (tool: PlaceTool) => this.tool === tool;
    const circle = Array.from({ length: 64 }, (_, i): [number, number] => [Math.cos((i / 64) * Math.PI * 2) * reach, Math.sin((i / 64) * Math.PI * 2) * reach]);
    line(circle, active('turn') ? '#5ad1ff' : 'rgba(90, 209, 255, 0.35)', active('turn') ? 2 : 1, [], true);
    const arrow = (x: number, y: number, color: string) => {
      line([[0, 0], [x, y]], color, active('move') ? 2.5 : 1.2);
      line([[x * 0.82 - y * 0.08, y * 0.82 + x * 0.08], [x, y], [x * 0.82 + y * 0.08, y * 0.82 - x * 0.08]], color, active('move') ? 2.5 : 1.2);
    };
    arrow(reach * 0.8, 0, active('move') ? '#ff6b6b' : 'rgba(255, 107, 107, 0.5)');
    arrow(0, reach * 0.8, active('move') ? '#7ee08a' : 'rgba(126, 224, 138, 0.5)');
    // 높이(파랑): 판 법선 쪽 화살표. 끌면 들어 올리거나 내린다
    const lift = this.liftHandle(found, width, height);
    if (lift) {
      const [a, b] = lift.screen;
      const lifting = this.drag?.kind === 'place' && this.drag.lift !== undefined;
      context.save();
      context.strokeStyle = active('move') ? '#6aa8ff' : 'rgba(106, 168, 255, 0.5)';
      context.fillStyle = context.strokeStyle;
      context.lineWidth = (lifting ? 4 : active('move') ? 2.5 : 1.2) * ratio;
      context.beginPath();
      context.moveTo(a[0], a[1]);
      context.lineTo(b[0], b[1]);
      context.stroke();
      context.beginPath();
      context.arc(b[0], b[1], (active('move') ? 5 : 3.5) * ratio, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    if (active('scale')) {
      const s = reach * 0.7;
      line([[-s, -s], [s, -s], [s, s], [-s, s]], '#ffcf5a', 1.5, [5, 4], true);
    }
    const drag = this.drag?.kind === 'place' ? this.drag : null;
    const inverse = drag?.moved && (this.tool === 'turn' || this.tool === 'scale') ? invert4(frame) : null;
    if (drag && inverse) {
      // 끄는 점을 기준 자리 좌표로 옮겨 그린다
      const [x, y, , w] = transform4(inverse, spacePointToWorld(drag.space, drag.point));
      line([[0, 0], [x / w, y / w]], '#ffffff', 1, [3, 3]);
    }
  }

  /** 카메라 개체 손잡이: 옮기기 축 셋(빨강·초록·파랑), 돌리기 고리 둘, 시야각 글. 누른·가리킨 손잡이를 밝게 그린다 */
  private drawRigHandles(context: CanvasRenderingContext2D, rig: EditableRig, viewProjection: readonly number[], width: number, height: number, ratio: number): void {
    const found = this.rigShapes(rig, width, height);
    if (!found) return;
    const lit = this.drag?.kind === 'rig' ? this.drag.handle : this.hoverHandle;
    for (const shape of found.shapes) {
      const on = shape.handle === lit;
      context.save();
      context.strokeStyle = RIG_COLORS[shape.handle];
      context.globalAlpha = on ? 1 : 0.75;
      context.lineWidth = (on ? 4 : 2.2) * ratio;
      context.beginPath();
      shape.points.forEach((p, i) => (i === 0 ? context.moveTo(p[0], p[1]) : context.lineTo(p[0], p[1])));
      if (shape.closed) context.closePath();
      context.stroke();
      if (!shape.closed) {
        // 화살촉: 끝점에 작은 점
        const [x, y] = shape.points[shape.points.length - 1];
        context.fillStyle = RIG_COLORS[shape.handle];
        context.beginPath();
        context.arc(x, y, (on ? 6 : 4.5) * ratio, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }
    const center = projectPoint(viewProjection, found.center, width, height);
    if (center && this.tool === 'scale') {
      context.save();
      context.font = `${12 * ratio}px system-ui, sans-serif`;
      const text = `시야각 ${rig.get().fovY.toFixed(1)}°`;
      const w = context.measureText(text).width + 8 * ratio;
      context.fillStyle = 'rgba(30, 31, 36, 0.85)';
      context.fillRect(center[0] + 10 * ratio, center[1] + 6 * ratio, w, 18 * ratio);
      context.fillStyle = '#ffcf5a';
      context.fillText(text, center[0] + 14 * ratio, center[1] + 20 * ratio);
      context.restore();
    }
  }
}

/** 상태 줄에 보일 카메라 값 */
function describeRig(pose: RigPose): string {
  return `자리 ${pose.position.map((v) => v.toFixed(2)).join(', ')}, 겨누는 곳 ${pose.target.map((v) => v.toFixed(2)).join(', ')}, 시야각 ${pose.fovY.toFixed(1)}°`;
}

/** 상태 줄에 보일 자리 */
function describe(param: TransformParam, [x, y, turn, scale]: Placement): string {
  if (param.space === 'sphere') return `위도 ${x.toFixed(2)}°, 경도 ${y.toFixed(2)}°, 방향 ${(turn * DEG).toFixed(1)}°`;
  return `x ${x.toFixed(2)}, y ${y.toFixed(2)}, 돌린 각 ${(turn * DEG).toFixed(1)}°, 크기 ${scale.toFixed(2)}`;
}
