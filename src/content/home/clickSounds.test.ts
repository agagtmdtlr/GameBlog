import { describe, expect, it } from 'vitest';
import { clickRecipe } from './clickSounds';

describe('책상 키보드·마우스·게임기 효과음 (clickSounds.ts)', () => {
  it('뗄 때는 누를 때보다 작고 짧다', () => {
    for (const kind of ['key', 'mouse', 'button'] as const) {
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
});
