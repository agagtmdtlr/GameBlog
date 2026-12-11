import { describe, expect, it } from 'vitest';
import { calendarSheet, sameSheet } from './calendarPage';

describe('스탠드 달력 한 장', () => {
  it('2026년 12월은 화요일에 시작해 5주다', () => {
    const sheet = calendarSheet(new Date(2026, 11, 10));
    expect(sheet).toMatchObject({ year: 2026, month: 12, today: 10 });
    expect(sheet.weeks).toHaveLength(5);
    expect(sheet.weeks[0]).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(sheet.weeks[4]).toEqual([27, 28, 29, 30, 31, null, null]);
  });

  it('일요일에 시작하는 28일짜리 2월은 4주, 토요일에 시작하는 31일 달은 6주다', () => {
    expect(calendarSheet(new Date(2026, 1, 1)).weeks).toHaveLength(4);
    const august = calendarSheet(new Date(2026, 7, 31));
    expect(august.weeks).toHaveLength(6);
    expect(august.weeks[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(august.weeks[5][1]).toBe(31);
  });

  it('윤년 2월은 29일까지다', () => {
    expect(calendarSheet(new Date(2028, 1, 15)).weeks.flat().filter((d) => d !== null)).toHaveLength(29);
  });

  it('날짜가 바뀔 때만 다시 그린다', () => {
    const morning = calendarSheet(new Date(2026, 11, 10, 8));
    expect(sameSheet(null, morning)).toBe(false);
    expect(sameSheet(morning, calendarSheet(new Date(2026, 11, 10, 23, 59)))).toBe(true);
    expect(sameSheet(morning, calendarSheet(new Date(2026, 11, 11)))).toBe(false);
  });
});
