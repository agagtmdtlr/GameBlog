import { describe, expect, it } from 'vitest';
import { dateVersionName, dayOf, findPrNumber, makeVersion, readVersion } from './version.mjs';

describe('사이트 버전', () => {
  it('가장 최근 병합 커밋의 PR 번호를 찾는다', () => {
    const log = ['편집기 값 반영\n', "Merge branch 'claude/a'\n\nPR #101\n", "Merge branch 'claude/b'\n\nPR #99\n"].join('\0');
    expect(findPrNumber(log)).toBe(101);
    expect(findPrNumber('본문에 PR #12 처럼 섞인 말\n')).toBeNull();
    expect(findPrNumber('')).toBeNull();
  });

  it('버전명은 서울 날짜와 그날 몇 번째 main 커밋인지다', () => {
    // 서울 자정은 UTC 전날 15시
    expect(dayOf('2026-12-13T15:00:00Z')).toBe('2026.12.14');
    expect(dayOf('2026-12-13T14:59:59Z')).toBe('2026.12.13');
    const times = ['2026-12-14T05:21:10Z', '2026-12-14T01:00:00Z', '2026-12-13T15:10:00Z', '2026-12-13T14:00:00Z'];
    expect(dateVersionName(times)).toBe('2026.12.14-3');
    expect(dateVersionName(times.slice(1))).toBe('2026.12.14-2');
    // 얕은 clone에서 그날 커밋만 받았으면 순번을 셀 수 없다
    expect(dateVersionName(times.slice(0, 2), { complete: false })).toBe('2026.12.14');
    expect(dateVersionName(times, { complete: false })).toBe('2026.12.14-3');
    expect(dateVersionName([])).toBeNull();
  });

  it('얕은 clone이면 번호를 비운다', () => {
    const times = ['2026-12-14T05:21:10+00:00', '2026-12-13T05:00:00+00:00'];
    const base = { commit: 'a0e8a26', time: times[0], count: 312, log: 'PR #101\n', times };
    expect(makeVersion({ ...base, shallow: false })).toEqual({ name: '2026.12.14-1', build: 312, pr: 101, commit: 'a0e8a26', time: base.time, dev: false });
    expect(makeVersion({ ...base, shallow: true }).build).toBeNull();
    expect(makeVersion({ commit: '', time: '', count: NaN, log: '', shallow: false, dev: true })).toEqual({
      name: null,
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
    if (version.commit !== 'unknown') expect(version.name).toMatch(/^\d{4}\.\d\d\.\d\d(-\d+)?$/);
  });
});
