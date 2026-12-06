import { describe, expect, it } from 'vitest';
import { dissolveStatic, drawLoading, drawStatic, loadingPanel, signalCoverage } from './staticScreen';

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

  it('LOADING과 막대는 가운데에 있고, 노이즈 속에서 막대는 진행만큼 밝게 비친다', () => {
    const { box, bar } = loadingPanel(width, height);
    expect(Math.abs(box.left + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.top + box.height / 2 - height / 2)).toBeLessThanOrEqual(1);
    const row = bar.top + Math.floor(bar.height / 2);
    // 노이즈 대신 검은 바탕에 비쳐 보고, 세기 1이면 칸마다 밝다
    const lit = (progress: number) => {
      const out = new Uint8ClampedArray(width * height * 4);
      drawLoading(out, width, height, progress, seeded(), 1);
      let n = 0;
      for (let x = bar.left + 1; x < bar.left + bar.width - 1; x++) if (out[(row * width + x) * 4] > 128) n++;
      return n;
    };
    expect(lit(0)).toBeLessThanOrEqual(2);
    expect(lit(1)).toBeGreaterThanOrEqual(bar.width - 4);
    expect(Math.abs(lit(0.5) - (bar.width - 2) / 2)).toBeLessThanOrEqual(3);
  });

  it('글자 자리 둘레의 노이즈는 눌려 어두워진다', () => {
    const out = new Uint8ClampedArray(width * height * 4);
    drawStatic(out, width, height, seeded());
    const before = out.slice();
    drawLoading(out, width, height, 0, seeded(), 0);
    const { box } = loadingPanel(width, height);
    const o = ((box.top + 1) * width + box.left + 1) * 4;
    expect(out[o]).toBeLessThanOrEqual(before[o]);
    expect(out[0]).toBe(before[0]);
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
