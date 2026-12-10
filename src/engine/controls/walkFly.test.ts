import { describe, expect, it } from 'vitest';
import { Input, type TouchPoint } from '../input';
import { type Controls, WalkFlyReader } from './walkFly';

/**
 * 옮기기 전 `engine/input.ts`의 `Input`과 `App.readControls` (2026-12-10, 커밋 `bad8369`)를 DOM 없이 옮겨 적은 것.
 * 새 원시 입력 + 걷기·나는 조작 모듈이 같은 입력에 같은 `Controls`를 내는지 견준다.
 */
class OldInput {
  private readonly keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private stick: { id: number; origin: { x: number; y: number }; knob: { x: number; y: number } } | null = null;
  private lookTouch: { id: number; last: { x: number; y: number } } | null = null;
  constructor(
    private readonly locked: () => boolean,
    private readonly rect: { left: number; width: number },
  ) {}
  keydown(code: string) {
    this.keys.add(code);
  }
  keyup(code: string) {
    this.keys.delete(code);
  }
  mousemove(movementX: number, movementY: number, buttons: number) {
    if (this.locked() || (buttons & 1) !== 0) {
      this.lookX += movementX;
      this.lookY += movementY;
    }
  }
  isDown(...codes: string[]) {
    return codes.some((code) => this.keys.has(code));
  }
  get moveAxis() {
    if (!this.stick) return { x: 0, y: 0 };
    const { x, y } = this.stick.knob;
    const amount = Math.hypot(x, y) / 56;
    if (amount < 0.12) return { x: 0, y: 0 };
    const scale = (amount - 0.12) / (1 - 0.12) / amount / 56;
    return { x: x * scale, y: -y * scale };
  }
  get joystick() {
    return this.stick && { origin: this.stick.origin, knob: this.stick.knob };
  }
  consumeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }
  clear() {
    this.keys.clear();
    this.lookX = 0;
    this.lookY = 0;
    this.stick = null;
    this.lookTouch = null;
  }
  touchstart(touches: TouchPoint[]) {
    for (const t of touches) {
      const point = { x: t.x, y: t.y };
      const onLeft = point.x < this.rect.left + this.rect.width / 2;
      if (onLeft && !this.stick) this.stick = { id: t.id, origin: point, knob: { x: 0, y: 0 } };
      else if (!onLeft && !this.lookTouch) this.lookTouch = { id: t.id, last: point };
    }
  }
  touchmove(touches: TouchPoint[]) {
    for (const t of touches) {
      if (this.stick?.id === t.id) {
        const dx = t.x - this.stick.origin.x;
        const dy = t.y - this.stick.origin.y;
        const limit = Math.min(1, 56 / Math.max(Math.hypot(dx, dy), 1e-6));
        this.stick.knob = { x: dx * limit, y: dy * limit };
      } else if (this.lookTouch?.id === t.id) {
        this.lookX += (t.x - this.lookTouch.last.x) * 2;
        this.lookY += (t.y - this.lookTouch.last.y) * 2;
        this.lookTouch.last = { x: t.x, y: t.y };
      }
    }
  }
  touchend(ids: number[]) {
    for (const id of ids) {
      if (this.stick?.id === id) this.stick = null;
      if (this.lookTouch?.id === id) this.lookTouch = null;
    }
  }
  readControls(): Controls {
    const stick = this.moveAxis;
    const look = this.consumeLook();
    return {
      forward: Number(this.isDown('KeyW', 'ArrowUp')) - Number(this.isDown('KeyS', 'ArrowDown')) + stick.y,
      strafe: Number(this.isDown('KeyD', 'ArrowRight')) - Number(this.isDown('KeyA', 'ArrowLeft')) + stick.x,
      rise: Number(this.isDown('KeyE')) - Number(this.isDown('KeyQ')),
      fast: this.isDown('ShiftLeft', 'ShiftRight'),
      lookX: look.x,
      lookY: look.y,
    };
  }
}

/** 고정 씨앗 난수 (mulberry32) */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Space'];
const RECT = { left: 40, top: 0, width: 800, height: 600 };

describe('걷기·나는 조작 모듈', () => {
  it('키·마우스·터치를 섞은 같은 입력에 옮기기 전과 같은 Controls와 조이스틱이 나온다', () => {
    for (const seed of [1, 2, 3, 42, 2026]) {
      const rand = random(seed);
      let locked = false;
      const old = new OldInput(() => locked, RECT);
      const input = new Input({ rect: () => RECT, isPointerLocked: () => locked });
      const reader = new WalkFlyReader(input);
      const fingers = new Set<number>();
      let nextId = 0;
      const point = (id: number): TouchPoint => ({ id, x: RECT.left + rand() * RECT.width, y: rand() * RECT.height });

      for (let frame = 0; frame < 400; frame++) {
        const events = Math.floor(rand() * 6);
        for (let e = 0; e < events; e++) {
          const r = rand();
          if (r < 0.25) {
            const code = KEYS[Math.floor(rand() * KEYS.length)];
            if (rand() < 0.6) {
              old.keydown(code);
              input.keyDown(code);
            } else {
              old.keyup(code);
              input.keyUp(code);
            }
          } else if (r < 0.45) {
            const move = { dx: (rand() - 0.5) * 40, dy: (rand() - 0.5) * 40, buttons: rand() < 0.3 ? 1 : rand() < 0.5 ? 2 : 0 };
            old.mousemove(move.dx, move.dy, move.buttons);
            input.pointerMove(move);
          } else if (r < 0.55) {
            const touches = [point(nextId++), ...(rand() < 0.3 ? [point(nextId++)] : [])];
            touches.forEach((t) => fingers.add(t.id));
            old.touchstart(touches);
            input.touchStart(touches);
          } else if (r < 0.85 && fingers.size > 0) {
            const touches = [...fingers].filter(() => rand() < 0.7).map(point);
            old.touchmove(touches);
            input.touchMove(touches);
          } else if (r < 0.93 && fingers.size > 0) {
            const ids = [...fingers].filter(() => rand() < 0.5);
            ids.forEach((id) => fingers.delete(id));
            old.touchend(ids);
            input.touchEnd(ids);
          } else if (r < 0.96) {
            locked = !locked;
          } else {
            old.clear();
            input.clear();
          }
        }
        expect(reader.joystick, `seed ${seed} frame ${frame}`).toEqual(old.joystick);
        expect(reader.read(), `seed ${seed} frame ${frame}`).toEqual(old.readControls());
      }
    }
  });

  it('왼쪽 절반 터치는 조이스틱, 오른쪽 절반 끌기는 시점이다', () => {
    const input = new Input({ rect: () => RECT, isPointerLocked: () => false });
    const reader = new WalkFlyReader(input);
    input.touchStart([{ id: 1, x: 100, y: 300 }, { id: 2, x: 700, y: 300 }]);
    input.touchMove([{ id: 1, x: 100, y: 200 }, { id: 2, x: 710, y: 295 }]);
    const controls = reader.read();
    expect(controls.forward).toBeCloseTo(1);
    expect(controls.strafe).toBeCloseTo(0);
    expect([controls.lookX, controls.lookY]).toEqual([20, -10]);
    expect(reader.joystick?.knob.x).toBeCloseTo(0);
    expect(reader.joystick?.knob.y).toBeCloseTo(-56);
    input.touchEnd([1]);
    expect(reader.read().forward).toBe(0);
  });

  it('지우면 키·시점·터치를 모두 잊고, 끊은 뒤에는 입력을 받지 않는다', () => {
    let locked = true;
    const input = new Input({ rect: () => RECT, isPointerLocked: () => locked });
    const reader = new WalkFlyReader(input);
    input.keyDown('KeyW');
    input.pointerMove({ dx: 5, dy: 5, buttons: 0 });
    input.touchStart([{ id: 1, x: 100, y: 100 }]);
    input.clear();
    expect(reader.read()).toEqual({ forward: 0, strafe: 0, rise: 0, fast: false, lookX: 0, lookY: 0 });
    expect(reader.joystick).toBeNull();
    reader.dispose();
    locked = true;
    input.pointerMove({ dx: 5, dy: 5, buttons: 0 });
    expect(reader.consumeLook()).toEqual({ x: 0, y: 0 });
  });
});
