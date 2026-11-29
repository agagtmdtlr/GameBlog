import { describe, expect, it } from 'vitest';
import { COLORING_TUNING } from './tuning';

describe('색칠 놀이 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(COLORING_TUNING.problems).toEqual([]);
  });
});
