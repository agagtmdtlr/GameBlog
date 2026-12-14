import { describe, expect, it } from 'vitest';
import { playButtonAt, playButtonRect } from './playButton';

describe('플레이 버튼', () => {
  it('화면 오른쪽 아래 안쪽에 있다', () => {
    const rect = playButtonRect();
    expect(rect.x).toBeGreaterThan(0.6);
    expect(rect.y).toBeGreaterThan(0.75);
    expect(rect.x + rect.width).toBeLessThan(1);
    expect(rect.y + rect.height).toBeLessThan(1);
  });

  it('uv(v 아래 → 위)로 버튼을 누른 것을 가린다', () => {
    const rect = playButtonRect();
    const u = rect.x + rect.width / 2;
    const v = 1 - (rect.y + rect.height / 2);
    expect(playButtonAt(u, v)).toBe(true);
    expect(playButtonAt(0.5, 0.5)).toBe(false);
    // 위아래가 뒤집히면 오른쪽 위라 버튼이 아니다
    expect(playButtonAt(u, 1 - v)).toBe(false);
    expect(playButtonAt(0.1, v)).toBe(false);
  });
});
