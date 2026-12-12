import type { Input, InputListener, Point, PointerMove } from '../input';

/**
 * 걷기·나는 조작의 읽기 부분 (DOM 없음, docs/engine/input.md). 원시 입력을 한 프레임의 `Controls`로 모은다.
 * 키: WASD·방향키(앞뒤·옆), E·Q(위아래), Shift(빠르게). 마우스: 포인터 잠금 중이거나 왼쪽 단추를 누른 채 움직이면 시점.
 * PC 전용이라 터치 조작은 없다 (2026-12-12). 포인터 잠금은 `WalkFlyControls`(`walkFlyControls.ts`)가 더한다.
 */

/** 한 프레임의 조작 */
export interface Controls {
  /** 앞(+)·뒤(-) 이동 (-1~1) */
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

export class WalkFlyReader implements InputListener {
  private lookX = 0;
  private lookY = 0;
  private readonly stopListening: () => void;

  constructor(private readonly input: Input) {
    this.stopListening = input.listen(this);
  }

  /** 이번 프레임의 조작. 쌓인 시점 회전은 읽으면 비운다 */
  read(): Controls {
    const input = this.input;
    const look = this.consumeLook();
    return {
      forward: Number(input.isDown('KeyW', 'ArrowUp')) - Number(input.isDown('KeyS', 'ArrowDown')),
      strafe: Number(input.isDown('KeyD', 'ArrowRight')) - Number(input.isDown('KeyA', 'ArrowLeft')),
      rise: Number(input.isDown('KeyE')) - Number(input.isDown('KeyQ')),
      fast: input.isDown('ShiftLeft', 'ShiftRight'),
      lookX: look.x,
      lookY: look.y,
    };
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

  clear(): void {
    this.lookX = 0;
    this.lookY = 0;
  }
}
