import { describe, expect, it } from 'vitest';
import { drawLoading, drawStatic, loadingPanel, signalLock } from './staticScreen';

/** 시험용 고정 난수 */
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('로딩 화면 노이즈', () => {
  const width = 480;
  const height = 270;

  it('화이트 노이즈는 흑백이고 어둡고 밝은 알갱이가 섞여 있다', () => {
    const out = new Uint8ClampedArray(width * height * 4);
    drawStatic(out, width, height, seeded());
    let sum = 0;
    let dark = 0;
    let bright = 0;
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      expect(out[o]).toBe(out[o + 1]);
      expect(out[o + 3]).toBe(255);
      sum += out[o];
      if (out[o] < 40) dark++;
      if (out[o] > 200) bright++;
    }
    expect(sum / (width * height)).toBeGreaterThan(60);
    expect(dark / (width * height)).toBeGreaterThan(0.1);
    expect(bright / (width * height)).toBeGreaterThan(0.1);
  });

  it('LOADING 판은 가운데에 있고, 막대는 진행만큼 찬다', () => {
    const { box, bar } = loadingPanel(width, height);
    expect(Math.abs(box.left + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.top + box.height / 2 - height / 2)).toBeLessThanOrEqual(1);
    expect(box.width).toBeLessThan(width);
    const row = bar.top + Math.floor(bar.height / 2);
    const filled = (progress: number) => {
      const out = new Uint8ClampedArray(width * height * 4);
      drawLoading(out, width, height, progress);
      let n = 0;
      for (let x = bar.left + 2; x < bar.left + bar.width - 2; x++) if (out[(row * width + x) * 4] > 128) n++;
      return n;
    };
    expect(filled(0)).toBe(0);
    expect(filled(1)).toBe(bar.width - 4);
    expect(Math.abs(filled(0.5) - (bar.width - 4) / 2)).toBeLessThanOrEqual(1);
  });

  it('신호가 잡히면 노이즈가 걷히고 장면이 제자리로 온다', () => {
    const start = signalLock(0, seeded());
    expect(start.noise).toBe(1);
    expect(signalLock(1, seeded())).toEqual({ noise: 0, roll: 0, shiftX: 0, brightness: 1 });
    expect(signalLock(0.8, seeded()).noise).toBeLessThan(signalLock(0.3, seeded()).noise);
    for (let t = 0; t < 1; t += 0.05) {
      const frame = signalLock(t, seeded());
      expect(frame.roll).toBeGreaterThanOrEqual(0);
      expect(frame.roll).toBeLessThan(1);
    }
  });
});
