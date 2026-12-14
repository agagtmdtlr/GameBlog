import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { paintCanvas, smooth, textureOf, tileNoise } from './studentDesk';

/**
 * 커튼 면 결 (2026-12-13 사용자 요청: 노멀 맵으로 소재 질감이 더 잘 느껴지게). 그림 한 장(uv 0 ~ 1, 커튼에서 약 20cm)에
 * 날실·씨실이 한 올씩 번갈아 오르내리는 평직을 높이로 그리고, 바탕 그림과 노멀 맵을 이 높이 하나로 만든다 (둘의 올이 맞물린다).
 *
 * 높이 = 평직 올(실마다 굵기가 다르고 군데군데 굵은 마디가 있다) + 세로로 늘어진 잔주름 + 잔 구김. 되풀이해도 이음매가 없다.
 */
export const WEAVE = {
  /** 노멀 맵·바탕 그림 한 변 (텍셀. 메인 화면에서 그림 한 장이 약 200픽셀이라 이보다 고와도 밉맵에서 줄어든다) */
  normalSize: 256,
  colorSize: 256,
  /** 그림 한 장에 든 올 수 (가로·세로 같다. 약 3mm 굵기의 성긴 면). 노멀 맵 한 변이 나누어떨어지는 짝수다 */
  threads: 64,
  /** 실이 둥글게 솟은 높이 (미터), 실 폭 (올 간격에 대한 몫), 실마다 굵기가 흔들리는 몫, 굵은 마디가 더 솟는 몫 */
  yarn: 0.0004,
  yarnWidth: 0.86,
  yarnJitter: 0.3,
  slub: 0.7,
  /** 세로로 늘어진 잔주름 높이 (미터, 약 1.5cm 간격), 잔 구김 높이 (미터). 멀리서 올이 뭉개져도 이 결은 남는다 */
  crease: 0.0015,
  crinkle: 0.0004,
} as const;

const warpThick = tileNoise(401, WEAVE.threads, 1);
const weftThick = tileNoise(402, 1, WEAVE.threads);
const warpSlub = tileNoise(403, WEAVE.threads, 10);
const weftSlub = tileNoise(404, 10, WEAVE.threads);
const creases = tileNoise(409, 13, 2);
const crinkles = tileNoise(411, 28, 9);
const mottle = tileNoise(313, 4, 4);
const tint = tileNoise(415, WEAVE.threads, WEAVE.threads);

/** 실 단면: 가운데가 둥글게 솟고 폭 밖은 0 */
function yarnProfile(across: number, width: number): number {
  const d = (across - 0.5) / (0.5 * Math.min(width, 1));
  return Math.sqrt(Math.max(0, 1 - d * d));
}

/** 면 결 높이 마당 (한 변 `size`, 행 0이 v = 0, 자리 (i / size, j / size)) */
export interface WeaveField {
  readonly size: number;
  /** 높이 (미터) */
  readonly height: Float32Array;
  /** 위에 올라온 실의 높이 몫 (0 올 사이 틈 ~ 1 실 꼭대기) */
  readonly crown: Float32Array;
  /** 위에 올라온 실의 굵은 마디 몫 (0 ~ 1) */
  readonly slub: Float32Array;
}

/**
 * 면 결 높이 마당. u는 천 폭(날실이 세로로 지난다), v는 위. 날실은 씨실 한 올마다 위·아래를 번갈아 지나고 씨실은 그 반대다.
 * 실마다 굵기가 흔들리고 군데군데 굵은 마디가 솟는다. 처음 그릴 때 한 번 부르므로 노이즈는 줄·열마다 미리 구해 둔다.
 */
export function weaveField(size: number = WEAVE.normalSize): WeaveField {
  const n = WEAVE.threads;
  const per = size / n;
  const warpT = new Float32Array(n);
  const weftT = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    warpT[c] = 1 + WEAVE.yarnJitter * (warpThick(c, 0) - 0.5);
    weftT[c] = 1 + WEAVE.yarnJitter * (weftThick(0, c) - 0.5);
  }
  // 마디: 날실 c의 세로 자리 j, 씨실 r의 가로 자리 i
  const warpS = new Float32Array(n * size);
  const weftS = new Float32Array(n * size);
  for (let c = 0; c < n; c++) {
    for (let k = 0; k < size; k++) {
      warpS[c * size + k] = smooth(0.72, 0.9, warpSlub(c, (k / size) * 10));
      weftS[c * size + k] = smooth(0.72, 0.9, weftSlub((k / size) * 10, c));
    }
  }
  // 늘어진 잔주름·잔 구김은 완만해 성긴 격자에서 구해 쌍선형으로 늘린다
  const coarse = Math.min(size, 128);
  const drapeGrid = new Float32Array(coarse * coarse);
  for (let j = 0; j < coarse; j++) {
    for (let i = 0; i < coarse; i++) {
      const u = i / coarse;
      const v = j / coarse;
      drapeGrid[j * coarse + i] = WEAVE.crease * (creases(u * 13, v * 2) - 0.5) + WEAVE.crinkle * (crinkles(u * 28, v * 9) - 0.5);
    }
  }
  const drape = (u: number, v: number) => {
    const x = u * coarse;
    const y = v * coarse;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const g = (a: number, b: number) => drapeGrid[(b % coarse) * coarse + (a % coarse)];
    const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx;
    const bottom = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  // 오르내림: cos(π(y − 0.5 + c)) = cos(π(y − 0.5)) × (−1)^c
  const wave = new Float32Array(size);
  for (let k = 0; k < size; k++) wave[k] = Math.cos(Math.PI * (k / per - 0.5));
  const height = new Float32Array(size * size);
  const crown = new Float32Array(size * size);
  const slub = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const y = j / per;
    const r = Math.floor(y);
    for (let i = 0; i < size; i++) {
      const x = i / per;
      const c = Math.floor(x);
      const sw = warpS[c * size + j];
      const sf = weftS[r * size + i];
      const tw = warpT[c] + WEAVE.slub * sw;
      const tf = weftT[r] + WEAVE.slub * sf;
      const warp = yarnProfile(x - c, WEAVE.yarnWidth * tw) * (0.55 + 0.45 * wave[j] * ((c % 2) ? -1 : 1)) * tw;
      const weft = yarnProfile(y - r, WEAVE.yarnWidth * tf) * (0.55 - 0.45 * wave[i] * ((r % 2) ? -1 : 1)) * tf;
      const top = Math.max(warp, weft);
      const k = j * size + i;
      height[k] = WEAVE.yarn * top + drape(i / size, j / size);
      crown[k] = Math.min(1, top / (1 + WEAVE.slub));
      slub[k] = warp >= weft ? sw : sf;
    }
  }
  return { size, height, crown, slub };
}

/**
 * 면 결 바탕 그림 (회색 sRGB, 되풀이): 올 사이 틈은 어둡고 실 꼭대기는 밝으며, 굵은 마디는 조금 더 밝고, 큰 얼룩과 실마다의 색 차가 있다.
 * 높이 마당(`field`, 이 그림과 같거나 정수 배 크기)을 칸마다 평균해 읽는다. 평균 선형 밝기를 함께 돌려준다 (바탕색을 그만큼 나눠 평균 색을 지킨다).
 */
export function weaveTexture(field: WeaveField = weaveField()): { map: ReturnType<typeof textureOf>; average: number } {
  const size = WEAVE.colorSize;
  const scale = field.size / size;
  let sum = 0;
  const canvas = paintCanvas(size, (u, v) => {
    const i0 = Math.round(u * size) * scale;
    const j0 = Math.round(v * size) * scale;
    let crown = 0;
    let slub = 0;
    for (let b = 0; b < scale; b++) {
      for (let a = 0; a < scale; a++) {
        const k = (j0 + b) * field.size + i0 + a;
        crown += field.crown[k];
        slub += field.slub[k];
      }
    }
    crown /= scale * scale;
    slub /= scale * scale;
    const cu = u + 0.5 / size;
    const cv = v + 0.5 / size;
    const k =
      0.93 + 0.07 * crown + 0.035 * slub + 0.025 * (tint(cu * WEAVE.threads, cv * WEAVE.threads) - 0.5) + 0.03 * (mottle(u * 4, v * 4) - 0.5);
    const g = Math.min(255, Math.max(0, Math.round(255 * k)));
    const l = g / 255;
    sum += l <= 0.04045 ? l / 12.92 : Math.pow((l + 0.055) / 1.055, 2.4);
    return [g, g, g];
  });
  return { map: textureOf(canvas), average: sum / (size * size) || 1 };
}

/**
 * 면 결 노멀 맵 바이트 (RGBA, 행 0이 v = 0). 높이를 가운데 차분으로 기울기로 바꾼다. `tileMeters`는 그림 한 장이 덮는 길이다.
 * 초록은 공용 PBR이 glTF 규약대로 뒤집어 읽으므로 +v 쪽 기울기를 그대로 넣는다 (`pbrNodeMaterial.ts` 노멀 맵).
 */
export function drawWeaveNormals(tileMeters: number, field: WeaveField = weaveField()): Uint8Array {
  const { size, height: heights } = field;
  const texel = tileMeters / size;
  const bytes = new Uint8Array(size * size * 4);
  const at = (i: number, j: number) => heights[((j + size) % size) * size + ((i + size) % size)];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const du = (at(i + 1, j) - at(i - 1, j)) / (2 * texel);
      const dv = (at(i, j + 1) - at(i, j - 1)) / (2 * texel);
      const len = Math.sqrt(du * du + dv * dv + 1);
      const k = (j * size + i) * 4;
      bytes[k] = Math.round((0.5 - (0.5 * du) / len) * 255);
      bytes[k + 1] = Math.round((0.5 + (0.5 * dv) / len) * 255);
      bytes[k + 2] = Math.round((0.5 + 0.5 / len) * 255);
      bytes[k + 3] = 255;
    }
  }
  return bytes;
}

/** 면 결 노멀 맵 텍스처 (선형, 반복, 밉맵) */
export function weaveNormalMap(tileMeters: number, field: WeaveField = weaveField()): DataTexture {
  const size = field.size;
  const texture = new DataTexture(drawWeaveNormals(tileMeters, field), size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.colorSpace = NoColorSpace;
  texture.name = 'curtainWeave';
  texture.needsUpdate = true;
  return texture;
}
