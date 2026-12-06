/**
 * 메인 페이지 로딩 화면 (2026-12-06 사용자 요청): 신호를 못 잡은 TV처럼 페이지 전체를 흑백 화이트 노이즈로 덮고,
 * 그 노이즈 안에서 `LOADING`과 진행 막대가 희끗희끗 비치게 한다 (판을 따로 두지 않는다).
 * 로딩이 끝나면 신호가 잡히며 노이즈가 알갱이째 성글어져 걷히고, 그 사이로 움직이지 않는 3D 장면이 드러난다.
 *
 * 여기는 DOM 없이 RGBA 버퍼와 수치만 계산한다. 그리기와 붙이기는 `handheldPage.ts`가 한다.
 * 무작위 값은 `random`으로 받아 시험에서 고정할 수 있게 한다.
 */

/** 노이즈 한 알갱이가 차지하는 CSS 픽셀 수 (캔버스를 이만큼 줄여 그리고 화면에서 키운다) */
export const STATIC_GRAIN = 3;

/** 로딩 글자용 5 × 7 픽셀 글꼴 (필요한 글자만) */
const FONT: Record<string, readonly string[]> = {
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
};
const WORD = 'LOADING';
/** 글자 사이 칸 (글꼴 칸) */
const GAP = 1;
/** 글자 줄 너비 (글꼴 칸) */
const WORD_UNITS = [...WORD].reduce((w, ch) => w + FONT[ch][0].length + GAP, 0) - GAP;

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

/** 글자·막대 자리. 크기는 노이즈 캔버스 픽셀이다. 시험과 그리기가 함께 쓴다. */
export function loadingPanel(width: number, height: number) {
  const scale = Math.max(1, Math.floor(Math.min(width * 0.42, height * 0.7) / WORD_UNITS));
  const word = { width: WORD_UNITS * scale, height: 7 * scale };
  const pad = 4 * scale;
  const barGap = 3 * scale;
  const barHeight = Math.max(4, 2 * scale);
  const innerHeight = word.height + barGap + barHeight;
  const left = Math.round((width - word.width) / 2);
  const top = Math.round((height - innerHeight) / 2);
  return {
    scale,
    word: { left, top, ...word },
    bar: { left, top: top + word.height + barGap, width: word.width, height: barHeight },
    box: { left: left - pad, top: top - pad, width: word.width + pad * 2, height: innerHeight + pad * 2 },
  };
}

/**
 * 노이즈(`drawStatic`을 먼저 칠한 `out`) 안에 `LOADING`과 진행 막대(`progress` 0~1)를 비친다.
 * 글자 자리 둘레의 노이즈를 부드럽게 눌러 어둡게 하고, 글자·막대 칸은 알갱이마다 `strength` 확률로만 밝힌다.
 * 프레임마다 `strength`와 줄 어긋남이 달라 글자가 노이즈 속에서 희끗희끗 깜빡인다.
 */
export function drawLoading(
  out: Uint8ClampedArray,
  width: number,
  height: number,
  progress: number,
  random: () => number,
  strength = 0.7,
): void {
  const { scale, word, bar, box } = loadingPanel(width, height);
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  // 둘레 누르기: 판 가운데에서 가장 어둡고 바깥으로 갈수록 노이즈 그대로 (타원 모양 감쇠)
  const rx = box.width * 0.75;
  const ry = box.height * 1.1;
  for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(height, Math.ceil(cy + ry)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(width, Math.ceil(cx + rx)); x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d >= 1) continue;
      const keep = 0.35 + 0.65 * d;
      const o = (y * width + x) * 4;
      const v = out[o] * keep;
      out[o] = v;
      out[o + 1] = v;
      out[o + 2] = v;
    }
  }
  const glow = (x: number, y: number, chance: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height || random() >= chance) return;
    const o = (y * width + x) * 4;
    const v = 190 + random() * 65;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
  };
  // 줄마다 가끔 한 알갱이씩 옆으로 어긋난다 (신호가 흔들리는 느낌)
  const rowShift: number[] = [];
  for (let r = 0; r < box.height; r++) rowShift.push(random() < 0.12 ? (random() < 0.5 ? -1 : 1) : 0);
  const shiftAt = (y: number) => rowShift[y - box.top] ?? 0;
  let x = word.left;
  for (const ch of WORD) {
    FONT[ch].forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let dy = 0; dy < scale; dy++) {
          const y = word.top + r * scale + dy;
          for (let dx = 0; dx < scale; dx++) glow(x + c * scale + dx + shiftAt(y), y, strength);
        }
      }
    });
    x += (FONT[ch][0].length + GAP) * scale;
  }
  // 막대: 옅게 비치는 테두리, 찬 만큼은 글자처럼 밝게
  const fill = Math.round(clamp01(progress) * (bar.width - 2));
  for (let y = bar.top; y < bar.top + bar.height; y++) {
    for (let bx = bar.left; bx < bar.left + bar.width; bx++) {
      const edge = y === bar.top || y === bar.top + bar.height - 1 || bx === bar.left || bx === bar.left + bar.width - 1;
      const inside = !edge && bx < bar.left + 1 + fill;
      if (inside) glow(bx + shiftAt(y), y, strength);
      else if (edge) glow(bx + shiftAt(y), y, strength * 0.45);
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
