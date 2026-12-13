/**
 * 콘텐츠에서 메인 페이지로 돌아올 때의 짧은 노이즈 전환 (2026-12-08 사용자 결정): 신호를 못 잡은 TV처럼 페이지 전체를
 * 흑백 화이트 노이즈로 덮었다가, 신호가 잡히며 노이즈가 알갱이째 성글어져 걷히고 그 사이로 장면이 드러난다.
 * 2026-12-06~12-13에는 첫 로딩 화면도 이 노이즈였다 (지금 첫 로딩은 노을 표지, `bootCover.ts`).
 *
 * 여기는 DOM 없이 RGBA 버퍼와 수치만 계산한다. 그리기와 붙이기는 `bootCover.ts`의 `StaticVeil`이 한다.
 * 무작위 값은 `random`으로 받아 시험에서 고정할 수 있게 한다.
 */

/** 노이즈 한 알갱이가 차지하는 CSS 픽셀 수 (캔버스를 이만큼 줄여 그리고 화면에서 키운다) */
export const STATIC_GRAIN = 3;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * 화이트 노이즈를 `out`(가로 `width` × 세로 `height` RGBA)에 칠한다.
 * 알갱이는 가로로 조금 번지고(왼쪽 값을 이어받음), 화면을 천천히 흘러내리는 밝은 띠가 있다 (`band`는 띠가 흘러간 줄 수).
 */
export function drawStatic(out: Uint8ClampedArray, width: number, height: number, random: () => number, band = 0): void {
  for (let y = 0; y < height; y++) {
    const roll = (((y - band) % height) + height) % height;
    const lift = 0.85 + 0.25 * Math.exp(-(((roll / height - 0.5) * 6) ** 2)) + (random() - 0.5) * 0.12;
    let value = random();
    for (let x = 0; x < width; x++) {
      if (random() > 0.3) value = random();
      const v = Math.min(255, value * value * 255 * 1.25 * lift);
      const o = (y * width + x) * 4;
      out[o] = v;
      out[o + 1] = v;
      out[o + 2] = v;
      out[o + 3] = 255;
    }
  }
}

/**
 * 신호가 잡히는 동안(`t` 0 → 1) 노이즈가 남는 몫. 1이면 장면이 안 보이고 0이면 다 걷혔다.
 * 처음에는 천천히, 끝으로 갈수록 빨리 걷힌다.
 */
export function signalCoverage(t: number): number {
  const k = clamp01(t);
  return k >= 1 ? 0 : (1 - k) ** 1.6;
}

/**
 * 노이즈를 알갱이째 성글게 걷는다: 알갱이마다 `coverage` 확률로만 남기고 나머지는 투명하게 해 밑의 장면이 비친다.
 * 몇 줄 띠는 더 짙게 남겨 신호가 덜 잡힌 줄이 지나가게 한다 (`band`는 띠 자리, 시간에 따라 늘린다).
 */
export function dissolveStatic(out: Uint8ClampedArray, width: number, height: number, coverage: number, random: () => number, band = 0): void {
  for (let y = 0; y < height; y++) {
    const roll = (((y - band) % height) + height) % height;
    const streak = Math.exp(-(((roll / height - 0.5) * 9) ** 2));
    const keep = Math.min(1, coverage * (1 + streak * 1.6));
    for (let x = 0; x < width; x++) {
      out[(y * width + x) * 4 + 3] = random() < keep ? 255 : 0;
    }
  }
}
