import type { PageValues, Param } from '../../../../tuning/schema';

/** 제목 카드 모듈의 튜닝 값 (GPU 없이 읽는다). 콘텐츠 `tuning.ts`에 셰이더 한 장으로 넣는다. */
export const TITLE_CARD_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  opacity: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: '불투명도', group: '모양' },
  width: { type: 'number', default: 0.86, min: 0.2, max: 1, step: 0.01, label: '너비', help: '제목 그림 너비 (화면 너비에 대한 몫). 높이는 그림 비율을 따른다', group: '자리' },
  top: { type: 'number', default: 0.04, min: -0.2, max: 0.8, step: 0.005, label: '위 여백', help: '화면 위 끝에서 제목 그림 위 끝까지 (화면 높이에 대한 몫)', group: '자리' },
  offsetX: { type: 'number', default: 0, min: -0.5, max: 0.5, step: 0.005, label: '가로 자리', help: '가운데에서 옮기는 몫 (화면 너비에 대한 몫, 오른쪽 +)', group: '자리' },
  sceneLight: {
    type: 'number',
    default: 0.15,
    min: 0,
    max: 1,
    step: 0.01,
    label: '장면 빛 받기',
    help: '0이면 그림 색 그대로, 1이면 글자 뒤 장면 밝기만큼 글자가 밝아지고 어두워진다 (장면 안에 찍힌 글처럼)',
    group: '모양',
  },
} as const satisfies Record<string, Param>;

export type TitleCardValues = PageValues<{ label: string; params: typeof TITLE_CARD_PARAMS }>;

/** 제목 그림이 화면에서 차지하는 사각형 (uv 0~1, 아래 왼쪽 원점): 왼쪽, 아래, 너비, 높이 */
export function titleCardRect(values: Pick<TitleCardValues, 'width' | 'top' | 'offsetX'>, screenAspect: number, imageAspect: number): [number, number, number, number] {
  const w = values.width;
  const h = (w * screenAspect) / imageAspect;
  return [0.5 + values.offsetX - w / 2, 1 - values.top - h, w, h];
}
