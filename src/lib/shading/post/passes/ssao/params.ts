import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 화면 공간 둘레 빛 가림(SSAO) 모듈의 튜닝 값 (GPU 없이 읽는다, 2026-12-05 메인 페이지에서 처음 만듦).
 * 깊이로 되살린 표면 둘레 반구에 표본을 뿌려, 다른 표면 뒤에 묻힌 몫만큼 틈·구석·닿는 곳을 어둡게 한다.
 * 거리는 월드 단위다 (메인 페이지는 게임기 너비 1 = 9cm).
 */
export const SSAO_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  intensity: { type: 'number', default: 0.9, min: 0, max: 1, step: 0.01, label: '세기', help: '가린 몫을 화면에 곱하는 세기. 0이면 효과 없음' },
  power: { type: 'number', default: 2, min: 0.5, max: 4, step: 0.05, label: '대비', help: '보이는 몫에 거듭제곱. 클수록 구석이 짙다' },
  radius: { type: 'number', default: 0.15, min: 0.005, max: 1, step: 0.005, label: '반지름', help: '표본을 뿌리는 반구 반지름 (월드 단위)', group: '표본' },
  bias: { type: 'number', default: 0.004, min: 0, max: 0.05, step: 0.0005, label: '바이어스', help: '평평한 면이 스스로 가리지 않게 표본을 이만큼 앞으로 본다 (월드 단위)', group: '표본' },
  samples: { type: 'int', default: 16, min: 4, max: 64, label: '표본 수', help: '픽셀마다 뿌리는 표본. 4 × 4 흐림으로 무늬를 지운다', group: '품질', apply: 'reload' },
  resolution: {
    type: 'number',
    default: 0.5,
    min: 0.25,
    max: 1,
    step: 0.25,
    label: '해상도',
    help: '가림 값을 모으는 그림의 그리기 버퍼에 대한 크기 몫. 합칠 때 깊이를 따르는 흐림으로 화면 크기로 키운다',
    group: '품질',
  },
  blurDepth: { type: 'number', default: 40, min: 1, max: 200, step: 1, label: '흐림 경계', help: '흐릴 때 깊이 차이(거리에 대한 몫)에 곱해 경계 너머 표본을 덜 섞는다', group: '품질' },
} as const satisfies Record<string, Param>;

export type SsaoValues = PageValues<{ label: string; params: typeof SSAO_PARAMS }>;
