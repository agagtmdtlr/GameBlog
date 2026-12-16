import { describe, expect, it } from 'vitest';
import { cameraView, cellCenter, GRID_COLUMNS, MATERIAL_STYLES } from './styles';

describe('재질 격자', () => {
  it('스타일 아홉 가지가 겹치지 않고 3 × 3이다', () => {
    expect(MATERIAL_STYLES).toHaveLength(9);
    expect(new Set(MATERIAL_STYLES.map((s) => s.id)).size).toBe(9);
    expect(GRID_COLUMNS).toBe(3);
  });

  it('칸은 가운데가 원점인 격자고, 앞 번호가 위·왼쪽이다', () => {
    expect(cellCenter(4)).toEqual([0, 0, 0]);
    const [x0, y0] = cellCenter(0);
    const [x8, y8] = cellCenter(8);
    expect(x0).toBeCloseTo(-x8);
    expect(y0).toBeCloseTo(-y8);
    expect(x0).toBeLessThan(0);
    expect(y0).toBeGreaterThan(0);
  });

  it('카메라는 어느 화면 비율에서도 격자 전체가 들어온다', () => {
    for (const aspect of [0.5, 1, 1.78]) {
      const view = cameraView(aspect);
      const dist = view.position[2];
      const halfH = Math.tan(view.fovY / 2) * dist;
      const halfW = halfH * aspect;
      const [x, y] = cellCenter(0);
      expect(halfW).toBeGreaterThan(Math.abs(x) + 1);
      expect(halfH).toBeGreaterThan(Math.abs(y) + 1);
    }
  });
});
