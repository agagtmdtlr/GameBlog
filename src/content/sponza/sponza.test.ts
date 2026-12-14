import { describe, expect, it } from 'vitest';
import { PBR_OCCLUSION_VIEWS } from '../../lib/shading';
import { Vector3 } from 'three';
import type { Vec3 } from '../../lib/math/math';
import { inView, sponzaClothKind } from './graphics/sponzaCloth';
import { clothEnabled, skyDirections } from './graphics/sponzaLayer';
import { SPONZA_TUNING } from './tuning';

describe('Sponza', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPONZA_TUNING.problems).toEqual([]);
  });

  it('하늘 가림 방향은 셰이더가 받는 수만큼이고 모두 하늘 쪽 단위 벡터다', () => {
    const directions = skyDirections();
    expect(directions).toHaveLength(PBR_OCCLUSION_VIEWS);
    for (const d of directions) {
      expect(d.length()).toBeCloseTo(1, 6);
      expect(d.y).toBeGreaterThan(0.3);
    }
  });
});

describe('Sponza 천', () => {
  it('glTF 재질 번호로 1층 커튼과 2층 장식천을 고른다', () => {
    expect(sponzaClothKind(17)).toBe('hanging');
    expect(sponzaClothKind(14)).toBe('draped');
    expect(sponzaClothKind(3)).toBeNull();
    expect(sponzaClothKind(undefined)).toBeNull();
  });

  it('`?cloth=off`면 천이 움직이지 않는다', () => {
    expect(clothEnabled('?cloth=off')).toBe(false);
    expect(clothEnabled('?profile')).toBe(true);
  });

  it('카메라 앞에 있고 가까운 천만 본다', () => {
    const camera = { position: [0, 0, 0] as Vec3, target: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, fovY: 1, near: 0.05, far: 100 };
    expect(inView(camera, new Vector3(5, 0, 0), 1)).toBe(true);
    expect(inView(camera, new Vector3(-5, 0, 0), 1)).toBe(false);
    expect(inView(camera, new Vector3(-0.5, 0, 0), 1)).toBe(true);
    expect(inView(camera, new Vector3(30, 0, 0), 1, 18)).toBe(false);
  });
});
