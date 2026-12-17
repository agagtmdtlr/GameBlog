import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * HDR 카메라 모듈의 튜닝 값 (GPU 없이 읽는다). 장면을 톤 매핑하지 않은 밝기(HDR, 선형)로 받아 카메라처럼 노출을 맞추고
 * 필름 곡선으로 화면 값에 누른다 (2026-12-17 사용자 요청: Sponza에 HDR 밝기 톤 조정으로 사실적인 카메라 효과).
 * 자동 노출은 눈 적응처럼 천천히 따라간다: 어두운 회랑에서 밝은 마당을 보면 잠시 하얗게 날아갔다가 가라앉는다.
 * 입력이 톤 매핑 전 밝기여야 하므로 재질이 톤 매핑하지 않게 해야 한다 (`PBR_TONE`을 `none`으로, docs/lib/screenPass.md).
 */
export const HDR_CAMERA_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  auto: { type: 'bool', default: true, label: '자동 노출', help: '화면 밝기를 재어 노출을 맞춘다 (눈 적응). 끄면 노출 보정 값만 쓴다', group: '노출' },
  compensation: {
    type: 'number',
    default: 0,
    min: -4,
    max: 4,
    step: 0.05,
    label: '노출 보정(EV)',
    help: '1 올리면 두 배 밝다. 자동 노출을 끄면 이것이 노출이다 (0이면 배율 1)',
    group: '노출',
  },
  key: { type: 'number', default: 0.18, min: 0.05, max: 0.5, step: 0.01, label: '중간 회색', help: '자동 노출이 화면 평균 밝기를 이 값에 맞춘다 (사진의 18% 회색)', group: '노출' },
  minEv: { type: 'number', default: -5, min: -12, max: 4, step: 0.25, label: '측광 최저(EV)', help: '평균 밝기를 log2로 잰 값의 아래 끝. 이보다 어두우면 더 밝히지 않는다', group: '노출' },
  maxEv: { type: 'number', default: 3, min: -4, max: 12, step: 0.25, label: '측광 최고(EV)', help: '이보다 밝아도 더 어둡게 하지 않는다', group: '노출' },
  centerWeight: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: '가운데 측광', help: '0이면 화면 전체를 고르게, 1이면 가운데를 훨씬 무겁게 잰다', group: '측광' },
  brightenSpeed: {
    type: 'number',
    default: 1.2,
    min: 0.05,
    max: 10,
    step: 0.05,
    label: '어두운 곳 적응 빠르기',
    help: '어두운 곳으로 가면 노출을 올리는 빠르기 (1/초). 눈은 어둠에 천천히 익는다',
    group: '적응',
  },
  darkenSpeed: { type: 'number', default: 3, min: 0.05, max: 10, step: 0.05, label: '밝은 곳 적응 빠르기', help: '밝은 곳으로 가면 노출을 내리는 빠르기 (1/초)', group: '적응' },
  mapping: {
    type: 'select',
    default: 'agx',
    options: ['agx', 'aces'],
    label: '톤 곡선',
    help: '밝기를 화면 값으로 누르는 곡선. agx는 밝은 곳이 필름처럼 하얗게 바래고, aces는 대비가 세다',
    group: '톤',
  },
  saturation: { type: 'number', default: 1.1, min: 0, max: 2, step: 0.01, label: '채도', help: 'AgX 곡선 뒤 채도 배율 (1이면 기본)', group: '톤' },
  contrast: {
    type: 'number',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.01,
    label: 'AgX 대비',
    help: '1보다 크면 그늘만 가라앉는다 (메인 페이지 `PBR_TONE_CONTRAST`와 같은 식, 따로 둔다). aces에는 쓰지 않는다',
    group: '톤',
  },
  vignette: {
    type: 'number',
    default: 0.35,
    min: 0,
    max: 1,
    step: 0.01,
    label: '렌즈 주변 감광',
    help: '화면 가장자리로 갈수록 빛이 주는 몫 (코사인 4제곱 법칙, 1이면 그대로). 시야각을 따른다',
    group: '렌즈',
  },
} as const satisfies Record<string, Param>;

export type HdrCameraValues = PageValues<{ label: string; params: typeof HDR_CAMERA_PARAMS }>;

/** 측광 그림 한 변 (픽셀). 64 → 16 → 4 → 1로 줄인다 */
export const METER_SIZE = 64;

/**
 * 렌즈 주변 감광 (코사인 4제곱 법칙): 화면 자리 `x`, `y`(가운데 0, 위·아래 끝 ±1, 옆은 가로세로 비율만큼)에서 빛이 남는 몫.
 * `tanHalfFov`는 세로 시야각 반의 탄젠트, `strength`는 법칙을 따르는 몫(0이면 1).
 */
export function vignetteFactor(x: number, y: number, tanHalfFov: number, strength: number): number {
  const t2 = (x * x + y * y) * tanHalfFov * tanHalfFov;
  const cos4 = 1 / ((1 + t2) * (1 + t2));
  return 1 + (cos4 - 1) * strength;
}

/**
 * 측광 가운데 무게: 화면 자리 `u`, `v`(0~1)에서. 가운데 1, 가장자리로 갈수록 줄고 `centerWeight`가 0이면 모두 1이다.
 */
export function meterWeight(u: number, v: number, centerWeight: number): number {
  const dx = u - 0.5;
  const dy = v - 0.5;
  return 1 + (Math.exp(-(dx * dx + dy * dy) * 8) - 1) * centerWeight;
}

/**
 * 한 프레임 적응: 지금 노출 기준 밝기(log2) `current`를 잰 값 `target`으로 `dt`초만큼 옮긴다.
 * 장면이 밝아지면(`target > current`) `darkenSpeed`, 어두워지면 `brightenSpeed`로 지수적으로 따라간다.
 */
export function adaptEv(current: number, target: number, dt: number, brightenSpeed: number, darkenSpeed: number): number {
  const rate = target > current ? darkenSpeed : brightenSpeed;
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

/** 자동 노출 배율: 잰 평균 밝기(log2) `ev`를 측광 범위로 자르고 중간 회색 `key`에 맞춘 뒤 보정 EV를 곱한다 */
export function autoExposure(ev: number, values: Pick<HdrCameraValues, 'key' | 'minEv' | 'maxEv' | 'compensation'>): number {
  const clamped = Math.min(values.maxEv, Math.max(values.minEv, ev));
  return (values.key / 2 ** clamped) * 2 ** values.compensation;
}
