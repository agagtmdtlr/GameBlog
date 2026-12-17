import { describe, expect, it } from 'vitest';
import { createCreakCounter, creakVoice } from './chairCreak';
import { soundDefaults } from './soundTuning';

const CHAIR = soundDefaults('soundChair');

describe('의자 끼익 소리 (chairCreak.ts)', () => {
  it('느리면 소리가 없고, 빠를수록 크고 높고 짧다', () => {
    expect(creakVoice(CHAIR.minSpeed * 0.9, CHAIR)).toBeNull();
    const slow = creakVoice(CHAIR.minSpeed, CHAIR);
    const fast = creakVoice(CHAIR.fullSpeed * 2, CHAIR);
    expect(slow && fast).toBeTruthy();
    expect(fast!.gain).toBeGreaterThan(slow!.gain);
    expect(fast!.frequency).toBeGreaterThan(slow!.frequency);
    expect(fast!.seconds).toBeLessThan(slow!.seconds);
    expect(creakVoice(-CHAIR.fullSpeed, CHAIR)).toEqual(creakVoice(CHAIR.fullSpeed, CHAIR));
  });

  it('돌기 시작할 때 한 번, 그 뒤 한 걸음 돌 때마다 한 번 끼익 한다', () => {
    const counter = createCreakCounter(CHAIR);
    const dt = 1 / 60;
    const delta = 2 * dt; // 초당 2rad
    const total = CHAIR.step * 3.5;
    let creaks = 0;
    for (let turned = 0; turned < total; turned += delta) if (counter.turn(delta, dt) !== null) creaks += 1;
    expect(creaks).toBe(4);
  });

  it('놓은 뒤 천천히 멈출 때는 소리가 없고, 다시 돌리면 바로 난다', () => {
    const counter = createCreakCounter(CHAIR);
    const dt = 1 / 60;
    expect(counter.turn(-3 * dt, dt)).not.toBeNull();
    for (let i = 0; i < 120; i++) expect(counter.turn(0.2 * dt, dt)).toBeNull();
    expect(counter.turn(0, dt)).toBeNull();
    expect(counter.turn(3 * dt, 0)).toBeNull();
    expect(counter.turn(3 * dt, dt)).not.toBeNull();
  });
});
