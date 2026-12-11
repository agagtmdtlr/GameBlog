/**
 * 액정 그림 만들기. 어두운/빈 픽셀 마스크(`lcdDither.ts`)를 3D 모델의 액정 텍스처로 칠한다. DOM 없이 계산한다.
 *
 * 액정 픽셀 하나를 텍스처 `LCD_TEXEL`×`LCD_TEXEL` 칸으로 키우고, 칸 사이에 옅은 격자를 남긴다.
 * 빈 픽셀은 올리브 초록 바탕이 비치고, 어두운 픽셀의 오른쪽 아래 이웃에는 옛 액정처럼 옅은 그림자가 진다.
 */

/** 액정 픽셀 하나가 차지하는 텍스처 칸 수 */
export const LCD_TEXEL = 4;

/** 어두운 픽셀 색 (sRGB) */
export const LCD_INK: readonly [number, number, number] = [24, 36, 16];
const BACK_LIGHT: readonly [number, number, number] = [178, 190, 110];
const BACK_DARK: readonly [number, number, number] = [138, 153, 75];
const GRID = 0.9;
const SHADOW = 0.8;

/** 마스크와 상관없는 바탕(초록 그러데이션과 격자)을 RGBA로 만든다. */
export function lcdBackground(width: number, height: number): Uint8ClampedArray {
  const w = width * LCD_TEXEL;
  const h = height * LCD_TEXEL;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const t = (u / w) * 0.4 + (v / h) * 0.6;
      const grid = u % LCD_TEXEL === 0 || v % LCD_TEXEL === 0 ? GRID : 1;
      const o = (v * w + u) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (BACK_LIGHT[c] + (BACK_DARK[c] - BACK_LIGHT[c]) * t) * grid;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** 바탕(`lcdBackground`) 위에 마스크를 칠해 `out`에 쓴다. `out`은 바탕과 크기가 같다. */
export function paintLcd(mask: ArrayLike<number>, width: number, height: number, background: Uint8ClampedArray, out: Uint8ClampedArray): void {
  out.set(background);
  const w = width * LCD_TEXEL;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = mask[y * width + x] === 1;
      const shaded = !dark && x > 0 && y > 0 && mask[(y - 1) * width + x - 1] === 1;
      if (!dark && !shaded) continue;
      for (let sy = 1; sy < LCD_TEXEL; sy++) {
        for (let sx = 1; sx < LCD_TEXEL; sx++) {
          const o = ((y * LCD_TEXEL + sy) * w + x * LCD_TEXEL + sx) * 4;
          if (dark) {
            out[o] = LCD_INK[0];
            out[o + 1] = LCD_INK[1];
            out[o + 2] = LCD_INK[2];
          } else {
            out[o] *= SHADOW;
            out[o + 1] *= SHADOW;
            out[o + 2] *= SHADOW;
          }
        }
      }
    }
  }
}
