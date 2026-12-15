import type { Texture } from 'three';
import { resourceCache } from '../../../../lib/resourceCache';
import { createWearTexture, SURFACE_KINDS, type PbrWear, type SharedUniform } from '../../../../lib/shading';
import { runPaintJob, wearJob } from '../paintJobs';
import { HOME_TUNING } from '../tuning';

/**
 * 책상 소품의 해진 느낌 (2026-12-13 사용자 요청: 만든 오브제들에 roughness 디테일 맵으로 쓴 흔적을 주고, 오브제 특징에 맞게 여러 맵을 섞는다).
 * 공용 PBR의 `wear` 옵션(docs/lib/shading.md "해진 느낌")에 재질 묶음마다 채널 무게를 준다. 그림은 한 장(512², 약 1.3MB)을 모두 함께 쓰고,
 * 전체 세기는 튜닝 `wear.strength`(편집기 "해진 느낌")가 정한다.
 *
 * 무게는 [긁힘, 손자국, 올·섬유, 닳음]이 가장 센 곳에서 거칠기에 더하는 값이다. 음수는 그 자리가 손때·닳음으로 반들거린다는 뜻이다.
 */

/** 모든 소품이 함께 쓰는 해진 느낌 그림 (처음 부를 때 그린다) */
const WEAR_MAP: SharedUniform<Texture | null> = { value: null };

function wearMap(): SharedUniform<Texture | null> {
  // 무거운 픽셀 루프라 저장본이나 워커가 미리 그린 것을 쓴다 (docs/lib/resourceCache.md)
  WEAR_MAP.value ??= createWearTexture(undefined, undefined, (size, seed) => {
    const job = wearJob(size, seed);
    const cache = resourceCache();
    return cache.bytes(job, () => cache.takeMade(job, Uint8Array) ?? (runPaintJob(job) as Uint8Array));
  });
  return WEAR_MAP;
}

type Profile = Omit<PbrWear, 'map' | 'strength'>;

/** 재질 묶음별 해진 느낌 (그림 한 장이 덮는 크기 `tile`은 미터) */
export const WEAR_PROFILES = {
  /** 결 있는 무광 플라스틱 (컴퓨터·모니터·키보드·마우스·스피커·게임기 몸체): 손 닿는 곳과 모서리가 반들반들해지고 잔긁힘은 하얗게 거칠다 */
  plasticMatte: { weights: [0.14, -0.3, 0, -0.28], edge: -0.35, tile: 0.12 },
  /** 매끈한 사출 플라스틱 (키캡·폰·시계 판·CD 케이스·이어폰): 잔긁힘과 지문으로 광이 뿌예진다 */
  plasticGlossy: { weights: [0.45, 0.32, 0.04, 0.12], edge: 0.25, tile: 0.1 },
  /** 유약 바른 도자기 (머그): 지문·물 자국, 입술·밑동 모서리의 유약이 닳아 거칠다 */
  ceramic: { weights: [0.28, 0.3, 0, 0.1], edge: 0.45, tile: 0.1 },
  /** 금속 (선풍기 철망·날개·몸, 창틀 쇠, 달력 철사, 자물쇠): 긁힘과 손자국, 모서리는 닳아 반들거린다 */
  metal: { weights: [0.4, 0.25, 0, 0.12], edge: -0.12, tile: 0.14 },
  /** 칠한 쇠·나무 (책상·의자 틀, 창틀 칠, 커튼 봉): 긁힘, 모서리 칠이 벗겨져 거칠다 */
  painted: { weights: [0.35, 0.12, 0, 0.16], edge: 0.45, tile: 0.14 },
  /** 책상 상판 무늬목 합판: 긁힘과 컵 자국, 팔 닿는 자리는 반들반들 */
  laminate: { weights: [0.32, 0.22, 0, -0.16], edge: 0.3, tile: 0.25 },
  /** 천 (커튼·의자 천·장패드): 보풀, 눌리고 쓸려 번들거리는 자리 */
  fabric: { weights: [0, -0.12, 0.12, -0.35], edge: -0.2, tile: 0.06 },
  /** 종이 (포스터·세계 지도·달력·잡지): 섬유결, 손때로 반들거리는 자리, 해진 가장자리 */
  paper: { weights: [0.06, -0.3, 0.1, -0.2], edge: 0.2, tile: 0.2 },
  /** 유리·아크릴 (창유리·시계 유리·컵·게임기 렌즈): 지문과 물 마른 자국, 잔긁힘 */
  glass: { weights: [0.2, 0.4, 0, 0.15], edge: 0.1, tile: 0.12 },
  /** 고무·펠트 받침 (발, 구멍 바닥): 닿는 곳이 눌려 반들거린다 */
  rubber: { weights: [0.05, -0.2, 0.05, -0.25], edge: -0.2, tile: 0.08 },
  /** 필기구 (색칠한 연필 나무·쇠 꼭지·지우개·연필꽂이를 한 재질로): 칠 긁힘, 모서리 칠 벗겨짐 */
  stationery: { weights: [0.3, 0.15, 0, 0.12], edge: 0.35, tile: 0.06 },
} as const satisfies Record<string, Profile>;

export type WearKind = keyof typeof WEAR_PROFILES;

/** 재질 묶음의 해진 느낌 옵션 (공용 PBR `wear`). 그림·세기는 모든 소품이 함께 쓴다. `extra`로 그 재질만 바꿀 값(예: 천의 `uvScale`)을 준다 */
export function wear(kind: WearKind, extra?: Partial<Profile>): PbrWear {
  return { ...WEAR_PROFILES[kind], ...extra, map: wearMap(), strength: HOME_TUNING.uniform('wear', 'strength') };
}

/** 표면 무늬로 고르는 기본 묶음. 무늬가 없거나(-1) 고를 수 없으면 해진 느낌을 넣지 않는다 (재질이 따로 고른다) */
const BY_SURFACE: Partial<Record<number, WearKind>> = {
  [SURFACE_KINDS.plastic]: 'plasticMatte',
  [SURFACE_KINDS.glossyPlastic]: 'plasticGlossy',
  [SURFACE_KINDS.metal]: 'metal',
  [SURFACE_KINDS.paper]: 'paper',
  [SURFACE_KINDS.fabric]: 'fabric',
  [SURFACE_KINDS.glass]: 'glass',
  [SURFACE_KINDS.wood]: 'laminate',
  [SURFACE_KINDS.clay]: 'ceramic',
};

/** 재질이 고른 묶음(`kind`)이 있으면 그것, 없으면 표면 무늬로 고른 묶음의 해진 느낌 */
export function wearFor(surface: number | undefined, kind?: WearKind): PbrWear | undefined {
  const chosen = kind ?? (surface === undefined ? undefined : BY_SURFACE[surface]);
  return chosen ? wear(chosen) : undefined;
}
