import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 부피 빛줄기 모듈의 튜닝 값 (GPU 없이 읽는다). 빛 상자, 빛 가림 그림, 빛 색은 콘텐츠가 만들 때 넣는다.
 * 화면 픽셀마다 시선을 따라 빛 상자 안을 걸으며(레이마칭) 빛 가림 그림을 읽어, 빛 안에 있는 길이만큼 빛을 더한다.
 */
export const LIGHT_SHAFTS_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  density: { type: 'number', default: 0.04, min: 0, max: 0.3, step: 0.001, label: '세기', help: '빛 길이 1(월드)당 더하는 밝기. 빛 색에 곱한다', group: '빛' },
  edgeFade: { type: 'number', default: 0.22, min: 0.01, max: 0.5, step: 0.01, label: '가장자리 옅어짐', help: '상자 가장자리에서 옅어지는 폭 (상자 크기에 대한 몫)', group: '빛' },
  floorBoost: { type: 'number', default: 1.3, min: 0, max: 4, step: 0.05, label: '바닥 쪽 밝기', help: '상자 바닥(높이 0)에서 곱하는 값. 맨 위에서 1', group: '빛' },
  steps: { type: 'int', default: 40, min: 4, max: 160, label: '걸음 수', help: '한 픽셀이 걷는 걸음 수', group: '품질', apply: 'reload' },
  resolution: { type: 'number', default: 0.5, min: 0.1, max: 1, step: 0.05, label: '해상도', help: '빛 그림의 그리기 버퍼에 대한 크기 몫', group: '품질' },
} as const satisfies Record<string, Param>;

export type LightShaftsValues = PageValues<{ label: string; params: typeof LIGHT_SHAFTS_PARAMS }>;
