import type { PageValues, Param } from '../../../../tuning/schema';

/** 렌즈 왜곡 모듈의 튜닝 값 (GPU 없이 읽는다). 콘텐츠 `tuning.ts`에 셰이더 한 장으로 넣는다. */
export const LENS_DISTORTION_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  edge: { type: 'number', default: 0.1, min: 0, max: 0.5, label: '가장자리 눌림', help: '반지름⁴ 항의 세기. 모서리는 모서리를 읽는다', group: '왜곡' },
  chroma: { type: 'number', default: 0.006, min: 0, max: 0.05, step: 0.0005, label: '색 번짐', help: '가장자리에서 빨강은 바깥, 파랑은 안쪽을 읽는 몫', group: '왜곡' },
} as const satisfies Record<string, Param>;

export type LensDistortionValues = PageValues<{ label: string; params: typeof LENS_DISTORTION_PARAMS }>;

/**
 * 렌즈 왜곡: 화면의 한 점이 장면의 어디를 읽는지. 화면 가운데에서의 거리 제곱 `r2`(화면 모서리가 1)에 대해
 * 가운데 기준 좌표에 곱하는 배율이다. 모서리는 모서리를 읽어(배율 1) 화면 밖을 읽지 않고, 안쪽일수록 조금 확대되며,
 * 반지름⁴ 항이라 가운데는 거의 고르게 확대되고 가장자리만 눌린다. 셰이더(`node/passes/lensDistortion.ts`)도 같은 식이다.
 */
export function lensSourceScale(r2: number, edge: number): number {
  return (1 + edge * r2 * r2) / (1 + edge);
}
