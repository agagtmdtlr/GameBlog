import { describe, expect, it } from 'vitest';
import { DESK_KIND_SPECS } from './deskLayout';
import { FIRST_TIER_KINDS, progressiveRequested } from './progressive';

describe('점진 공개 (progressive)', () => {
  it('주소 `?progressive=off`면 끈다', () => {
    expect(progressiveRequested('')).toBe(true);
    expect(progressiveRequested('?profile')).toBe(true);
    expect(progressiveRequested('?progressive=off')).toBe(false);
    expect(progressiveRequested('?profile&progressive=0')).toBe(false);
  });

  it('1단 종류는 모두 있는 소품 종류다', () => {
    for (const kind of FIRST_TIER_KINDS) expect(Object.keys(DESK_KIND_SPECS)).toContain(kind);
  });
});
