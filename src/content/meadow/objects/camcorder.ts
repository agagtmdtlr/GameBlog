import { createRandom } from '../../../engine/random';

/**
 * 옛날 캠코더로 찍는 것 같은 화면 (2026-11-29 사용자 요청). 장면 위에 필름 그레인·주사선·비네트·바랜 색을 덧입히고,
 * 뷰파인더 HUD(모서리 테, 가운데 조준, 노출 눈금, 녹화 시간, 깜빡이는 REC, 배터리, 4K·HD·RAW)를 그린다.
 * 이 파일은 값과 계산만 둔다. GPU와 DOM에 의존하지 않는다. 그리기는 `graphics/camcorderLayer.ts`가 맡는다.
 */
export const CAMCORDER = {
  /** HUD의 기준 화면 크기. 화면이 이보다 크거나 작으면 HUD 단위를 그만큼 키우고 줄인다. */
  designSize: [1280, 720] as const,
  /** 화면 가장자리에서 모서리 테까지 (HUD 단위) */
  margin: 40,
  /** REC 점이 깜빡이는 주기 (초). 앞 절반에 켜진다. */
  blinkSeconds: 1,
  /** 필름 그레인 세기 (화면 출력값에 더하고 빼는 최대치) */
  grain: 0.11,
  /** 그레인 알갱이 크기 (화면 픽셀) */
  grainPixels: 1.6,
  /** 주사선이 어둡게 하는 몫 */
  scanline: 0.07,
  /** 가장자리가 어두워지는 최대 몫 */
  vignette: 0.55,
  /** 바랜 색: 장면 위에 덮는 따뜻한 색과 그 몫. 검은 곳이 들뜨고 색이 바랜다. */
  wash: { color: [0.32, 0.29, 0.22] as const, amount: 0.1 },
  /** 화면 밝기가 떨리는 몫 */
  flicker: 0.035,
  /** 번개가 치면 노출 눈금 표시가 이만큼(HUD 단위) 위로 튄다 */
  exposureKick: 55,
  /**
   * 렌즈 왜곡 (2026-11-29 사용자 요청). 가장자리로 갈수록 화면이 눌리는 배럴 왜곡이고, 가운데는 거의 곧다.
   * `edge`는 반지름⁴ 항의 세기, `chroma`는 가장자리 색 번짐(빨강은 바깥, 파랑은 안쪽에서 읽는다)의 세기다. `lensSourceScale` 참고.
   */
  lens: { edge: 0.1, chroma: 0.006 },
  /**
   * 렌즈 유리에 맺힌 빗방울 (2026-11-29 사용자 요청). 맺힌 방울은 사용자가 준 Élie Michel의 셰이더(CC BY 3.0, 2017)를 옮겼다.
   * 맺힌 방울: 격자 `layers`겹(겹마다 칸 수가 1~`layers`배)에서 노이즈 텍스처로 칸마다 켤지·크기·주기를 정하고, 사인 무늬의 봉우리가 방울이 된다.
   * 방울은 생겼다가 주기의 절반 동안 작아져 사라진다. 방울 밖의 장면은 젖은 렌즈처럼 흐리고(`blur`), 방울 안은 또렷하게 비친다.
   * 흐르는 방울(이 프로젝트에서 더함): `column` 폭(화면 높이 1 기준)의 세로 줄마다 `active` 확률로 하나씩, `period` 초마다 위에서 아래로
   * 멈칫거리며 흘러내리고, 지나간 자리를 닦아 그 자리는 또렷하고 맺힌 방울이 없다.
   */
  drops: {
    /** 방울 밖 장면의 흐림 (밉맵 단계, 화면 높이 720 기준). 원본은 2.5다. */
    blur: 2.5,
    /** 격자 칸 수 = 화면 크기(높이 720 기준 픽셀) × 겹 번호 × 이 값. 원본 값이다. */
    density: 0.015,
    /** 맺힌 방울 격자의 겹 수. 겹 번호가 작을수록 칸이 크다(방울이 크다). */
    layers: 4,
    /** 겹 번호 r의 칸이 켜질 확률 = (layers + 1 - r) × 이 값. 큰 방울일수록 자주 켜진다. */
    chance: 0.08,
    /** 방울 속을 읽는 자리를 법선 방향으로 미는 양 (화면 좌표). 원본 값이다. */
    refraction: 0.3,
    /** 방울 무늬를 흔드는 노이즈 텍스처의 한 변 (픽셀)과 시드 */
    noise: { size: 256, seed: 2017 },
    column: 0.12,
    active: 0.6,
    period: [7, 15] as const,
    /** 흐르는 방울이 한 번 내려가는 동안 멈칫거리는 횟수 범위 */
    stops: [3, 7] as const,
    slideRadius: [0.16, 0.26] as const,
    /** 흐르는 방울 위로 남는 자국의 길이 */
    trail: 0.35,
    /** 흐르는 방울이 비추는 넓이 (반지름의 배수). 방울 안에 그 넓이의 장면이 뒤집혀 작게 비친다. */
    slideRefraction: 3,
  },
};

/** 녹화 시간 `HH:MM:SS`. 99시간이 넘으면 다시 0부터 센다. */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds)) % (100 * 3600);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** REC 점이 켜져 있는가 */
export function recDotOn(time: number): boolean {
  const t = time / CAMCORDER.blinkSeconds;
  return t - Math.floor(t) < 0.5;
}

/** 화면 픽셀 크기에서 HUD 단위 하나의 픽셀 수. 세로 화면에서도 HUD가 화면 밖으로 나가지 않도록 작은 쪽에 맞춘다. */
export function hudUnit(width: number, height: number): number {
  const [w, h] = CAMCORDER.designSize;
  return Math.max(1e-3, Math.min(width / w, height / h));
}

/** 글자 칸: HUD 단위로 둔 화면 자리 (왼쪽 아래 원점, `[x, y, 폭, 높이]`) */
export type HudRect = readonly [number, number, number, number];

export type HudText = 'timecode' | 'rec' | '4k' | 'hd' | 'raw';

/**
 * 글자 칸의 화면 자리. `w`, `h`는 HUD 단위로 잰 화면 크기다.
 * 녹화 시간은 왼쪽 위, REC는 오른쪽 위, 4K·HD·RAW는 오른쪽 아래에 쌓는다.
 */
export function hudTextRects(w: number, h: number): Record<HudText, HudRect> {
  const m = CAMCORDER.margin;
  const inset = 22;
  const top = h - m - inset;
  const right = w - m - inset;
  const bottom = m + inset;
  return {
    timecode: [m + inset, top - 30, 150, 30],
    rec: [right - 75, top - 30, 75, 30],
    raw: [right - 60, bottom, 60, 26],
    hd: [right - 48, bottom + 26 + 10, 48, 24],
    '4k': [right - 48, bottom + 26 + 10 + 24 + 8, 48, 24],
  };
}

/**
 * 렌즈 왜곡: 화면의 한 점이 장면의 어디를 읽는지. 화면 가운데에서의 거리 제곱 `r2`(화면 모서리가 1)에 대해
 * 가운데 기준 좌표에 곱하는 배율이다. 모서리는 모서리를 읽어(배율 1) 화면 밖을 읽지 않고, 안쪽일수록 조금 확대되며,
 * 반지름⁴ 항이라 가운데는 거의 고르게 확대되고 가장자리만 눌린다. 셰이더(`shaders/lens.frag`)도 같은 식이다.
 */
export function lensSourceScale(r2: number): number {
  const k = CAMCORDER.lens.edge;
  return (1 + k * r2 * r2) / (1 + k);
}

/**
 * 흐르는 빗방울이 한 번 내려가는 동안의 진행(0~1). `u`는 그 주기 안의 시각(0~1), `stops`는 멈칫거리는 횟수다.
 * 마디마다 smoothstep으로 움직여, 마디 끝에서 잠깐 멈췄다가 다시 미끄러진다. 늘 줄지 않는다. 셰이더(`shaders/lens.frag`)도 같은 식이다.
 */
export function slideProgress(u: number, stops: number): number {
  const x = Math.min(Math.max(u, 0), 1) * stops;
  const step = Math.min(Math.floor(x), stops - 1);
  const f = x - step;
  return (step + f * f * (3 - 2 * f)) / stops;
}

/**
 * 렌즈 빗방울 셰이더가 읽는 노이즈 텍스처의 값 (RGBA 바이트, 칸마다 네 값이 따로 고르다). Shadertoy의 RGBA 노이즈 텍스처를 대신한다.
 * 고정 시드라 늘 같다.
 */
export function lensNoiseData(size = CAMCORDER.drops.noise.size, seed = CAMCORDER.drops.noise.seed): Uint8Array {
  const random = createRandom(seed);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(random() * 256);
  return data;
}
