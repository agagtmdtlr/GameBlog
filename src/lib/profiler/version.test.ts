import { describe, expect, it } from 'vitest';
import { compareVersion, fetchDeployedVersion, formatVersionLine, formatVersionTag, formatVersionTime, parseVersion, versionName, type BuildVersion } from './version';

const v312: BuildVersion = { name: '2026.12.14-3', build: 312, pr: 101, commit: 'a0e8a26', time: '2026-12-14T05:21:10+00:00', dev: false };
const v313: BuildVersion = { ...v312, name: '2026.12.14-4', build: 313, pr: 102, commit: 'b1c2d3e' };
const localTime = formatVersionTime(v312.time);

describe('사이트 버전', () => {
  it('빌드가 넣은 글을 읽고, 틀린 모양은 버린다', () => {
    expect(parseVersion(JSON.stringify(v312))).toEqual(v312);
    expect(parseVersion('{"commit":"abc1234","build":0,"pr":"9"}')).toEqual({ name: null, build: null, pr: null, commit: 'abc1234', time: null, dev: false });
    expect(parseVersion(undefined)).toBeNull();
    expect(parseVersion('not json')).toBeNull();
    expect(parseVersion({ build: 3 })).toBeNull();
  });

  it('날짜 버전명이 이름이고, 없으면 v번호, 그것도 없으면 커밋이다', () => {
    expect(versionName(v312)).toBe('2026.12.14-3');
    expect(versionName({ ...v312, name: null })).toBe('v312');
    expect(versionName({ ...v312, name: null, build: null })).toBe('a0e8a26');
  });

  it('버전 줄에 번호·PR·커밋·시각과 배포 비교를 적는다', () => {
    expect(localTime).toMatch(/^\d\d:\d\d$/);
    expect(formatVersionLine(v312, { state: 'latest' })).toBe(`VER  2026.12.14-3  #101  a0e8a26  ${localTime}  latest`);
    expect(formatVersionLine(v312, { state: 'newer', deployed: v313 })).toBe(`VER  2026.12.14-3  #101  a0e8a26  ${localTime}  new 2026.12.14-4: reload`);
    expect(formatVersionLine(v312, { state: 'unknown' })).toBe(`VER  2026.12.14-3  #101  a0e8a26  ${localTime}`);
    expect(formatVersionLine({ ...v312, dev: true }, { state: 'checking' })).toBe(`VER  2026.12.14-3  #101  a0e8a26  ${localTime}  dev`);
    expect(formatVersionLine(null, { state: 'checking' })).toBe('VER  --');
  });

  it('기본 표시에는 짧은 이름과 새 배포 알림만 붙인다', () => {
    expect(formatVersionTag(v312, { state: 'latest' })).toBe('2026.12.14-3');
    expect(formatVersionTag(v312, { state: 'checking' })).toBe('2026.12.14-3');
    expect(formatVersionTag(v312, { state: 'newer', deployed: v313 })).toBe('2026.12.14-3  new 2026.12.14-4: reload');
    expect(formatVersionTag({ ...v312, dev: true }, { state: 'latest' })).toBe('2026.12.14-3 dev');
    expect(formatVersionTag(null, { state: 'latest' })).toBe('');
  });

  it('배포된 버전과 커밋으로 견준다', () => {
    expect(compareVersion(v312, v312)).toEqual({ state: 'latest' });
    expect(compareVersion(v312, v313)).toEqual({ state: 'newer', deployed: v313 });
    // 캐시에 남은 옛 version.json은 더 새 배포로 보지 않는다
    expect(compareVersion(v313, v312)).toEqual({ state: 'latest' });
    expect(compareVersion(v312, null)).toEqual({ state: 'unknown' });
  });

  it('version.json을 캐시 없이 받는다', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify(v313));
    }) as typeof fetch;
    await expect(fetchDeployedVersion(fake, 'https://example.test/GameBlog/?profile', 42)).resolves.toEqual(v313);
    expect(calls).toEqual([['https://example.test/GameBlog/version.json?t=42', { cache: 'no-store' }]]);
    const failing = (async () => new Response('', { status: 404 })) as typeof fetch;
    await expect(fetchDeployedVersion(failing, 'https://example.test/', 1)).resolves.toBeNull();
  });
});
