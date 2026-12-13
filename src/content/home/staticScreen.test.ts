import { describe, expect, it } from 'vitest';
import { dissolveStatic, drawStatic, signalCoverage } from './staticScreen';

/** 시험용 고정 난수 */
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('돌아올 때의 노이즈 전환', () => {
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

  it('신호가 잡히면 노이즈가 성글어지다 다 걷힌다', () => {
    expect(signalCoverage(0)).toBe(1);
    expect(signalCoverage(1)).toBe(0);
    expect(signalCoverage(0.7)).toBeLessThan(signalCoverage(0.3));
    const out = new Uint8ClampedArray(width * height * 4);
    const kept = (coverage: number) => {
      dissolveStatic(out, width, height, coverage, seeded());
      let n = 0;
      for (let i = 3; i < out.length; i += 4) if (out[i]) n++;
      return n / (width * height);
    };
    expect(kept(0)).toBe(0);
    expect(kept(1)).toBe(1);
    expect(kept(0.3)).toBeGreaterThan(0.25);
    expect(kept(0.3)).toBeLessThan(0.6);
  });
});
