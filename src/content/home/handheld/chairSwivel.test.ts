import { describe, expect, it } from 'vitest';
import { CHAIR_SWIVEL, clampSwivel, createSwivel, dragSwivel, stepSwivel } from './chairSwivel';

describe('의자 돌리기', () => {
  it('범위 밖으로 돌지 않는다', () => {
    expect(clampSwivel(5)).toBe(CHAIR_SWIVEL.range);
    expect(clampSwivel(-5)).toBe(-CHAIR_SWIVEL.range);
    expect(clampSwivel(0.1)).toBe(0.1);
    expect(dragSwivel(0, 100_000, 300)).toBe(CHAIR_SWIVEL.range);
    expect(dragSwivel(0, -100_000, 300)).toBe(-CHAIR_SWIVEL.range);
  });

  it('잡은 곳이 손가락을 따라가게 끈 거리를 라디안당 픽셀로 나눈다', () => {
    expect(dragSwivel(0.1, 60, 300)).toBeCloseTo(0.3);
    // 잡은 곳이 반대로 움직이는 쪽이면 반대로 돈다
    expect(dragSwivel(0.1, 60, -300)).toBeCloseTo(-0.1);
  });

  it('잡은 곳이 화면에서 거의 안 움직여도 너무 빨리 돌지 않는다', () => {
    const fast = dragSwivel(0, 14, 1);
    expect(fast).toBeCloseTo(14 / CHAIR_SWIVEL.minPixelsPerRadian);
    expect(dragSwivel(0, 14, -1)).toBeCloseTo(-14 / CHAIR_SWIVEL.minPixelsPerRadian);
    expect(dragSwivel(0, 14, 0)).toBeCloseTo(14 / CHAIR_SWIVEL.minPixelsPerRadian);
  });

  it('목표를 따라가다 멈추면 더는 움직이지 않는다고 알린다', () => {
    const swivel = createSwivel();
    expect(stepSwivel(swivel, 1 / 60)).toBe(false);
    swivel.goal = 0.5;
    let frames = 0;
    while (stepSwivel(swivel, 1 / 60) && frames < 600) frames++;
    expect(frames).toBeLessThan(600);
    expect(swivel.x).toBe(0.5);
    expect(swivel.v).toBe(0);
    // 출렁여도 범위를 크게 넘지 않는다
    swivel.goal = CHAIR_SWIVEL.range;
    let most = 0;
    for (let i = 0; i < 240; i++) {
      stepSwivel(swivel, 1 / 60);
      most = Math.max(most, swivel.x);
    }
    expect(most).toBeLessThan(CHAIR_SWIVEL.range + 0.02);
  });
});
