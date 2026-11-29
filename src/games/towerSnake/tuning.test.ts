import { describe, expect, it } from 'vitest';
import { TOWER_SNAKE_TUNING } from './tuning';

describe('타워 뱀 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(TOWER_SNAKE_TUNING.problems).toEqual([]);
  });
});
