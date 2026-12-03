// three.js 없이 읽을 수 있게 따로 둔다 (튜닝 스키마·편집기가 재질 프리셋으로 쓴다).

/** 공용 조각 shading/surface의 재질 번호 (`surfacePattern`의 kind) */
export const SURFACE_KINDS = {
  plain: 0,
  wood: 1,
  planks: 2,
  paper: 3,
  metal: 4,
  plaster: 5,
  fabric: 6,
  stone: 7,
  foliage: 8,
  grass: 9,
  glass: 10,
  clay: 11,
  bark: 12,
  plastic: 13,
  glossyPlastic: 14,
} as const;

export type SurfaceKind = keyof typeof SURFACE_KINDS;
