/**
 * 액정 로딩 화면과 신호 잡히기 연출 (2026-12-06 사용자 요청). DOM 없이 어두운/빈 픽셀 마스크(어두운 픽셀 1)만 만든다.
 *
 * - 로딩 중: 신호를 못 잡은 TV처럼 액정 가득 지직거리는 노이즈 위에, 가운데 빈 판을 두고 `LOADING`과 진행 막대를 쓴다 (`loadingMask`).
 * - 로딩이 끝나면: 노이즈가 걷히면서 위아래로 굴러가던 화면이 멈추고, 가로로 흔들리던 줄이 자리를 잡아 콘텐츠 그림이 나온다 (`signalMask`).
 *
 * 무작위 값은 `random`으로 받아 시험에서 고정할 수 있게 한다.
 */

/** 노이즈에서 어두운 픽셀의 몫 */
export const NOISE_DENSITY = 0.45;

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
const SCALE = 2;
const GAP = 1;
/** 판 안쪽 여백(픽셀) */
const PAD = 6;
/** 글자와 막대 사이(픽셀) */
const BAR_GAP = 6;
/** 진행 막대 높이(테두리 포함, 픽셀) */
const BAR_HEIGHT = 7;

/** 노이즈 줄의 결: 옛 TV 노이즈처럼 가로로 조금 길게 번진 알갱이와, 위아래로 흐르는 옅고 짙은 띠 */
function noisePixel(y: number, band: number, random: () => number, previous: number): number {
  // 띠: 화면을 천천히 흘러내려가는 짙은 줄
  const density = NOISE_DENSITY + 0.18 * Math.sin((y + band) * 0.11) * Math.sin((y - band * 0.6) * 0.037);
  // 바로 왼쪽 픽셀을 이어받아 알갱이를 가로로 조금 늘인다.
  if (random() < 0.35) return previous;
  return random() < density ? 1 : 0;
}

/** `mask`를 노이즈로 채운다. `band`는 띠가 흘러간 정도(시간에 따라 늘린다). */
export function fillNoise(mask: Uint8Array, width: number, height: number, random: () => number, band = 0): void {
  for (let y = 0; y < height; y++) {
    let previous = random() < NOISE_DENSITY ? 1 : 0;
    for (let x = 0; x < width; x++) {
      previous = noisePixel(y, band, random, previous);
      mask[y * width + x] = previous;
    }
  }
}

/** 로딩 판(글자·막대·여백)의 자리. 시험과 그리기가 함께 쓴다. */
export function loadingPanel(width: number, height: number) {
  const wordWidth = ([...WORD].reduce((w, ch) => w + FONT[ch][0].length + GAP, 0) - GAP) * SCALE;
  const wordHeight = 7 * SCALE;
  const inner = { width: wordWidth, height: wordHeight + BAR_GAP + BAR_HEIGHT };
  const left = Math.round((width - inner.width) / 2);
  const top = Math.round((height - inner.height) / 2);
  return {
    word: { left, top, width: wordWidth, height: wordHeight },
    bar: { left, top: top + wordHeight + BAR_GAP, width: wordWidth, height: BAR_HEIGHT },
    box: { left: left - PAD, top: top - PAD, width: inner.width + PAD * 2, height: inner.height + PAD * 2 },
  };
}

/**
 * 로딩 화면 마스크: 노이즈 위 가운데 판에 `LOADING`과 진행 막대(`progress` 0~1)를 쓴다.
 * 판은 빈 픽셀로 비우고 한 픽셀 테두리를 두른다.
 */
export function loadingMask(width: number, height: number, progress: number, random: () => number, band = 0): Uint8Array {
  const mask = new Uint8Array(width * height);
  fillNoise(mask, width, height, random, band);
  const { word, bar, box } = loadingPanel(width, height);
  const set = (x: number, y: number, v: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) mask[y * width + x] = v;
  };
  for (let y = box.top; y < box.top + box.height; y++) {
    for (let x = box.left; x < box.left + box.width; x++) {
      const edge = y === box.top || y === box.top + box.height - 1 || x === box.left || x === box.left + box.width - 1;
      set(x, y, edge ? 1 : 0);
    }
  }
  let x = word.left;
  for (const ch of WORD) {
    FONT[ch].forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let dy = 0; dy < SCALE; dy++) for (let dx = 0; dx < SCALE; dx++) set(x + c * SCALE + dx, word.top + r * SCALE + dy, 1);
      }
    });
    x += (FONT[ch][0].length + GAP) * SCALE;
  }
  // 막대: 테두리 한 줄, 그 안 한 픽셀 띄우고 채움
  const fill = Math.round(Math.max(0, Math.min(1, progress)) * (bar.width - 4));
  for (let y = bar.top; y < bar.top + bar.height; y++) {
    for (let bx = bar.left; bx < bar.left + bar.width; bx++) {
      const edge = y === bar.top || y === bar.top + bar.height - 1 || bx === bar.left || bx === bar.left + bar.width - 1;
      const inside = y >= bar.top + 2 && y < bar.top + bar.height - 2 && bx >= bar.left + 2 && bx < bar.left + 2 + fill;
      set(bx, y, edge || inside ? 1 : 0);
    }
  }
  return mask;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * 신호가 잡히는 화면 (`t` 0 → 1): `picture`가 노이즈 속에서 나타난다.
 * - 처음에는 그림이 위아래로 빠르게 굴러가다 느려지며 멈추고(수직 동기), 굴러가는 이음매에는 검은 띠가 지난다.
 * - 줄마다 가로로 출렁이던 어긋남이 잦아든다.
 * - 노이즈가 섞이는 몫이 0으로 줄어든다.
 */
export function signalMask(picture: Uint8Array, width: number, height: number, t: number, random: () => number): Uint8Array {
  const k = Math.max(0, Math.min(1, t));
  const rest = 1 - k;
  const out = new Uint8Array(width * height);
  // 굴러간 거리: 끝에서 0이 되도록 줄어드는 곡선 (화면 두 바퀴 반에서 출발)
  const roll = Math.round((1 - easeOut(k)) * height * 2.5);
  const noiseShare = Math.min(1, rest ** 1.6 * 1.05);
  const wobble = rest ** 2 * 14;
  const seam = ((roll % height) + height) % height;
  for (let y = 0; y < height; y++) {
    const sy = (((y - roll) % height) + height) % height;
    const shift = Math.round(wobble * Math.sin(y * 0.21 + k * 37) + (random() - 0.5) * wobble * 0.6);
    // 이음매 근처 줄은 검은 띠 (그림이 멈출 무렵에는 사라진다)
    const blank = roll > 0 && Math.abs(y - seam) < 3;
    let previous = 0;
    for (let x = 0; x < width; x++) {
      const o = y * width + x;
      if (blank) {
        out[o] = 1;
        continue;
      }
      if (random() < noiseShare) {
        previous = noisePixel(y, 0, random, previous);
        out[o] = previous;
        continue;
      }
      const sx = (((x - shift) % width) + width) % width;
      out[o] = picture[sy * width + sx];
    }
  }
  return out;
}
