import { describe, expect, it } from 'vitest';
import { CHESS_TUNING } from './tuning';

describe('체스 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(CHESS_TUNING.problems).toEqual([]);
  });
});
