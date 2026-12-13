import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 레트로 열화 모듈의 튜닝 값 (GPU 없이 읽는다). 옛 비디오테이프·저화질 화면처럼 색이 어긋나고 번지며,
 * 밝기는 조금 흐려지고, 색 단계가 줄어 디더링 무늬가 보이고, 줄이 가끔 옆으로 흔들린다.
 * 픽셀 값은 기준 높이(`unitHeight`, 폭은 16:9) 화면에서의 크기다. 화면이 크면 함께 커진다 (`filmLookUnit`과 같은 단위).
 */
export const RETRO_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  aberration: { type: 'number', default: 0.8, min: 0, max: 4, step: 0.05, label: '색 어긋남 (픽셀)', help: '빨강은 오른쪽, 파랑은 왼쪽을 읽는 거리', group: '색' },
  bleed: { type: 'number', default: 1.5, min: 0, max: 6, step: 0.05, label: '색 번짐 (픽셀)', help: '색(밝기 말고)이 오른쪽으로 끌리는 거리. 테이프처럼 색 해상도가 낮아 보인다', group: '색' },
  softness: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: '흐림', help: '밝기를 양옆 1픽셀과 섞는 몫', group: '흐림' },
  levels: { type: 'number', default: 32, min: 4, max: 256, step: 1, label: '색 단계', help: '채널마다 남기는 단계 수. 256이면 줄이지 않는다', group: '디더링' },
  dither: { type: 'number', default: 1, min: 0, max: 2, step: 0.05, label: '디더링 세기', help: '단계를 줄일 때 4×4 바이어 무늬로 섞는 몫. 0이면 띠가 진다', group: '디더링' },
  ditherPixels: { type: 'number', default: 1, min: 1, max: 4, step: 1, label: '디더링 칸 (픽셀)', help: '바이어 무늬 한 칸의 화면 픽셀 수 (기준 높이와 상관없다)', group: '디더링' },
  jitter: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.05, label: '줄 흔들림 (픽셀)', help: '두 줄씩 옆으로 밀리는 최대 거리. 가끔 띠 하나가 더 크게 밀린다. 움직임 줄이기면 멈춘다', group: '흔들림' },
  unitHeight: {
    type: 'number',
    default: 720,
    min: 120,
    max: 2160,
    step: 1,
    label: '기준 높이',
    help: '픽셀 값이 이 높이(폭은 16:9)의 화면 기준이다. 화면이 크면 함께 커진다',
    group: '흐림',
  },
} as const satisfies Record<string, Param>;

export type RetroValues = PageValues<{ label: string; params: typeof RETRO_PARAMS }>;

/** 4×4 바이어 행렬의 값 (0~15)을 0~1 사이 문턱으로 (칸 가운데: (값 + 0.5) / 16). 셰이더 `bayer4`와 같다. */
export function bayer4(x: number, y: number): number {
  const ix = ((x % 4) + 4) % 4;
  const iy = ((y % 4) + 4) % 4;
  // 2×2 바이어를 두 번 겹친다: 큰 칸(2픽셀)의 값 + 작은 칸의 값 × 4
  const b2 = (a: number, b: number) => [0, 2, 3, 1][(a & 1) + (b & 1) * 2];
  const value = b2(ix, iy) * 4 + b2(ix >> 1, iy >> 1);
  return (value + 0.5) / 16;
}

/** 채널 값(0~1, 화면 출력값)을 `levels` 단계로 줄인다. `offset`은 디더링 몫(-0.5~0.5 × 세기). 셰이더와 같은 식이다. */
export function quantizeChannel(value: number, levels: number, offset: number): number {
  if (levels >= 256) return value;
  const steps = levels - 1;
  return Math.min(1, Math.max(0, Math.floor(value * steps + 0.5 + offset) / steps));
}
