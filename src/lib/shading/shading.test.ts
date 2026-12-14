import { describe, expect, it } from 'vitest';
import { PBR_TONE, TONE_MAPPINGS, MATERIAL_PRESETS, materialLabel, materialOptions, ORIGINAL_MATERIAL, presetLook, SURFACE_KINDS } from '.';

describe('재질 프리셋', () => {
  it('처음 재질이 맨 앞이고, 프리셋은 무늬 번호와 선형 색을 준다', () => {
    const options = materialOptions('pbr');
    expect(options[0]).toBe(ORIGINAL_MATERIAL);
    expect(options).toHaveLength(Object.keys(MATERIAL_PRESETS).length + 1);
    expect(presetLook(ORIGINAL_MATERIAL)).toBeNull();
    expect(presetLook('metal.chrome')).toEqual({ baseColor: [0.9, 0.9, 0.92], roughness: 0.08, metallic: 1, surface: -1 });
    expect(presetLook('wood.dark')?.surface).toBe(SURFACE_KINDS.wood);
    expect(materialLabel(ORIGINAL_MATERIAL)).toBe('처음 재질');
    expect(materialLabel('없는것')).toBe('없는것');
  });
});

describe('PBR 톤 매핑', () => {
  it('모든 PBR 재질이 공유 uniform 하나를 읽고, 기본은 ACES다', () => {
    expect(PBR_TONE.value.toArray()).toEqual([TONE_MAPPINGS.aces, 1, 1]);
  });
});
