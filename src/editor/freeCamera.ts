import { flySpeed, framePose, levelPose, lookPose, movePose, panPose, poseFromForward, WORLD_UP, type Bounds, type CameraPose, type EditScene, type Vec3 } from '../lib/editable';

/** 오브젝트 모드의 카메라: 콘텐츠가 정한 카메라, 편집기가 움직이는 자유 카메라 */
export type CameraMode = 'content' | 'free';

/** 오른쪽 버튼으로 끌 때 1px에 도는 각 (rad) */
const LOOK_PER_PIXEL = 0.004;
/** Shift를 누르면 이만큼 빨리 난다 */
const FAST = 3;
/** 오른쪽 버튼을 누른 채 휠 한 칸에 날기 빠르기를 바꾸는 비 */
const SPEED_STEP = 1.2;

/** 날기 키 → 카메라 좌표 방향 (x 오른쪽, y 위, z 앞) */
const FLY_KEYS: Readonly<Record<string, readonly [number, number, number]>> = {
  KeyW: [0, 0, 1],
  KeyS: [0, 0, -1],
  KeyA: [-1, 0, 0],
  KeyD: [1, 0, 0],
  KeyE: [0, 1, 0],
  KeyQ: [0, -1, 0],
};

/**
 * 편집기 자유 카메라 (docs/analysis/tuningEditor.md "카메라 바꾸기"). 콘텐츠가 편집 장면에 `camera`(`EditCamera`)를 주면
 * 콘텐츠 카메라와 자유 카메라를 오간다. 자유 카메라는 오른쪽 버튼 끌기로 둘러보고, 오른쪽 버튼을 누른 채 W·A·S·D·Q·E로 난다
 * (누르지 않은 W·E·R은 끌기 도구 그대로). 가운데 버튼 끌기는 화면 평면으로 밀기, 휠은 앞뒤로 다가가기다.
 * 콘텐츠 카메라 상태는 건드리지 않으므로 콘텐츠 카메라로 돌아가면 원래 구도 그대로다.
 */
export class FreeCamera {
  private modeValue: CameraMode = 'content';
  private pose: CameraPose | null = null;
  private readonly keys = new Set<string>();
  private looking: { x: number; y: number } | null = null;
  private panning: { x: number; y: number } | null = null;
  private fast = false;
  private speedScale = 1;
  /** 장면 크기로 정한 날기 빠르기 (월드 단위/초) */
  private baseSpeed = 1;
  /** 자유 카메라를 콘텐츠에 넣은 장면 (치울 때 되돌린다) */
  private applied: EditScene | null = null;

  constructor(
    private readonly scene: () => EditScene | null,
    private readonly boxes: () => readonly Bounds[],
    private readonly onChange: (mode: CameraMode) => void,
  ) {}

  get mode(): CameraMode {
    return this.modeValue;
  }

  /** 지금 장면이 자유 카메라를 받는지 */
  get available(): boolean {
    return Boolean(this.scene()?.camera);
  }

  /** 오른쪽 버튼으로 둘러보는 중인지 (그동안 W·E는 날기 키다) */
  get isLooking(): boolean {
    return this.looking !== null;
  }

  /** 카메라를 바꾼다. 자유로 처음 켜면 콘텐츠 카메라 자리에서 시작한다. 받지 않는 장면이면 `false` */
  setMode(mode: CameraMode): boolean {
    if (mode === 'free' && !this.available) return false;
    this.modeValue = mode;
    if (mode === 'free') {
      this.baseSpeed = flySpeed(this.boxes());
      this.pose ??= this.contentPose();
    } else {
      this.stopInput();
    }
    this.apply();
    this.onChange(mode);
    return true;
  }

  /** 자유 카메라를 콘텐츠 카메라 자리로 옮긴다 */
  resetToContent(): void {
    this.pose = this.contentPose();
    this.apply();
  }

  /** 상자가 화면에 들어오게 물러선다 (F). 콘텐츠 카메라였으면 자유 카메라로 바꾼다 */
  frame(box: Bounds | null): boolean {
    if (!box || !this.available) return false;
    if (this.modeValue !== 'free') this.setMode('free');
    const pose = this.pose ?? this.contentPose();
    if (!pose) return false;
    this.pose = this.level(framePose(pose, box, this.scene()?.camera?.fovY?.() ?? Math.PI / 3));
    this.apply();
    return true;
  }

  /** 장면이 바뀌거나 모드를 켜고 끌 때: `on`이면 지금 모드를 콘텐츠에 넣고, 아니면 콘텐츠 카메라로 되돌린다 */
  sync(on: boolean): void {
    if (!on) {
      this.stopInput();
      this.release();
      return;
    }
    if (this.modeValue === 'free' && !this.available) {
      // 새 장면이 자유 카메라를 받지 않는다
      this.modeValue = 'content';
      this.onChange('content');
    }
    this.apply();
  }

  /** 겹 캔버스의 누르기. 오른쪽(둘러보기)·가운데(밀기) 버튼이면 받고 `true`. 콘텐츠 카메라에서 오른쪽으로 끌면 자유 카메라로 바뀐다 */
  pointerDown(event: PointerEvent): boolean {
    if (event.button !== 2 && event.button !== 1) return false;
    if (this.modeValue !== 'free' && !this.setMode('free')) return false;
    if (event.button === 2) this.looking = { x: event.clientX, y: event.clientY };
    else this.panning = { x: event.clientX, y: event.clientY };
    return true;
  }

  /** 끄는 중이면 받고 `true` */
  pointerMove(event: PointerEvent): boolean {
    // 다른 버튼을 누른 채 놓으면 pointerup이 오지 않는다: 눌린 버튼으로 끝을 안다
    if (this.looking && !(event.buttons & 2)) this.pointerUp({ button: 2 } as PointerEvent);
    if (this.panning && !(event.buttons & 4)) this.pointerUp({ button: 1 } as PointerEvent);
    if (!this.pose || (!this.looking && !this.panning)) return false;
    if (this.looking) {
      const dx = event.clientX - this.looking.x;
      const dy = event.clientY - this.looking.y;
      this.looking = { x: event.clientX, y: event.clientY };
      this.pose = lookPose(this.pose, -dx * LOOK_PER_PIXEL, -dy * LOOK_PER_PIXEL, this.upAt(this.pose.position));
    } else if (this.panning) {
      const step = this.speed() * 0.002;
      const dx = event.clientX - this.panning.x;
      const dy = event.clientY - this.panning.y;
      this.panning = { x: event.clientX, y: event.clientY };
      this.pose = this.level(panPose(this.pose, -dx * step, dy * step));
    }
    this.apply();
    return true;
  }

  /** 끌기를 놓는다. 받던 끌기였으면 `true` */
  pointerUp(event: PointerEvent): boolean {
    if (event.button === 2 && this.looking) {
      this.looking = null;
      // 오른쪽 버튼을 놓으면 날기도 멈춘다
      this.keys.clear();
      return true;
    }
    if (event.button === 1 && this.panning) {
      this.panning = null;
      return true;
    }
    return false;
  }

  /** 휠: 자유 카메라면 앞뒤로 다가가고, 오른쪽 버튼을 누른 채면 날기 빠르기를 바꾼다(상태 줄에 보일 글을 돌려준다). 받았으면 `true` */
  wheel(event: WheelEvent): string | boolean {
    if (this.modeValue !== 'free' || !this.pose || event.deltaY === 0) return false;
    const sign = Math.sign(event.deltaY);
    if (this.looking) {
      this.speedScale = Math.max(0.05, Math.min(20, this.speedScale * (sign < 0 ? SPEED_STEP : 1 / SPEED_STEP)));
      return `날기 빠르기 ×${this.speedScale.toFixed(2)}`;
    }
    this.pose = this.level(movePose(this.pose, [0, 0, -sign * this.speed() * 0.15], this.upAt(this.pose.position)));
    this.apply();
    return true;
  }

  /** 키를 누르고 뗀다. 자유 카메라가 받는 키면 `true` (콘텐츠로 보내지 않는다) */
  key(event: KeyboardEvent, down: boolean): boolean {
    if (this.modeValue !== 'free') return false;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      this.fast = down;
      return false;
    }
    if (!FLY_KEYS[event.code] || event.ctrlKey || event.metaKey || event.altKey) return false;
    if (!down) return this.keys.delete(event.code) || !(event.code === 'KeyW' || event.code === 'KeyE');
    // W·E는 오른쪽 버튼을 누른 동안만 날기 키다 (아니면 끌기 도구 단축키)
    if (!this.looking && (event.code === 'KeyW' || event.code === 'KeyE')) return false;
    if (this.looking) this.keys.add(event.code);
    // A·S·D·Q는 자유 카메라인 동안 콘텐츠(걷기)로 보내지 않는다
    return true;
  }

  /** 누른 날기 키만큼 옮긴다 (그리기 고리가 매 프레임 부른다) */
  step(seconds: number): void {
    if (this.modeValue !== 'free' || !this.pose || this.keys.size === 0) return;
    const move: [number, number, number] = [0, 0, 0];
    for (const code of this.keys) FLY_KEYS[code].forEach((v, i) => (move[i] += v));
    const length = Math.hypot(...move);
    if (length === 0) return;
    const distance = (this.speed() * Math.min(seconds, 0.1)) / length;
    this.pose = this.level(movePose(this.pose, [move[0] * distance, move[1] * distance, move[2] * distance], this.upAt(this.pose.position)));
    this.apply();
  }

  /** 콘텐츠 카메라로 되돌리고 놓는다 (편집기를 닫을 때) */
  dispose(): void {
    this.stopInput();
    this.release();
  }

  private speed(): number {
    return this.baseSpeed * this.speedScale * (this.fast ? FAST : 1);
  }

  private contentPose(): CameraPose | null {
    const current = this.scene()?.camera?.current();
    return current ? poseFromForward(current.position, current.forward, this.upAt(current.position)) : null;
  }

  /** 그 점의 위쪽 기준 (콘텐츠가 정한다, 없으면 월드 +Y) */
  private upAt(position: Vec3): Vec3 {
    return this.scene()?.camera?.up?.(position) ?? WORLD_UP;
  }

  /** 옮긴 자리의 위쪽 기준으로 수평을 다시 맞춘다 (행성에서 날면 위가 바뀐다) */
  private level(pose: CameraPose): CameraPose {
    return levelPose(pose, this.upAt(pose.position));
  }

  /** 누른 키·끌기를 모두 놓는다 (창이 초점을 잃을 때) */
  stopInput(): void {
    this.keys.clear();
    this.looking = null;
    this.panning = null;
    this.fast = false;
  }

  /** 지금 모드를 콘텐츠에 넣는다 */
  private apply(): void {
    const scene = this.scene();
    if (this.applied && this.applied !== scene) this.release();
    if (!scene?.camera) return;
    if (this.modeValue === 'free' && this.pose) {
      scene.camera.override(this.pose);
      this.applied = scene;
    } else if (this.applied === scene) {
      this.release();
    }
  }

  private release(): void {
    this.applied?.camera?.override(null);
    this.applied = null;
  }
}
