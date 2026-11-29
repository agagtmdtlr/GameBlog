import { describe, expect, it } from 'vitest';
import { coverCrop, ditherToLcd } from './lcdDither';

function solid(width: number, height: number, value: number, alpha = 255): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([value, value, value, alpha], i * 4);
  return rgba;
}

describe('ditherToLcd', () => {
  it('어두운 픽셀(1)과 빈 픽셀(0)만 낸다', () => {
    const width = 32;
    const height = 16;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) rgba.set([(i * 37) % 256, (i * 11) % 256, (i * 5) % 256, 255], i * 4);
    const mask = ditherToLcd(rgba, width, height);
    expect(mask.length).toBe(width * height);
    expect(mask.every((v) => v === 0 || v === 1)).toBe(true);
  });

  it('검은 그림은 모두 어둡고, 흰 그림과 투명한 그림은 모두 비어 있다', () => {
    expect(ditherToLcd(solid(8, 8, 0), 8, 8).every((v) => v === 1)).toBe(true);
    expect(ditherToLcd(solid(8, 8, 255), 8, 8).every((v) => v === 0)).toBe(true);
    expect(ditherToLcd(solid(8, 8, 0, 0), 8, 8).every((v) => v === 0)).toBe(true);
  });

  it('밝기 띠는 어두운 쪽일수록 어두운 픽셀이 많다', () => {
    const width = 64;
    const height = 32;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const v = Math.round((x / (width - 1)) * 255);
        rgba.set([v, v, v, 255], (y * width + x) * 4);
      }
    const mask = ditherToLcd(rgba, width, height, { gamma: 1 });
    const darkIn = (from: number, to: number) => {
      let n = 0;
      for (let y = 0; y < height; y++) for (let x = from; x < to; x++) n += mask[y * width + x];
      return n / ((to - from) * height);
    };
    expect(darkIn(0, 16)).toBeGreaterThan(0.7);
    expect(darkIn(48, 64)).toBeLessThan(0.3);
    expect(darkIn(24, 40)).toBeGreaterThan(0.3);
    expect(darkIn(24, 40)).toBeLessThan(0.7);
  });
});

describe('coverCrop', () => {
  it('가로로 긴 그림은 가운데를 액정 비율로 자른다', () => {
    const crop = coverCrop(900, 600, 160, 144);
    expect(crop.height).toBeCloseTo(600);
    expect(crop.width / crop.height).toBeCloseTo(160 / 144);
    expect(crop.x).toBeCloseTo((900 - crop.width) / 2);
    expect(crop.y).toBeCloseTo(0);
  });
});
