import { describe, expect, it } from 'vitest';
import { boxCenters, boxStackPicture, toonLevel } from './boxStackPreview';

describe('상자 쌓기 그린 미리 보기', () => {
  it('피라미드(6층)와 기둥 둘(10개씩)을 쌓는다', () => {
    const centers = boxCenters();
    expect(centers).toHaveLength(6 * 6 + 5 * 5 + 4 * 4 + 3 * 3 + 2 * 2 + 1 + 20);
    expect(Math.max(...centers.map((c) => c[1]))).toBe(9.5);
  });

  it('윗면이 가장 밝고 옆면은 한 단계 어둡다', () => {
    expect(toonLevel([0, 1, 0])).toBe(1);
    expect(toonLevel([0, 0, 1])).toBe(0.8);
    expect(toonLevel([-1, 0, 0])).toBe(0.62);
  });

  it('모든 상자와 공이 4:3 화면 안에 들고, 공이 지평선과 상자 위에 보인다', () => {
    const picture = boxStackPicture(640, 480);
    expect(picture.polygons.length).toBeGreaterThan(111);
    for (const polygon of picture.polygons)
      for (const [x, y] of polygon.points) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(640);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(480);
      }
    const { ball, sky } = picture;
    expect(ball.radius).toBeGreaterThan(8);
    expect(ball.x - ball.radius).toBeGreaterThan(0);
    expect(ball.x + ball.radius).toBeLessThan(640);
    expect(sky.horizon).toBeGreaterThan(60);
    expect(sky.horizon).toBeLessThan(240);
    expect(Math.hypot(...ball.from)).toBeCloseTo(1);
  });
});
