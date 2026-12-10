import type { Vec3 } from '../../../lib/math/math';
import { presetLook, type MaterialPresetId } from '../../../lib/shading/materialPresets';

/**
 * 들판 개체의 재질 (2026-12-05 사용자 요청). 개체마다 하나를 무작위로 고르고(튜닝 `materials`의 비중), 셰이더가 번호로 재질 표를 읽는다.
 * 툰은 지금까지의 단계 음영이고, 나머지는 공용 재질 프리셋(`lib/shading/materialPresets`)의 PBR 값과 절차 무늬를 쓴다.
 * `tint`는 무리 색(팔레트)을 재질 본래 색에 섞는 몫이다: 1이면 무리 색 그대로(툰·플라스틱), 작을수록 재질 본래 색(금·나무)이다.
 * GPU와 DOM에 의존하지 않는다.
 */
export interface FieldMaterial {
  readonly id: string;
  readonly label: string;
  /** 공용 프리셋. 없으면 툰 */
  readonly preset: MaterialPresetId | null;
  readonly tint: number;
  /** 프리셋 바탕색 대신 쓸 색(선형). 어두운 우주 배경에서 프리셋 색이 바래 보일 때 짙게 잡는다 */
  readonly base?: Vec3;
}

export const FIELD_MATERIALS = [
  { id: 'toon', label: '툰', preset: null, tint: 1 },
  { id: 'plasticGlossy', label: '유광 플라스틱', preset: 'plastic.glossy', tint: 1 },
  { id: 'plasticMatte', label: '무광 플라스틱', preset: 'plastic.matte', tint: 1 },
  { id: 'metalBrushed', label: '솔질한 금속', preset: 'metal.brushed', tint: 0.3 },
  { id: 'chrome', label: '크롬', preset: 'metal.chrome', tint: 0.12 },
  { id: 'gold', label: '금', preset: 'metal.gold', tint: 0.08 },
  { id: 'wood', label: '나무', preset: 'wood.light', tint: 0.1, base: [0.3, 0.15, 0.06] },
  { id: 'stone', label: '돌', preset: 'stone', tint: 0.3 },
  { id: 'clay', label: '도자기 흙', preset: 'clay', tint: 0.15, base: [0.42, 0.14, 0.07] },
] as const satisfies readonly FieldMaterial[];

export type FieldMaterialId = (typeof FIELD_MATERIALS)[number]['id'];

/** 셰이더 재질 표 한 줄: 바탕색(선형), (거칠기, 금속성, 표면 무늬 번호(-1 없음, -2 툰), 무리 색 몫) */
export interface MaterialRow {
  base: Vec3;
  params: [number, number, number, number];
}

/** 셰이더에 넘길 재질 표 (`FIELD_MATERIALS` 순서) */
export function materialTable(): MaterialRow[] {
  return FIELD_MATERIALS.map((material: FieldMaterial): MaterialRow => {
    const look = material.preset ? presetLook(material.preset) : null;
    if (!look) return { base: [1, 1, 1], params: [1, 0, -2, material.tint] };
    return { base: [...(material.base ?? look.baseColor)] as Vec3, params: [look.roughness, look.metallic, look.surface, material.tint] };
  });
}

/** 비중(음수는 0)에 따라 재질 번호를 고르는 함수. 비중이 모두 0이면 늘 툰 */
export function materialPicker(weights: readonly number[]): (u: number) => number {
  const clean = weights.map((w) => Math.max(0, w));
  const total = clean.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return () => 0;
  return (u) => {
    let left = u * total;
    for (let i = 0; i < clean.length; i++) {
      left -= clean[i];
      if (left < 0) return i;
    }
    return clean.length - 1;
  };
}
