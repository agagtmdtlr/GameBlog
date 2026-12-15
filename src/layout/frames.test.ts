import { describe, expect, it } from 'vitest';
import { RATIOS, clipToRect, guideLines, planPose, stripCells } from './frames';

describe('추상화 보기 비율 틀', () => {
  it('세 비율을 같은 높이로 나란히, 가운데에 놓는다', () => {
    const cells = stripCells(1000, 200, RATIOS.map((r) => r.aspect), 10, 18);
    const h = 200 - 18 - 20;
    expect(cells.map((c) => c.height)).toEqual([h, h, h]);
    cells.forEach((c, i) => expect(c.width / c.height).toBeCloseTo(RATIOS[i].aspect, 9));
    expect(cells[1].x).toBeCloseTo(cells[0].x + cells[0].width + 10, 9);
    const left = cells[0].x;
    const right = 1000 - (cells[2].x + cells[2].width);
    expect(left).toBeCloseTo(right, 9);
  });

  it('가로가 모자라면 높이를 줄여 넘치지 않는다', () => {
    const cells = stripCells(300, 400, RATIOS.map((r) => r.aspect), 10, 18);
    const end = cells[2].x + cells[2].width;
    expect(end).toBeLessThanOrEqual(300 - 10 + 1e-9);
    expect(cells[0].x).toBeGreaterThanOrEqual(10 - 1e-9);
  });

  it('삼분할 선과 짧은 변 5% 안전 여백', () => {
    const { thirds, safe } = guideLines({ x: 0, y: 0, width: 300, height: 600 });
    expect(thirds[0]).toEqual([100, 0, 100, 600]);
    expect(thirds[3]).toEqual([0, 400, 300, 400]);
    expect(safe).toEqual({ x: 15, y: 15, width: 270, height: 570 });
  });

  it('클립 공간 → 틀 픽셀, 카메라 뒤는 null', () => {
    expect(clipToRect([0, 0, 0, 1], { x: 10, y: 20, width: 100, height: 50 })).toEqual([60, 45]);
    expect(clipToRect([2, 2, 0, 2], { x: 0, y: 0, width: 100, height: 50 })).toEqual([100, 0]);
    expect(clipToRect([0, 0, 0, -1], { x: 0, y: 0, width: 1, height: 1 })).toBeNull();
  });

  it('평면도는 판 법선 쪽에서 반지름이 들어오게 내려다본다', () => {
    const pose = planPose({ center: [1, 2, 3], normal: [0, 1, 0], up: [0, 0, -1], radius: 4 }, Math.PI / 2);
    expect(pose.position[0]).toBeCloseTo(1, 9);
    expect(pose.position[1]).toBeCloseTo(6, 9);
    expect(pose.position[2]).toBeCloseTo(3, 9);
    expect(pose.target).toEqual([1, 2, 3]);
    expect(pose.up).toEqual([0, 0, -1]);
  });
});
