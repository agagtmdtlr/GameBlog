import { describe, expect, it } from 'vitest';
import { CRICKETS, GUST_WAVES, ambienceLevel, cricketChirps, loopedBrownNoise, nextCarDelay, outsideAudible } from './outsideAmbience';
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

  it('바람·동네 잡음은 되풀이 이음매가 튀지 않고, 높은 소리가 적다', () => {
    const data = loopedBrownNoise(48000 * 2);
    let largest = 0;
    let rough = 0;
    for (let i = 1; i < data.length; i++) {
      const step = Math.abs(data[i] - data[i - 1]);
      largest = Math.max(largest, step);
      rough += step * step;
    }
    expect(Math.max(...data.map(Math.abs))).toBeCloseTo(1, 5);
    // 끝 → 처음 한 걸음이 안에서의 가장 큰 걸음보다 크지 않다
    expect(Math.abs(data[0] - data[data.length - 1])).toBeLessThanOrEqual(largest);
    // 이웃한 표본이 거의 같다 (흰 잡음이면 걸음의 평균 제곱이 값의 평균 제곱의 두 배쯤이다)
    let power = 0;
    for (const x of data) power += x * x;
    expect(rough / power).toBeLessThan(0.05);
  });

  it('풀벌레는 잡음 없는 맑은 음이고, 울음 사이가 조용하며 되풀이 이음매가 0이다', () => {
    const rate = 48000;
    const data = cricketChirps(rate * 8, rate);
    expect(data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0)).toBeCloseTo(1, 5);
    expect(data[0]).toBe(0);
    expect(data[data.length - 1]).toBe(0);
    // 대부분의 시간은 조용하다 (울음은 짧고 드문드문하다)
    const quiet = data.filter((x) => x === 0).length / data.length;
    expect(quiet).toBeGreaterThan(0.6);
    // 잡음이 아니라 음이다: 이웃 표본 걸음이 가장 높은 울음의 사인 걸음(겹쳐 울어도 크기의 합만큼)을 넘지 않는다
    const top = Math.max(...CRICKETS.map(([pitch]) => pitch));
    const together = CRICKETS.reduce((sum, [, , size]) => sum + size, 0);
    let largest = 0;
    for (let i = 1; i < data.length; i++) largest = Math.max(largest, Math.abs(data[i] - data[i - 1]));
    expect(largest).toBeLessThanOrEqual(2 * Math.sin((Math.PI * top) / rate) * together * 1.05);
  });

  it('바람은 낮고, 높은 잡음 줄기가 없다 (2026-12-17 사용자 요청)', () => {
    expect(OUTSIDE.windCutoff).toBeLessThan(600);
    expect(OUTSIDE.townCutoff).toBeLessThan(600);
    expect(Object.keys(OUTSIDE).some((key) => key.startsWith('leaves'))).toBe(false);
    expect(OUTSIDE.cricketGain).toBeLessThan(OUTSIDE.windGain);
    expect(GUST_WAVES.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1, 5);
  });
});
