import { describe, expect, it } from 'vitest';
import { deferredRequested } from './screenPasses';

describe('메인 페이지 디퍼드 시험 (?deferred)', () => {
  it('주소에 deferred가 있을 때만 켠다', () => {
    expect(deferredRequested('')).toBe(false);
    expect(deferredRequested('?profile')).toBe(false);
    expect(deferredRequested('?deferred')).toBe(true);
    expect(deferredRequested('?profile&deferred=1')).toBe(true);
    for (const off of ['0', 'off', 'false']) expect(deferredRequested(`?deferred=${off}`)).toBe(false);
  });
});
