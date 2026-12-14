import { afterEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { presetLook } from '../../../../lib/shading';
import { pbr, pbrBackend, pbrLook, usePbrBackend } from './pbr';

const LIGHT = { lightDir: new Vector3(0.3, 0.8, 0.5).normalize() };

describe('메인 페이지 PBR 재질 길 고르기 (단계 8a)', () => {
  afterEach(() => usePbrBackend('webgl'));

  it('기본은 GLSL판(ShaderMaterial)이다', () => {
    expect(pbrBackend()).toBe('webgl');
    const material = pbr({ ...LIGHT, baseColor: [0.5, 0.5, 0.5] });
    expect((material as { isShaderMaterial?: boolean }).isShaderMaterial).toBe(true);
  });

  it('webgpu로 바꾸면 TSL판 노드 재질을 만들고, 슬롯이 보이는 값을 넣는다', async () => {
    await usePbrBackend('webgpu');
    expect(pbrBackend()).toBe('webgpu');
    const glow = new Vector3(0.2, 0.1, 0);
    const material = pbr({ ...LIGHT, surface: -1, emissive: glow });
    expect((material as { isNodeMaterial?: boolean }).isNodeMaterial).toBe(true);
    const slot = pbrLook(material);
    expect(() => slot.apply(presetLook('wood.dark'))).not.toThrow();
    expect(() => slot.apply(null)).not.toThrow();
  });
});
