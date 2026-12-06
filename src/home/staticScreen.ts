/**
 * 메인 페이지 로딩 화면 (2026-12-06 사용자 요청): 신호를 못 잡은 TV처럼 페이지 전체를 흑백 화이트 노이즈로 덮고,
 * 가운데 검은 판에 `LOADING`과 진행 막대를 쓴다. 로딩이 끝나면 신호가 잡히며 노이즈가 걷히고 그 밑의 3D 장면이 나온다.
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

/** 로딩 판(글자·막대·검은 판)의 자리. 크기는 노이즈 캔버스 픽셀이다. 시험과 그리기가 함께 쓴다. */
export function loadingPanel(width: number, height: number) {
  const scale = Math.max(1, Math.floor(Math.min(width * 0.42, height * 0.7) / WORD_UNITS));
  const word = { width: WORD_UNITS * scale, height: 7 * scale };
  const pad = 3 * scale;
  const barGap = 3 * scale;
  const barHeight = Math.max(5, 3 * scale);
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

/** 노이즈 위에 검은 판과 흰 `LOADING`, 진행 막대(`progress` 0~1)를 칠한다. */
export function drawLoading(out: Uint8ClampedArray, width: number, height: number, progress: number): void {
  const { scale, word, bar, box } = loadingPanel(width, height);
  const set = (x: number, y: number, v: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const o = (y * width + x) * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  };
  for (let y = box.top; y < box.top + box.height; y++) for (let x = box.left; x < box.left + box.width; x++) set(x, y, 0);
  let x = word.left;
  for (const ch of WORD) {
    FONT[ch].forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) set(x + c * scale + dx, word.top + r * scale + dy, 245);
      }
    });
    x += (FONT[ch][0].length + GAP) * scale;
  }
  // 막대: 한 픽셀 흰 테두리, 그 안 한 픽셀 띄우고 채움
  const inner = bar.width - 4;
  const fill = Math.round(clamp01(progress) * inner);
  for (let y = bar.top; y < bar.top + bar.height; y++) {
    for (let bx = bar.left; bx < bar.left + bar.width; bx++) {
      const edge = y === bar.top || y === bar.top + bar.height - 1 || bx === bar.left || bx === bar.left + bar.width - 1;
      const inside = y >= bar.top + 2 && y < bar.top + bar.height - 2 && bx >= bar.left + 2 && bx < bar.left + 2 + fill;
      set(bx, y, edge || inside ? 245 : 0);
    }
  }
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** 신호가 잡히는 한 순간의 모습 (`signalLock`) */
export interface SignalFrame {
  /** 노이즈 덮개의 불투명도 (1이면 장면이 안 보인다) */
  readonly noise: number;
  /** 장면이 위아래로 굴러간 몫 (화면 높이에 대한 0~1, 0이면 제자리) */
  readonly roll: number;
  /** 장면이 가로로 어긋난 몫 (화면 너비에 대한 값) */
  readonly shiftX: number;
  /** 장면 밝기 배수 (신호가 덜 잡힌 동안 깜빡인다) */
  readonly brightness: number;
}

/**
 * 신호가 잡히는 동안(`t` 0 → 1)의 모습: 노이즈가 걷히고, 위아래로 빠르게 굴러가던 장면이 느려지며 멈추고(수직 동기),
 * 가로로 출렁이던 어긋남과 밝기 깜빡임이 잦아든다. `t` = 1이면 장면 그대로다.
 */
export function signalLock(t: number, random: () => number): SignalFrame {
  const k = clamp01(t);
  const rest = 1 - k;
  if (rest === 0) return { noise: 0, roll: 0, shiftX: 0, brightness: 1 };
  const rolled = (1 - easeOut(k)) * 2.2;
  return {
    noise: Math.min(1, rest ** 1.3 * 1.15),
    roll: rolled - Math.floor(rolled),
    shiftX: rest ** 2 * (0.04 * Math.sin(k * 41) + (random() - 0.5) * 0.03),
    brightness: 1 + rest * (random() - 0.3) * 0.9,
  };
}
