import { describe, expect, it } from 'vitest';
import { TRAIN_TUNING } from './tuning';
import { cameraView, REFERENCE_ASPECT, terrainHeight, trainCars } from './world';

describe('초원의 기차', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(TRAIN_TUNING.problems).toEqual([]);
  });

  it('기차가 놓인 곳은 평지이고 먼 곳에는 언덕이 있다', () => {
    for (const car of trainCars()) expect(terrainHeight(car.center[0], car.center[2])).toBe(0);
    expect(terrainHeight(0, -300)).toBeGreaterThan(1);
  });

  it('뒤 칸은 앞 칸보다 멀고 땅 위에 뜬다', () => {
    const [front, rear] = trainCars();
    expect(rear.center[2]).toBeLessThan(front.center[2]);
    for (const car of [front, rear]) expect(car.center[1] - car.size[1] / 2).toBeGreaterThanOrEqual(0);
  });

  it('참고 화면보다 좁으면 시야각을 넓히고 넓으면 그대로 둔다', () => {
    const wide = cameraView(16 / 9).fovY;
    expect(cameraView(REFERENCE_ASPECT).fovY).toBeCloseTo(wide, 6);
    expect(cameraView(0.4).fovY).toBeGreaterThan(wide);
  });
});
