import { tileNoise, type Rgb } from './deskPaint';

/**
 * 의자에 걸친 가디건의 니트 그림 (2026-12-17 사용자 요청: 아가일 무늬로 질감이 잘 드러나게, 넥은 다른 색). three.js·DOM 없음.
 * 코마다 V자로 벌어진 두 가닥을 높이로 짓고, 색 그림과 노멀 맵을 이 높이 하나로 만든다 (둘의 코가 맞물린다).
 * 되풀이해도 이음매가 없다. 이 파일을 고치면 저장본이 옛 것이 된다 (`tools/dev/resourceHash.mjs`).
 */
export const KNIT = {
  /** 그림 한 장이 덮는 가로·세로 (미터). 굽는 스크립트(`tools/blender/chairCardigan.py`)의 `TILE`과 같다 */
  tile: [0.144, 0.192],
  /** 그림 한 장에 든 코(가로)와 단(세로) 수 */
  stitches: 36,
  rows: 60,
  /** 아가일: 그림 한 장에 가로·세로 둘씩 든 마름모의 바탕색과 다른 색, 마름모 가운데를 지나는 가는 선 (sRGB) */
  argyle: { ground: [196, 144, 54], diamond: [224, 196, 148], line: [128, 36, 46], across: 2, down: 2 },
  /** 실 높이와 고무단 안뜨기 골의 깊이 (미터) */
  yarn: 0.0008,
  purl: 0.0012,
  /** 그림 한 변 (텍셀). 아가일 색 그림만 코의 가장자리가 또렷하게 두 배다 */
  size: 512,
  argyleSize: 1024,
} as const;

/** 짜임: 아가일 메리야스, 겉·안뜨기가 두 코씩 번갈아 서는 고무단 (고무단의 색 그림은 회색이고 색은 재질이 준다) */
export type KnitKind = 'argyle' | 'rib';
export type KnitOutput = 'color' | 'normal';

const wrap = (x: number, n: number) => ((x % n) + n) % n;

/** 코 (`i`, `j`)의 색. 무늬가 코 단위로 바뀌어 실제 배색뜨기처럼 계단진다 */
export function argyleStitch(i: number, j: number): Rgb {
  const { ground, diamond, line, across, down } = KNIT.argyle;
  // 마름모 반 폭·반 높이를 1로 센 자리 (마름모 가운데가 코 하나의 가운데라 가는 선이 한 코에서 만난다)
  const halfW = KNIT.stitches / across / 2;
  const halfH = KNIT.rows / down / 2;
  const x = wrap(i, KNIT.stitches) / halfW;
  const y = wrap(j, KNIT.rows) / halfH;
  const toEven = (s: number) => Math.abs(s - 2 * Math.round(s / 2));
  if (Math.min(toEven(x + y), toEven(x - y)) <= 0.5 / halfW + 1e-6) return line;
  const dx = toEven(x);
  const dy = toEven(y);
  return dx + dy < 1 ? diamond : ground;
}

/** (u, v)의 니트 높이 (미터)와 그 자리의 코. v는 위쪽 */
export function knitAt(kind: KnitKind, u: number, v: number): { height: number; crown: number; i: number; j: number } {
  const x = u * KNIT.stitches;
  const i = Math.floor(x);
  // 코 가운데에서 벌어진 거리 (0 가운데, 1 옆 코와 닿는 곳)
  const out = Math.abs(x - i - 0.5) * 2;
  // 두 가닥이 가운데 아래에서 바깥 위로 벌어진다
  const y = v * KNIT.rows - 0.75 * out;
  const j = Math.floor(y);
  const t = y - j;
  const strand = Math.sqrt(Math.max(0, 1 - (out * 2 - 1) ** 2));
  const loop = Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2));
  const crown = strand * (0.35 + 0.65 * loop);
  const purl = kind === 'rib' && wrap(Math.floor(i / 2), 2) === 1;
  // 골은 둥글게 꺼진다
  return { height: KNIT.yarn * crown * (purl ? 0.5 : 1) - (purl ? KNIT.purl * Math.sin((Math.PI * wrap(x, 2)) / 2) : 0), crown: purl ? crown * 0.5 : crown, i, j };
}

/** 색 그림 (불투명 RGBA, 행 0이 위): 가닥 사이 틈은 어둡고 코마다 밝기가 조금 다르며 보풀 결이 섞인다 */
function knitColor(kind: KnitKind, size: number): Uint8ClampedArray<ArrayBuffer> {
  const tone = tileNoise(503, KNIT.stitches, KNIT.rows);
  const fuzz = tileNoise(509, 170, 170);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = 1 - (y + 0.5) / size;
      const { crown, i, j } = knitAt(kind, u, v);
      const color = kind === 'argyle' ? argyleStitch(i, j) : ([236, 236, 236] as const);
      const k = (0.74 + 0.34 * crown) * (0.95 + 0.1 * tone(i, j)) * (0.95 + 0.1 * fuzz(u * 170, v * 170));
      const at = (y * size + x) * 4;
      data[at] = color[0] * k;
      data[at + 1] = color[1] * k;
      data[at + 2] = color[2] * k;
      data[at + 3] = 255;
    }
  }
  return data;
}

/** 노멀 맵 (RGBA, 행 0이 v = 0). 초록은 +v 쪽 기울기 그대로다 (`curtainWeave.ts`의 `drawWeaveNormals`와 같은 규약) */
function knitNormal(kind: KnitKind, size: number): Uint8Array<ArrayBuffer> {
  const height = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) height[j * size + i] = knitAt(kind, (i + 0.5) / size, (j + 0.5) / size).height;
  const at = (i: number, j: number) => height[wrap(j, size) * size + wrap(i, size)];
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const du = ((at(i + 1, j) - at(i - 1, j)) * size) / (2 * KNIT.tile[0]);
      const dv = ((at(i, j + 1) - at(i, j - 1)) * size) / (2 * KNIT.tile[1]);
      const len = Math.sqrt(du * du + dv * dv + 1);
      const k = (j * size + i) * 4;
      data[k] = Math.round((0.5 - (0.5 * du) / len) * 255);
      data[k + 1] = Math.round((0.5 + (0.5 * dv) / len) * 255);
      data[k + 2] = Math.round((0.5 + 0.5 / len) * 255);
      data[k + 3] = 255;
    }
  }
  return data;
}

export const knitPixels = (kind: KnitKind, output: KnitOutput, size: number = KNIT.size): Uint8Array | Uint8ClampedArray =>
  output === 'color' ? knitColor(kind, size) : knitNormal(kind, size);
