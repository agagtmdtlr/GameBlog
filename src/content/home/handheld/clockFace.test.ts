import { describe, expect, it } from 'vitest';
import { clockReading, digitSegments, msUntilNextTick, sameReading } from './clockFace';

describe('탁상 시계 표시', () => {
  it('기기 시각을 24시간 네 자리로 읽는다', () => {
    expect(clockReading(new Date(2026, 11, 2, 7, 5, 0, 0)).digits).toEqual([0, 7, 0, 5]);
    expect(clockReading(new Date(2026, 11, 2, 23, 59, 59, 999)).digits).toEqual([2, 3, 5, 9]);
    expect(clockReading(new Date(2026, 11, 2, 0, 0)).digits).toEqual([0, 0, 0, 0]);
  });

  it('콜론은 1초의 앞 절반만 켜지고, 깜빡임을 끄면 늘 켜진다', () => {
    expect(clockReading(new Date(2026, 11, 2, 12, 0, 0, 100)).colon).toBe(true);
    expect(clockReading(new Date(2026, 11, 2, 12, 0, 0, 600)).colon).toBe(false);
    expect(clockReading(new Date(2026, 11, 2, 12, 0, 0, 600), false).colon).toBe(true);
  });

  it('7세그먼트 숫자 꼴', () => {
    expect([...digitSegments(1)].sort()).toEqual(['b', 'c']);
    expect(digitSegments(8).size).toBe(7);
    expect(digitSegments(0).has('g')).toBe(false);
    for (let d = 0; d < 10; d++) expect(digitSegments(d).size).toBeGreaterThan(1);
  });

  it('같은 표시는 다시 그리지 않고, 다음 0.5초 경계에 다시 본다', () => {
    const a = clockReading(new Date(2026, 11, 2, 9, 30, 10, 100));
    expect(sameReading(null, a)).toBe(false);
    expect(sameReading(a, clockReading(new Date(2026, 11, 2, 9, 30, 11, 200)))).toBe(true);
    expect(sameReading(a, clockReading(new Date(2026, 11, 2, 9, 31, 0, 200)))).toBe(false);
    expect(msUntilNextTick(new Date(2026, 11, 2, 9, 30, 10, 100))).toBe(400);
    expect(msUntilNextTick(new Date(2026, 11, 2, 9, 30, 10, 700))).toBe(300);
  });
});
