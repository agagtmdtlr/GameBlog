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

/** 로딩 글자용 5 × 7 픽셀 글꼴 (필요한 글자만) */
const BOOT_FONT: Record<string, readonly string[]> = {
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
};

/**
 * 로딩 화면 마스크 (가로 `width` × 세로 `height`, 어두운 픽셀 1): 가운데에 "LOADING"과 점 `dots`개(0~3)를 두 배 크기 픽셀 글자로 쓴다.
 * 점 자리는 늘 비워 두어 점이 늘어도 글자가 움직이지 않는다.
 */
export function loadingMask(width: number, height: number, dots: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  const scale = 2;
  const word = 'LOADING';
  const glyphWidth = (ch: string) => BOOT_FONT[ch][0].length;
  const gap = 1;
  const wordWidth = [...word].reduce((w, ch) => w + glyphWidth(ch) + gap, 0) + 3 * (glyphWidth('.') + gap) - gap;
  let x = Math.round((width / scale - wordWidth) / 2);
  const top = Math.round((height / scale - 7) / 2);
  const text = word + '.'.repeat(Math.max(0, Math.min(3, dots)));
  for (const ch of text) {
    BOOT_FONT[ch].forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) mask[((top + r) * scale + dy) * width + (x + c) * scale + dx] = 1;
      }
    });
    x += glyphWidth(ch) + gap;
  }
  return mask;
}
