import { describe, expect, it } from 'vitest';
import { findPrNumber, makeVersion, readVersion } from './version.mjs';

describe('사이트 버전', () => {
  it('가장 최근 병합 커밋의 PR 번호를 찾는다', () => {
    const log = ['편집기 값 반영\n', "Merge branch 'claude/a'\n\nPR #101\n", "Merge branch 'claude/b'\n\nPR #99\n"].join('\0');
    expect(findPrNumber(log)).toBe(101);
    expect(findPrNumber('본문에 PR #12 처럼 섞인 말\n')).toBeNull();
    expect(findPrNumber('')).toBeNull();
  });

  it('얕은 clone이면 번호를 비운다', () => {
    const base = { commit: 'a0e8a26', time: '2026-12-14T05:21:10+00:00', count: 312, log: 'PR #101\n' };
    expect(makeVersion({ ...base, shallow: false })).toEqual({ build: 312, pr: 101, commit: 'a0e8a26', time: base.time, dev: false });
    expect(makeVersion({ ...base, shallow: true }).build).toBeNull();
    expect(makeVersion({ commit: '', time: '', count: NaN, log: '', shallow: false, dev: true })).toEqual({
      build: null,
      pr: null,
      commit: 'unknown',
      time: null,
      dev: true,
    });
  });

  it('이 저장소의 HEAD를 읽는다', () => {
    const version = readVersion();
    expect(version.commit).toMatch(/^[0-9a-f]{7}$|^unknown$/);
  });
});
