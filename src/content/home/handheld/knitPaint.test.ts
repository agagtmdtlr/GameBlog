import { describe, expect, it } from 'vitest';
import { KNIT, argyleStitch, knitAt } from './knitPaint';

describe('가디건 니트 그림', () => {
  it('되풀이해도 이음매가 없다 (한 장 건너의 높이와 코 색이 같다)', () => {
    for (const kind of ['argyle', 'rib'] as const) {
      for (const [u, v] of [[0.013, 0.004], [0.49, 0.998], [0.987, 0.31]]) {
        const here = knitAt(kind, u, v);
        for (const there of [knitAt(kind, u + 1, v), knitAt(kind, u, v + 1), knitAt(kind, u - 1, v - 1)]) {
          expect(there.height).toBeCloseTo(here.height, 9);
          expect(argyleStitch(there.i, there.j)).toBe(argyleStitch(here.i, here.j));
        }
      }
    }
  });

  it('마름모와 바탕이 같은 몫이고 가는 선은 그보다 적다', () => {
    const count = new Map<unknown, number>();
    for (let i = 0; i < KNIT.stitches; i++) for (let j = 0; j < KNIT.rows; j++) count.set(argyleStitch(i, j), (count.get(argyleStitch(i, j)) ?? 0) + 1);
    const { ground, diamond, line } = KNIT.argyle;
    expect(Math.abs(count.get(ground)! - count.get(diamond)!)).toBeLessThanOrEqual(0.1 * KNIT.stitches * KNIT.rows);
    expect(count.get(line)!).toBeLessThan(count.get(diamond)!);
    expect(count.get(line)!).toBeGreaterThan(0);
  });
});
