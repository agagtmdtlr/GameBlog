import type { PageValues, Param } from '../../../../tuning/schema';
import { createPassRandom } from '../random';

/**
 * 젖은 렌즈 모듈의 튜닝 값 (GPU 없이 읽는다). 맺힌 방울은 Élie Michel의 셰이더(CC BY 3.0, 2017)를 옮겼다.
 * 격자 `layers`겹(겹마다 칸 수가 1~`layers`배)에서 노이즈 텍스처로 칸마다 켤지·크기·주기를 정하고, 사인 무늬의 봉우리가 방울이 된다.
 * 방울은 생겼다가 주기의 절반 동안 작아져 사라진다. 방울 밖의 장면은 젖은 렌즈처럼 흐리고(`blur`), 방울 안은 또렷하게 비친다.
 */
export const WET_LENS_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  blur: { type: 'number', default: 2.5, min: 0, max: 6, step: 0.05, label: '방울 밖 흐림(밉맵)', help: '밉맵 단계, 화면 높이 720 기준. 원본은 2.5', group: '빗방울' },
  density: { type: 'number', default: 0.015, min: 0.002, max: 0.06, step: 0.0005, label: '격자 밀도', help: '칸 수 = 화면 크기(높이 720 기준 픽셀) × 겹 번호 × 이 값. 원본은 0.015', group: '빗방울' },
  layers: { type: 'int', default: 4, min: 0, max: 8, label: '겹 수', help: '겹 번호가 작을수록 칸이 크다(방울이 크다)', group: '빗방울' },
  chance: { type: 'number', default: 0.08, min: 0, max: 0.4, label: '켜질 확률 기울기', help: '겹 번호 r의 칸이 켜질 확률 = (겹 수 + 1 - r) × 이 값', group: '빗방울' },
  refraction: { type: 'number', default: 0.3, min: 0, max: 1, label: '굴절', help: '방울 속을 읽는 자리를 법선 방향으로 미는 양 (화면 좌표). 원본은 0.3', group: '빗방울' },
} as const satisfies Record<string, Param>;

export type WetLensValues = PageValues<{ label: string; params: typeof WET_LENS_PARAMS }>;

/** 방울 무늬를 흔드는 노이즈 텍스처의 한 변 (픽셀)과 시드 */
export const WET_LENS_NOISE = { size: 256, seed: 2017 } as const;

/**
 * 빗방울 셰이더가 읽는 노이즈 텍스처의 값 (RGBA 바이트, 칸마다 네 값이 따로 고르다). Shadertoy의 RGBA 노이즈 텍스처를 대신한다.
 * 고정 시드라 늘 같다.
 */
export function wetLensNoiseData(size: number = WET_LENS_NOISE.size, seed: number = WET_LENS_NOISE.seed): Uint8Array {
  const random = createPassRandom(seed);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(random() * 256);
  return data;
}
