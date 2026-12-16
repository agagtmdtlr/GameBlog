import { describe, expect, it } from 'vitest';
import { PBR_OCCLUSION_VIEWS } from '../../lib/shading';
import { Matrix4, OrthographicCamera, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import type { Vec3 } from '../../lib/math/math';
import { inView, sponzaClothKind } from './graphics/sponzaCloth';
import { clothEnabled, skyDirections, textureMatrix } from './graphics/sponzaLayer';
import { SPONZA_TUNING } from './tuning';
import { hdrActive, postEnabled } from '.';

describe('Sponza', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPONZA_TUNING.problems).toEqual([]);
  });

  it('처음 후처리는 블룸 → HDR 카메라이고 그때 재질은 톤 매핑하지 않는다', () => {
    const { chain } = SPONZA_TUNING.values.post;
    expect(chain).toEqual(['bloom', 'hdrCamera']);
    expect(hdrActive(chain, SPONZA_TUNING.values.hdrCamera.enabled)).toBe(true);
    expect(hdrActive(['bloom'], true)).toBe(false);
    expect(hdrActive(chain, false)).toBe(false);
    expect(hdrActive(chain, true, false)).toBe(false);
  });

  it('`?post=off`면 후처리 없이 예전처럼 그린다', () => {
    expect(postEnabled('?post=off')).toBe(false);
    expect(postEnabled('?profile')).toBe(true);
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

describe('Sponza 깊이 그림 행렬', () => {
  it('두 좌표계 모두 해 쪽 카메라 앞 중심을 그림 가운데, 깊이 0~1 안으로 옮긴다', () => {
    for (const system of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) {
      const camera = new OrthographicCamera(-10, 10, 10, -10, 5, 35);
      camera.coordinateSystem = system;
      camera.position.set(0, 20, 0);
      camera.up.set(0, 0, 1);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      const p = new Vector3(0, 0, 0).applyMatrix4(textureMatrix(camera, new Matrix4()));
      expect(p.x).toBeCloseTo(0.5, 6);
      expect(p.y).toBeCloseTo(0.5, 6);
      expect(p.z).toBeGreaterThan(0);
      expect(p.z).toBeLessThan(1);
    }
  });
});
