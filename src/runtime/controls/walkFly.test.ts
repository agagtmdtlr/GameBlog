import { describe, expect, it } from 'vitest';
import { Input } from '../input';
import { type Controls, WalkFlyReader } from './walkFly';

/**
 * 옮기기 전 `engine/input.ts`의 `Input`과 `App.readControls` (2026-12-10, 커밋 `bad8369`)를 DOM 없이 옮겨 적은 것 (터치는 2026-12-12에 뺌).
 * 새 원시 입력 + 걷기·나는 조작 모듈이 같은 입력에 같은 `Controls`를 내는지 견준다.
 */
class OldInput {
  private readonly keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  constructor(private readonly locked: () => boolean) {}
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
  }
  readControls(): Controls {
    const look = this.consumeLook();
    return {
      forward: Number(this.isDown('KeyW', 'ArrowUp')) - Number(this.isDown('KeyS', 'ArrowDown')),
      strafe: Number(this.isDown('KeyD', 'ArrowRight')) - Number(this.isDown('KeyA', 'ArrowLeft')),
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

describe('걷기·나는 조작 모듈', () => {
  it('키·마우스를 섞은 같은 입력에 옮기기 전과 같은 Controls가 나온다', () => {
    for (const seed of [1, 2, 3, 42, 2026]) {
      const rand = random(seed);
      let locked = false;
      const old = new OldInput(() => locked);
      const input = new Input({ isPointerLocked: () => locked });
      const reader = new WalkFlyReader(input);

      for (let frame = 0; frame < 400; frame++) {
        const events = Math.floor(rand() * 6);
        for (let e = 0; e < events; e++) {
          const r = rand();
          if (r < 0.45) {
            const code = KEYS[Math.floor(rand() * KEYS.length)];
            if (rand() < 0.6) {
              old.keydown(code);
              input.keyDown(code);
            } else {
              old.keyup(code);
              input.keyUp(code);
            }
          } else if (r < 0.9) {
            const move = { dx: (rand() - 0.5) * 40, dy: (rand() - 0.5) * 40, buttons: rand() < 0.3 ? 1 : rand() < 0.5 ? 2 : 0 };
            old.mousemove(move.dx, move.dy, move.buttons);
            input.pointerMove(move);
          } else if (r < 0.95) {
            locked = !locked;
          } else {
            old.clear();
            input.clear();
          }
        }
        expect(reader.read(), `seed ${seed} frame ${frame}`).toEqual(old.readControls());
      }
    }
  });

  it('지우면 키·시점을 모두 잊고, 끊은 뒤에는 입력을 받지 않는다', () => {
    let locked = true;
    const input = new Input({ isPointerLocked: () => locked });
    const reader = new WalkFlyReader(input);
    input.keyDown('KeyW');
    input.pointerMove({ dx: 5, dy: 5, buttons: 0 });
    input.clear();
    expect(reader.read()).toEqual({ forward: 0, strafe: 0, rise: 0, fast: false, lookX: 0, lookY: 0 });
    reader.dispose();
    locked = true;
    input.pointerMove({ dx: 5, dy: 5, buttons: 0 });
    expect(reader.consumeLook()).toEqual({ x: 0, y: 0 });
  });
});
