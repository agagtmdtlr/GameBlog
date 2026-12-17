import { describe, expect, it } from 'vitest';
import { GUST_WAVES, ambienceLevel, leafRustle, loopedBrownNoise, nextCarDelay, outsideAudible, rustleCurve } from './outsideAmbience';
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

  it('나뭇잎은 알갱이로 끊긴 잡음이라 조용한 틈이 있다', () => {
    const data = leafRustle(48000 * 2, 48000);
    expect(Math.max(...data.map(Math.abs))).toBeCloseTo(1, 5);
    const quiet = data.filter((x) => Math.abs(x) < 0.02).length / data.length;
    expect(quiet).toBeGreaterThan(0.1);
  });

  it('나뭇잎은 돌풍이 셀 때만 스치고, 잔잔할 때는 조금만 난다', () => {
    const curve = rustleCurve(OUTSIDE.leavesThreshold, OUTSIDE.leavesCalm);
    expect(curve[0]).toBeCloseTo(OUTSIDE.leavesCalm, 5);
    expect(curve[curve.length - 1]).toBeCloseTo(1, 5);
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
    const middle = curve[Math.floor((curve.length - 1) * ((OUTSIDE.leavesThreshold + 1) / 2))];
    expect(middle).toBeCloseTo(OUTSIDE.leavesCalm, 2);
  });

  it('바람은 낮고, 나뭇잎은 높은 쪽을 깎아 쉬익거리지 않는다 (2026-12-17 사용자 요청)', () => {
    expect(OUTSIDE.windCutoff).toBeLessThan(600);
    expect(OUTSIDE.leavesCenter).toBeLessThan(3000);
    expect(OUTSIDE.leavesTop).toBeLessThan(6000);
    expect(GUST_WAVES.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1, 5);
  });
});
