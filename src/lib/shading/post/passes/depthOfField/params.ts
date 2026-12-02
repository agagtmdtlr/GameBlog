import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 피사계 심도 모듈의 튜닝 값 (GPU 없이 읽는다). 초점 구간(가장 가까운·먼 선명한 거리)은 콘텐츠가 매 프레임 `setFocus`로 넣는다.
 * 구간 밖은 구간 끝과의 디옵터(1/거리) 차이에 `aperture` × 화면 높이를 곱한 반지름으로 흐리고, 반지름은 화면 높이의 `maxRadius`까지다.
 */
export const DEPTH_OF_FIELD_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  aperture: { type: 'number', default: 2.2, min: 0, max: 10, step: 0.05, label: '조리개', help: '초점 구간 밖 디옵터 차이 1당 흐림 반지름 (화면 높이에 대한 몫)', group: '흐림' },
  maxRadius: { type: 'number', default: 0.03, min: 0, max: 0.1, step: 0.001, label: '가장 큰 흐림', help: '흐림 반지름의 최대 (화면 높이에 대한 몫)', group: '흐림' },
  samples: { type: 'int', default: 72, min: 8, max: 200, label: '표본 수', help: '흐림을 모으는 보겔 원판 표본 수', group: '품질', apply: 'reload' },
} as const satisfies Record<string, Param>;

export type DepthOfFieldValues = PageValues<{ label: string; params: typeof DEPTH_OF_FIELD_PARAMS }>;
