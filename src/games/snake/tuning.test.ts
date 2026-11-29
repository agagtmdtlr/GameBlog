import { describe, expect, it } from 'vitest';
import { SNAKE_TUNING } from './tuning';

describe('뱀 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(SNAKE_TUNING.problems).toEqual([]);
  });
});
