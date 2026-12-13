import { describe, expect, it } from 'vitest';
import { ROBOT_SECONDS, ROBOT_VOICE, clickRecipe } from './clickSounds';
import { robotBlink } from './handheld/graphics/deskRobot';

describe('책상 키보드·마우스·게임기 효과음 (clickSounds.ts)', () => {
  it('뗄 때는 누를 때보다 작고 짧다', () => {
    for (const kind of ['key', 'mouse', 'button', 'monitor'] as const) {
      const down = clickRecipe(kind, true);
      const up = clickRecipe(kind, false);
      expect(up.noise.gain).toBeLessThan(down.noise.gain);
      expect(up.body.gain).toBeLessThan(down.body.gain);
      expect(up.noise.seconds).toBeLessThan(down.noise.seconds);
    }
  });

  it('마우스는 키보드보다 높고 짧다', () => {
    const key = clickRecipe('key', true);
    const mouse = clickRecipe('mouse', true);
    expect(mouse.noise.frequency).toBeGreaterThan(key.noise.frequency);
    expect(mouse.noise.seconds).toBeLessThan(key.noise.seconds);
  });

  it('로봇 소리는 음높이가 0 위에서 여러 번 오르내린다', () => {
    expect(ROBOT_VOICE.depth).toBeLessThan(ROBOT_VOICE.frequency);
    expect(ROBOT_VOICE.cycles).toBeGreaterThanOrEqual(2);
    expect(ROBOT_SECONDS).toBeGreaterThan(ROBOT_VOICE.attack + ROBOT_VOICE.release);
  });

  it('로봇 눈은 소리가 나는 동안 오르내림마다 한 번 꺼지고, 앞뒤로는 켜져 있다', () => {
    const steps = 1000;
    let offs = 0;
    for (let i = 1; i < steps; i++) {
      const at = (n: number) => robotBlink((n / steps) * ROBOT_SECONDS);
      if (at(i - 1) === 1 && at(i) === 0) offs++;
    }
    expect(offs).toBe(ROBOT_VOICE.cycles);
    expect(robotBlink(-1)).toBe(1);
    expect(robotBlink(ROBOT_SECONDS)).toBe(1);
  });
});
