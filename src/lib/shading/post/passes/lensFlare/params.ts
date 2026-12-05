import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 렌즈 플레어 모듈의 튜닝 값 (GPU 없이 읽는다). 화면의 밝은 점(정반사 하이라이트)마다 별빛 줄기와 번짐을 붙이고,
 * 화면 가운데를 지나 반대쪽에 무지개빛 고스트·고리를 맺는다 (2026-12-05 홀로그램 들판에서 처음 만듦).
 * 입력은 메인 패스(8비트 sRGB 값)라서 1을 넘는 값이 없다. 밝은 점은 문턱(`threshold`)으로 고른다.
 */
export const LENS_FLARE_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  intensity: { type: 'number', default: 1, min: 0, max: 4, step: 0.01, label: '전체 세기' },
  tint: { type: 'color', default: [1, 0.96, 1], space: 'linear', label: '빛 색', help: '플레어 전체에 곱하는 색' },
  threshold: { type: 'number', default: 0.85, min: 0, max: 1, step: 0.01, label: '밝은 점 문턱', help: '선형 값의 가장 밝은 채널이 이 값을 넘는 픽셀만 빛을 낸다', group: '밝은 점' },
  softness: { type: 'number', default: 0.12, min: 0.001, max: 1, step: 0.005, label: '문턱 부드러움', help: '문턱에서 이만큼 위까지 서서히 켠다', group: '밝은 점' },
  resolution: { type: 'number', default: 0.5, min: 0.125, max: 1, step: 0.125, label: '플레어 해상도', help: '화면 크기에 곱하는 몫. 작을수록 가볍고 흐리다', group: '밝은 점' },
  rays: { type: 'int', default: 6, min: 2, max: 12, label: '별빛 갈래 수', group: '별빛' },
  rayAngle: { type: 'number', default: 18, min: 0, max: 180, step: 1, label: '별빛 기울기(도)', group: '별빛' },
  rayLength: { type: 'number', default: 0.1, min: 0, max: 0.5, step: 0.005, label: '별빛 길이', help: '화면 높이에 대한 몫', group: '별빛' },
  rayIntensity: { type: 'number', default: 2.6, min: 0, max: 6, step: 0.05, label: '별빛 세기', group: '별빛' },
  rayRainbow: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: '별빛 끝 무지개', help: '줄기 끝으로 갈수록 무지개빛이 섞이는 몫', group: '별빛' },
  glow: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.01, label: '번짐 세기', help: '밝은 점 둘레의 부드러운 빛', group: '번짐' },
  ghostCount: { type: 'int', default: 4, min: 0, max: 8, label: '고스트 수', group: '고스트' },
  ghostSpacing: { type: 'number', default: 0.42, min: 0, max: 1.5, step: 0.01, label: '고스트 간격', help: '밝은 점에서 화면 가운데까지를 1로 본 고스트 사이 거리', group: '고스트' },
  ghostIntensity: { type: 'number', default: 0.35, min: 0, max: 4, step: 0.01, label: '고스트 세기', group: '고스트' },
  haloWidth: { type: 'number', default: 0.42, min: 0, max: 1, step: 0.01, label: '고리 반지름', help: '화면 높이에 대한 몫', group: '고스트' },
  haloIntensity: { type: 'number', default: 0.2, min: 0, max: 4, step: 0.01, label: '고리 세기', group: '고스트' },
  chroma: { type: 'number', default: 0.04, min: 0, max: 0.2, step: 0.002, label: '고리 색 갈라짐', help: '빨강·파랑을 고리 안팎으로 벌리는 몫', group: '고스트' },
} as const satisfies Record<string, Param>;

export type LensFlareValues = PageValues<{ label: string; params: typeof LENS_FLARE_PARAMS }>;
