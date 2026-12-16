import { describe, expect, it } from 'vitest';
import {
  axisParam,
  fovRig,
  lookRig,
  moveRig,
  planePoint,
  RIG_FOV,
  rigHandleAt,
  rigHandleWorld,
  ringAngle,
  rotateAround,
  roundRig,
  snapDelta,
  type RigPose,
  type Vec3,
} from '.';

const UP: Vec3 = [0, 0, 1];
const AXES: readonly [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const POSE: RigPose = { position: [0, -10, 5], target: [0, 0, 0], fovY: 20 };
const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(...a);

describe('카메라 개체 계산', () => {
  it('축 둘레로 돌린다 (오른손)', () => {
    close(rotateAround([1, 0, 0], [0, 0, 1], Math.PI / 2), [0, 1, 0]);
  });

  it('광선에서 축 위 가장 가까운 점을 찾는다', () => {
    // x축을 따라 나란히 내려다보는 광선: x = 3에서 축과 만난다
    expect(axisParam({ origin: [3, 0, 10], direction: [0, 0, -1] }, [0, 0, 0], [1, 0, 0])).toBeCloseTo(3);
    expect(axisParam({ origin: [0, 0, 10], direction: [1, 0, 0] }, [0, 0, 0], [1, 0, 0])).toBeNull();
  });

  it('화면 평면에 닿는 점', () => {
    close(planePoint({ origin: [1, 2, 10], direction: [0, 0, -1] }, [0, 0, 4], [0, 0, -1])!, [1, 2, 4]);
    expect(planePoint({ origin: [0, 0, 10], direction: [0, 0, 1] }, [0, 0, 4], [0, 0, -1])).toBeNull();
  });

  it('몸체를 옮기면 겨누는 곳도 함께, 겨누는 곳은 그것만', () => {
    const eye = moveRig(POSE, 'eye', [1, 2, 3]);
    close(eye.position, [1, -8, 8]);
    close(eye.target, [1, 2, 3]);
    const target = moveRig(POSE, 'target', [1, 0, 0]);
    close(target.position, POSE.position);
    close(target.target, [1, 0, 0]);
    // 겨누는 곳을 자리에 겹치게 옮기지 않는다
    expect(moveRig(POSE, 'target', sub(POSE.position, POSE.target))).toBe(POSE);
  });

  it('맞춤은 손잡이 자리를 0.05 격자에 놓는다', () => {
    const base: Vec3 = [0.01, 0, 0];
    const delta = snapDelta(base, [0.12, 0.03, 0]);
    close([base[0] + delta[0], delta[1], delta[2]], [0.15, 0.05, 0]);
  });

  it('고개 돌리기는 자리와 거리를 두고 방향만 바꾼다', () => {
    const turned = lookRig(POSE, UP, Math.PI / 2, 0);
    close(turned.position, POSE.position);
    expect(len(sub(turned.target, turned.position))).toBeCloseTo(len(sub(POSE.target, POSE.position)));
    // 위에서 볼 때 시계 반대로 90°: +y를 보던 것이 -x 쪽으로
    expect(turned.target[0]).toBeLessThan(-9);
    // 고개를 들면 겨누는 곳이 올라간다
    expect(lookRig(POSE, UP, 0, 0.2).target[2]).toBeGreaterThan(POSE.target[2]);
  });

  it('숙이기는 위쪽 기준에 1° 안으로 붙지 않는다', () => {
    const up = lookRig(POSE, UP, 0, Math.PI);
    const forward = sub(up.target, up.position);
    const tilt = Math.acos(forward[2] / len(forward));
    expect(tilt).toBeCloseTo(Math.PI / 180, 4);
  });

  it('시야각: 멀리 끌면 좁아지고 범위 안에 머문다', () => {
    expect(fovRig(POSE, 2).fovY).toBeCloseTo(10);
    expect(fovRig(POSE, 0.1).fovY).toBe(RIG_FOV.max);
    expect(fovRig(POSE, 1.3, true).fovY).toBe(15.5);
  });

  it('저장할 값을 줄인다', () => {
    expect(roundRig({ position: [1.23456, -0.00001, 2], target: [0, 0.5555, 1], fovY: 21.456 })).toEqual({ position: [1.235, 0, 2], target: [0, 0.556, 1], fovY: 21.5 });
  });

  it('도구별 손잡이: 옮기기는 축 셋과 면 셋, 돌리기는 몸체에만 고리 둘', () => {
    expect(rigHandleWorld('move', 'target', POSE, AXES, 1).map((s) => s.handle)).toEqual(['x', 'y', 'z', 'xy', 'xz', 'yz']);
    expect(rigHandleWorld('turn', 'eye', POSE, AXES, 1).map((s) => s.handle)).toEqual(['yaw', 'pitch']);
    expect(rigHandleWorld('turn', 'target', POSE, AXES, 1)).toEqual([]);
    expect(rigHandleWorld('scale', 'eye', POSE, AXES, 1)).toEqual([]);
  });

  it('화면 점에서 가까운 손잡이를 고른다', () => {
    const shapes = [
      { handle: 'x' as const, points: [[0, 0], [100, 0]] as [number, number][], closed: false },
      { handle: 'y' as const, points: [[0, 0], [0, 100]] as [number, number][], closed: false },
    ];
    expect(rigHandleAt(shapes, [50, 5], 8)).toBe('x');
    expect(rigHandleAt(shapes, [3, 60], 8)).toBe('y');
    expect(rigHandleAt(shapes, [50, 50], 8)).toBeNull();
  });

  it('고리 각: 보는 사람 쪽 축이면 화면의 시계 반대가 양수', () => {
    // 화면 y는 아래로: (10, 0) → (0, -10)은 화면에서 시계 반대 90°
    const toward = ringAngle([0, 0], [10, 0], [0, -10], [0, 0, 1], [0, 0, -1]);
    expect(toward).toBeCloseTo(Math.PI / 2);
    const away = ringAngle([0, 0], [10, 0], [0, -10], [0, 0, -1], [0, 0, -1]);
    expect(away).toBeCloseTo(-Math.PI / 2);
  });
});
