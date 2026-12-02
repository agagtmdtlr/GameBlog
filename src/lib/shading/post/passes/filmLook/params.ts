import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 필름 룩 모듈의 튜닝 값 (GPU 없이 읽는다). 옛날 캠코더·필름처럼 바랜 색, 비네트, 주사선, 밝기 떨림, 트래킹 띠, 그레인을 덧입힌다.
 * 값은 화면 출력값(sRGB) 기준이다 (체인 출구 뒤에 그린다).
 */
export const FILM_LOOK_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  grain: { type: 'number', default: 0.11, min: 0, max: 0.5, label: '그레인 세기', help: '화면 출력값에 더하고 빼는 최대치', group: '그레인' },
  grainPixels: { type: 'number', default: 1.6, min: 0.5, max: 8, step: 0.1, label: '그레인 알갱이(픽셀)', group: '그레인' },
  scanline: { type: 'number', default: 0.07, min: 0, max: 0.5, label: '주사선', help: '주사선이 어둡게 하는 몫', group: '주사선' },
  scanlineHeight: {
    type: 'number',
    default: 720,
    min: 120,
    max: 2160,
    step: 1,
    label: '주사선 기준 높이',
    help: '이 높이(폭은 16:9)의 화면에서 주사선 간격이 2.5픽셀이다. 화면이 크면 간격도 커진다',
    group: '주사선',
  },
  vignette: { type: 'number', default: 0.55, min: 0, max: 1, label: '비네트', help: '가장자리가 어두워지는 최대 몫', group: '색' },
  washColor: { type: 'color', default: [0.32, 0.29, 0.22], space: 'srgb', label: '바랜 색', help: '장면 위에 덮는 색. 검은 곳이 들뜨고 색이 바랜다', group: '색' },
  washAmount: { type: 'number', default: 0.1, min: 0, max: 1, label: '바랜 몫', group: '색' },
  flicker: { type: 'number', default: 0.035, min: 0, max: 0.3, label: '밝기 떨림', help: '초당 24번 바뀌는 어두워짐의 최대 몫', group: '떨림' },
  tracking: { type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.005, label: '트래킹 띠 세기', help: '위로 천천히 흘러가는 희미한 띠', group: '떨림' },
  trackingSpeed: { type: 'number', default: 0.06, min: 0, max: 1, step: 0.005, label: '트래킹 띠 빠르기', help: '화면 높이/초', group: '떨림' },
} as const satisfies Record<string, Param>;

export type FilmLookValues = PageValues<{ label: string; params: typeof FILM_LOOK_PARAMS }>;

/** 주사선 단위(픽셀): 기준 화면(높이 `referenceHeight`, 폭은 16:9)에 대한 배율. 세로 화면에서는 폭을 따른다. */
export function filmLookUnit(width: number, height: number, referenceHeight: number): number {
  return Math.max(1e-3, Math.min(width / ((referenceHeight * 16) / 9), height / referenceHeight));
}
