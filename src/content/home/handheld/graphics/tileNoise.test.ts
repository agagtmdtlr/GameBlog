import { describe, expect, it } from 'vitest';
import { tileNoise } from './studentDesk';

/** 최적화 전의 식 (같은 모서리 값을 두 번씩 구했다). 결과가 같아야 한다 */
function reference(seed: number, px: number, py: number) {
  const hash = (x: number, y: number) => {
    const ix = ((x % px) + px) % px;
    const iy = ((y % py) + py) % py;
    let h = (ix * 374761393 + iy * 668265263 + seed * 144665) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
    const b = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

describe('tileNoise', () => {
  it('최적화 전과 같은 값을 낸다', () => {
    const now = tileNoise(37, 5, 7);
    const before = reference(37, 5, 7);
    for (let i = 0; i < 500; i++) {
      const x = ((i * 7919) % 1000) / 37 - 5;
      const y = ((i * 104729) % 1000) / 41 - 3;
      expect(now(x, y)).toBe(before(x, y));
    }
  });
});
