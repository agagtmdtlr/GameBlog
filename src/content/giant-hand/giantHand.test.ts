import { describe, expect, it } from 'vitest';
import { BLOCKS, POND, WATER_HEIGHT } from './objects/composition';
import { groundAt, groundHeight } from './objects/terrain';
import { FRAME, at, project } from './objects/view';
import { GIANT_HAND_TUNING } from './tuning';

describe('거인의 손 구도', () => {
  it('원화 좌표로 놓은 자리는 화면에서 그 좌표로 보인다', () => {
    const { u, v, depth } = project(at(467, 1165, 7.38));
    expect(u).toBeCloseTo(467);
    expect(v).toBeCloseTo(1165);
    expect(depth).toBeCloseTo(7.38);
  });

  it('소녀의 발은 땅에 닿아 있다', () => {
    const [x, y, z] = at(467, 1165, 7.38);
    expect(Math.abs(y - groundHeight(x, z))).toBeLessThan(0.15);
  });

  it('연못 면은 땅 위에 있다', () => {
    for (const [x, y, z] of POND) {
      expect(y).toBeCloseTo(WATER_HEIGHT);
      expect(groundHeight(x, z)).toBeLessThan(WATER_HEIGHT + 0.6);
    }
  });

  it('그림 아래쪽은 땅이고 오른쪽 위 구석은 하늘이다', () => {
    for (const u of [0, FRAME.width / 2, FRAME.width]) expect(groundAt(u, FRAME.height)).not.toBeNull();
    expect(groundAt(FRAME.width - 10, 10)).toBeNull();
  });

  it('큐브는 모두 크기가 있다', () => {
    for (const block of BLOCKS) {
      expect(block.width).toBeGreaterThan(0);
      expect(block.thickness).toBeGreaterThan(0);
      expect(Math.hypot(...block.to.map((value, i) => value - block.from[i]))).toBeGreaterThan(0);
    }
  });

  it('튜닝 저장 파일에 문제가 없다', () => {
    expect(GIANT_HAND_TUNING.problems).toEqual([]);
  });
});
