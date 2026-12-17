import { describe, expect, it } from 'vitest';
import { ambienceLevel, nextCarDelay, outsideAudible } from './outsideAmbience';
import { soundDefaults } from './soundTuning';

const OUTSIDE = soundDefaults('soundOutside');
const level = (open: number) => ambienceLevel(open, OUTSIDE.fullAt);

describe('창밖 소리 (outsideAmbience.ts)', () => {
  it('창이 열렸고 덮이지도 가려지지도 않았을 때만 들린다', () => {
    expect(outsideAudible({ open: 0.3, covered: false, hidden: false })).toBe(true);
    expect(outsideAudible({ open: 0, covered: false, hidden: false })).toBe(false);
    expect(outsideAudible({ open: 1, covered: true, hidden: false })).toBe(false);
    expect(outsideAudible({ open: 1, covered: false, hidden: true })).toBe(false);
  });

  it('닫히면 0, 조금 열면 부드럽게 커지고 반쯤 열면 다 들린다', () => {
    expect(level(0)).toBe(0);
    expect(level(-1)).toBe(0);
    expect(level(OUTSIDE.fullAt)).toBe(1);
    expect(level(1)).toBe(1);
    let last = 0;
    for (let open = 0.02; open <= 1; open += 0.02) {
      const now = level(open);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
    expect(level(0.05)).toBeLessThan(0.1);
  });

  it('배경 음악 밑에 깔리고, 차는 가끔 지나간다', () => {
    expect(OUTSIDE.volume).toBeGreaterThan(0);
    expect(OUTSIDE.volume).toBeLessThan(soundDefaults('soundMusic').volume);
    const [min, max] = OUTSIDE.carEvery;
    expect(nextCarDelay(0, OUTSIDE.carEvery)).toBe(min);
    expect(nextCarDelay(1, OUTSIDE.carEvery)).toBe(max);
    expect(min).toBeGreaterThan(OUTSIDE.carRise);
    expect(OUTSIDE.carLow).toBeLessThan(OUTSIDE.carHigh);
  });
});
