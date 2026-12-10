import type { Input, InputListener, Point, PointerMove, TouchPoint } from '../input';

/**
 * 걷기·나는 조작의 읽기 부분 (DOM 없음, docs/analysis/input.md). 원시 입력을 한 프레임의 `Controls`로 모은다.
 * 키: WASD·방향키(앞뒤·옆), E·Q(위아래), Shift(빠르게). 마우스: 포인터 잠금 중이거나 왼쪽 단추를 누른 채 움직이면 시점.
 * 터치: 캔버스 왼쪽 절반은 누른 자리가 원점인 이동 조이스틱, 오른쪽 절반은 시점 끌기.
 * 포인터 잠금과 조이스틱 그리기는 `WalkFlyControls`(`walkFlyControls.ts`)가 더한다.
 */

/** 가상 조이스틱의 손잡이가 움직일 수 있는 최대 거리 (CSS px). CSS의 원 크기와 맞춘다 */
export const JOYSTICK_RADIUS = 56;
/** 이보다 작게 기울이면 움직이지 않는다 (반지름 대비 비율) */
const JOYSTICK_DEAD_ZONE = 0.12;
/** 터치 드래그는 마우스보다 이동량이 작아서 시점 회전을 키운다 */
const TOUCH_LOOK_SCALE = 2;

/** 한 프레임의 조작. 키보드와 가상 조이스틱을 합친 값이다 */
export interface Controls {
  /** 앞(+)·뒤(-) 이동 (-1~1을 넘을 수 있다. 콘텐츠가 정규화한다) */
  forward: number;
  /** 오른쪽(+)·왼쪽(-) 이동 */
  strafe: number;
  /** 위(+, E)·아래(-, Q) 이동. 나는 카메라처럼 위아래로 움직이는 콘텐츠만 쓴다 */
  rise: number;
  /** Shift를 누르고 있는지 (빠르게 움직이기) */
  fast: boolean;
  /** 이번 프레임에 쌓인 시점 회전 (포인터 이동량) */
  lookX: number;
  lookY: number;
}

/** 화면에 그릴 가상 조이스틱의 상태 (CSS px, 뷰포트 기준) */
export interface JoystickState {
  origin: Point;
  /** 손잡이의 원점 기준 위치. 길이는 `JOYSTICK_RADIUS` 이하다 */
  knob: Point;
}

export class WalkFlyReader implements InputListener {
  private lookX = 0;
  private lookY = 0;
  private stick: { id: number; origin: Point; knob: Point } | null = null;
  private lookTouch: { id: number; last: Point } | null = null;
  private readonly stopListening: () => void;

  constructor(private readonly input: Input) {
    this.stopListening = input.listen(this);
  }

  /** 이번 프레임의 조작. 쌓인 시점 회전은 읽으면 비운다 */
  read(): Controls {
    const input = this.input;
    const stick = this.moveAxis;
    const look = this.consumeLook();
    return {
      forward: Number(input.isDown('KeyW', 'ArrowUp')) - Number(input.isDown('KeyS', 'ArrowDown')) + stick.y,
      strafe: Number(input.isDown('KeyD', 'ArrowRight')) - Number(input.isDown('KeyA', 'ArrowLeft')) + stick.x,
      rise: Number(input.isDown('KeyE')) - Number(input.isDown('KeyQ')),
      fast: input.isDown('ShiftLeft', 'ShiftRight'),
      lookX: look.x,
      lookY: look.y,
    };
  }

  /** 조이스틱 기울기. x는 오른쪽, y는 앞쪽이 양수이고 길이는 1 이하다 */
  get moveAxis(): Point {
    if (!this.stick) return { x: 0, y: 0 };
    const { x, y } = this.stick.knob;
    const amount = Math.hypot(x, y) / JOYSTICK_RADIUS;
    if (amount < JOYSTICK_DEAD_ZONE) return { x: 0, y: 0 };
    // 데드존 밖에서 0부터 다시 올라가도록 길이를 다시 맞춘다.
    const scale = (amount - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE) / amount / JOYSTICK_RADIUS;
    return { x: x * scale, y: -y * scale };
  }

  get joystick(): JoystickState | null {
    return this.stick && { origin: this.stick.origin, knob: this.stick.knob };
  }

  consumeLook(): Point {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  dispose(): void {
    this.stopListening();
  }

  pointerMove({ dx, dy, buttons }: PointerMove): void {
    // 포인터 잠금이 안 되는 환경에서도 왼쪽 버튼 드래그로 시점을 돌릴 수 있다.
    if (this.input.isPointerLocked || (buttons & 1) !== 0) {
      this.lookX += dx;
      this.lookY += dy;
    }
  }

  touchStart(touch: TouchPoint, surface: { left: number; width: number }): void {
    // 캔버스의 가운데로 나눈다. 개발 편집기를 열면 캔버스가 화면 왼쪽 칸만 차지한다.
    const point = { x: touch.x, y: touch.y };
    const onLeft = point.x < surface.left + surface.width / 2;
    if (onLeft && !this.stick) {
      this.stick = { id: touch.id, origin: point, knob: { x: 0, y: 0 } };
    } else if (!onLeft && !this.lookTouch) {
      this.lookTouch = { id: touch.id, last: point };
    }
  }

  touchMove(touch: TouchPoint): void {
    if (this.stick?.id === touch.id) {
      const dx = touch.x - this.stick.origin.x;
      const dy = touch.y - this.stick.origin.y;
      const limit = Math.min(1, JOYSTICK_RADIUS / Math.max(Math.hypot(dx, dy), 1e-6));
      this.stick.knob = { x: dx * limit, y: dy * limit };
    } else if (this.lookTouch?.id === touch.id) {
      this.lookX += (touch.x - this.lookTouch.last.x) * TOUCH_LOOK_SCALE;
      this.lookY += (touch.y - this.lookTouch.last.y) * TOUCH_LOOK_SCALE;
      this.lookTouch.last = { x: touch.x, y: touch.y };
    }
  }

  touchEnd(id: number): void {
    if (this.stick?.id === id) this.stick = null;
    if (this.lookTouch?.id === id) this.lookTouch = null;
  }

  clear(): void {
    this.lookX = 0;
    this.lookY = 0;
    this.stick = null;
    this.lookTouch = null;
  }
}
