/**
 * 메인 페이지 점진 공개의 1단 판단 (docs/plans/progressiveLoad.md). three.js·DOM 없음.
 * 1단은 로딩 막이 걷히기 전에 컴파일해 보여 주고, 나머지 소품(2단)은 `handheldView`의 `revealRest`가 막이 걷힌 뒤 하나씩 나타낸다.
 */

/**
 * 1단 소품 종류. 방·책상은 소품이 아니라 늘 1단이다. 종류를 더하면 막이 걷히기 전에 컴파일할 것이 늘고,
 * 빼면 첫 화면에서 그 소품이 뒤늦게 나타난다.
 */
export const FIRST_TIER_KINDS: ReadonlySet<string> = new Set(['handheld', 'monitor', 'computer', 'robot']);

/** 주소의 `?progressive=off`(`0`·`false`도)면 점진 공개를 끄고 한 번에 다 컴파일한다 (비교용). 기본은 켠다 */
export function progressiveRequested(search: string): boolean {
  const value = new URLSearchParams(search).get('progressive')?.toLowerCase();
  return value !== 'off' && value !== '0' && value !== 'false';
}
