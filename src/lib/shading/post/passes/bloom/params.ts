import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 블룸 모듈의 튜닝 값 (GPU 없이 읽는다). 밝은 곳의 빛이 둘레로 부드럽게 번져 나온다 (2026-12-05 홀로그램 들판에서 처음 만듦).
 * 입력은 메인 패스(8비트 sRGB 값)라서 1을 넘는 값이 없다. 번질 빛은 문턱(`threshold`)과 무릎(`knee`)으로 고른다.
 */
export const BLOOM_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  intensity: { type: 'number', default: 1.6, min: 0, max: 4, step: 0.01, label: '세기' },
  tint: { type: 'color', default: [1, 1, 1], space: 'linear', label: '빛 색', help: '번진 빛에 곱하는 색' },
  threshold: { type: 'number', default: 0.55, min: 0, max: 1, step: 0.01, label: '문턱', help: '선형 값의 가장 밝은 채널이 이 값을 넘는 만큼 번진다', group: '밝은 곳' },
  knee: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: '무릎', help: '문턱 아래 이만큼부터 서서히 번지기 시작한다', group: '밝은 곳' },
  levels: { type: 'int', default: 6, min: 1, max: 8, label: '단 수', help: '반씩 줄여 가며 흐리는 단. 많을수록 넓게 번진다', group: '퍼짐' },
  radius: { type: 'number', default: 1, min: 0.25, max: 3, step: 0.05, label: '퍼짐', help: '단을 다시 키울 때 펼치는 폭(픽셀)', group: '퍼짐' },
} as const satisfies Record<string, Param>;

export type BloomValues = PageValues<{ label: string; params: typeof BLOOM_PARAMS }>;
