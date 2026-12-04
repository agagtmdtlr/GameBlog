import { describe, expect, it } from 'vitest';
import { PBR_OCCLUSION_VIEWS } from '../../lib/shading';
import { skyDirections } from './graphics/sponzaLayer';
import { SPONZA_TUNING } from './tuning';

describe('Sponza', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPONZA_TUNING.problems).toEqual([]);
  });

  it('하늘 가림 방향은 셰이더가 받는 수만큼이고 모두 하늘 쪽 단위 벡터다', () => {
    const directions = skyDirections();
    expect(directions).toHaveLength(PBR_OCCLUSION_VIEWS);
    for (const d of directions) {
      expect(d.length()).toBeCloseTo(1, 6);
      expect(d.y).toBeGreaterThan(0.3);
    }
  });
});
