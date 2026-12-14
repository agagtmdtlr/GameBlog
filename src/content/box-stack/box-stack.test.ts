import { describe, expect, it } from 'vitest';
import { BOX_STACK_TUNING, TUNED } from './tuning';
import { BALL_COUNT, BoxStackWorld, pyramidLayout, stackLayout, towerLayout } from './world';

const SPEC = { boxSize: 1, pyramidLevels: 4, towerHeight: 6, towerOffset: 5 };

describe('상자 쌓기', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(BOX_STACK_TUNING.problems).toEqual([]);
  });

  it('피라미드는 층마다 한 줄씩 줄고 상자끼리 겹치지 않는다', () => {
    expect(pyramidLayout(4, 1)).toHaveLength(16 + 9 + 4 + 1);
    const boxes = stackLayout(TUNED.stack);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const gap = Math.max(...[0, 1, 2].map((k) => Math.abs(boxes[i][k] - boxes[j][k])));
        expect(gap, `${i}·${j}`).toBeGreaterThanOrEqual(TUNED.stack.boxSize - 1e-9);
      }
    }
    for (const [, y] of boxes) expect(y).toBeGreaterThanOrEqual(TUNED.stack.boxSize / 2 - 1e-9);
  });

  it('탑은 피라미드에 닿지 않는다', () => {
    const [left] = towerLayout(3, 1, 0);
    expect(left[0]).toBe(-0);
    const boxes = stackLayout({ ...SPEC, towerOffset: 0 });
    const tower = boxes.slice(pyramidLayout(4, 1).length);
    for (const [x] of tower) expect(Math.abs(x)).toBeGreaterThan(2.5);
  });

  it('건드리지 않으면 쌓은 더미가 2초 동안 서 있다', () => {
    const world = new BoxStackWorld(SPEC);
    const start = stackLayout(SPEC);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    expect(world.movedBoxes(start, 0.05)).toBe(0);
    world.dispose();
  });

  it('던진 공이 탑을 무너뜨린다', () => {
    const world = new BoxStackWorld(SPEC);
    const start = stackLayout(SPEC);
    // 오른쪽 탑(x = 5)의 가운데 높이를 겨눈다.
    world.throwBall([5, 3, 10], [0, 0, -1]);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    expect(world.movedBoxes(start, 0.2)).toBeGreaterThan(3);
    world.dispose();
  });

  it('공을 다 쓰면 가장 오래된 공부터 다시 던진다', () => {
    const world = new BoxStackWorld(SPEC);
    for (let i = 0; i < BALL_COUNT; i++) world.throwBall([0, 2, 20], [0, 0, 1]);
    expect(world.ballActive.every(Boolean)).toBe(true);
    expect(world.throwBall([3, 2, 20], [0, 0, 1])).toBe(0);
    expect(world.ballPose(0, 0).position[0]).toBeCloseTo(3, 6);
    world.dispose();
  });
});
