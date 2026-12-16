import { describe, expect, it } from 'vitest';
import { applyGizmoDelta, gizmoDelta, gizmoFrame, gizmoGrab, gizmoShapes, rigHandleAt, rigHandleWorld, type GizmoHandle, type Placement, type Ray, type Vec3 } from '.';

// 판 좌표 → 월드: 판 단위 2배, 이동 (1, 0, 0), x축은 월드 x, y축은 월드 y, 법선은 월드 z
const FRAME = [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 1, 0, 0, 1];
const START: Placement = [0, 0, 0.7, 1, 0.5];
const place: Vec3 = [START[0], START[1], START[4]];

/** 월드 점 `target`을 지나 `from`에서 나가는 광선 */
const rayTo = (from: Vec3, target: Vec3): Ray => {
  const d = [target[0] - from[0], target[1] - from[1], target[2] - from[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return { origin: from, direction: [d[0] / l, d[1] / l, d[2] / l] };
};

describe('gizmoFrame', () => {
  it('판 축 셋과 판 단위 1의 월드 길이를 구한다', () => {
    const g = gizmoFrame(FRAME, place)!;
    expect(g.origin).toEqual([1, 0, 1]);
    expect(g.axes[0]).toEqual([1, 0, 0]);
    expect(g.units).toEqual([2, 2, 2]);
  });
  it('축이 퇴화한 판은 null', () => {
    expect(gizmoFrame([0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1], place)).toBeNull();
  });
});

describe('gizmoDelta', () => {
  const g = gizmoFrame(FRAME, place)!;
  const eye: Vec3 = [-3, -8, 6];
  const drag = (handle: GizmoHandle, from: Vec3, to: Vec3) => {
    const grab = gizmoGrab(handle, g, rayTo(eye, from))!;
    return gizmoDelta(handle, g, rayTo(eye, to), grab);
  };

  it('축 손잡이는 그 축 성분만 판 단위로 바꾼다', () => {
    // 월드 x로 2만큼 = 판 단위 1
    const d = drag('x', [2, 0, 1], [4, 0, 1])!;
    expect(d[0]).toBeCloseTo(1, 5);
    expect(d[1]).toBe(0);
    expect(d[2]).toBe(0);
    const z = drag('z', [1, 0, 2], [1, 0, 4])!;
    expect(z[2]).toBeCloseTo(1, 5);
    expect(z[0]).toBe(0);
  });

  it('면 손잡이는 면의 두 성분을 함께 바꾸고 셋째는 그대로 둔다', () => {
    const xy = drag('xy', [1.5, 0.5, 1], [3.5, 2.5, 1])!;
    expect(xy[0]).toBeCloseTo(1, 5);
    expect(xy[1]).toBeCloseTo(1, 5);
    expect(xy[2]).toBe(0);
    const yz = drag('yz', [1, 0.5, 1.5], [1, 2.5, 3.5])!;
    expect(yz[0]).toBeCloseTo(0, 9);
    expect(yz[1]).toBeCloseTo(1, 5);
    expect(yz[2]).toBeCloseTo(1, 5);
    const xz = drag('xz', [1.5, 0, 1.5], [3.5, 0, 3.5])!;
    expect(xz[0]).toBeCloseTo(1, 5);
    expect(xz[1]).toBeCloseTo(0, 9);
    expect(xz[2]).toBeCloseTo(1, 5);
  });

  it('광선이 면과 나란하면 null', () => {
    const grab = gizmoGrab('xy', g, rayTo(eye, [1.5, 0.5, 1]))!;
    expect(gizmoDelta('xy', g, { origin: [0, 0, 5], direction: [1, 0, 0] }, grab)).toBeNull();
  });
});

describe('applyGizmoDelta', () => {
  it('움직인 성분만 더하고 높이는 다섯째 자리에 쓴다', () => {
    expect(applyGizmoDelta('xz', START, [1, 9, 2])).toEqual([1, 0, 0.7, 1, 2.5]);
  });
  it('Shift는 움직인 성분만 0.05 격자에 맞춘다', () => {
    const [x, y, , , z] = applyGizmoDelta('xy', [0.013, 0.017, 0, 1, 0.013], [0.04, 0.03, 9], true);
    expect(x).toBeCloseTo(0.05, 9);
    expect(y).toBeCloseTo(0.05, 9);
    expect(z).toBe(0.013);
  });
});

describe('gizmoShapes', () => {
  const g = gizmoFrame(FRAME, place)!;
  it('축 셋과 면 셋을 만든다', () => {
    expect(gizmoShapes(g, place, 1, () => true).map((s) => s.handle)).toEqual(['x', 'y', 'z', 'xy', 'xz', 'yz']);
  });
  it('바꿀 수 없는 축이 낀 손잡이는 뺀다', () => {
    expect(gizmoShapes(g, place, 1, (c) => c !== 2).map((s) => s.handle)).toEqual(['x', 'y', 'xy']);
  });
});

describe('면 손잡이 누르기', () => {
  const square = { handle: 'xy' as const, points: [[10, 10], [30, 10], [30, 30], [10, 30]] as [number, number][], closed: true };
  const line = { handle: 'x' as const, points: [[0, 20], [10, 20]] as [number, number][], closed: false };
  it('네모 안을 눌러도 잡힌다', () => {
    expect(rigHandleAt([square], [20, 20], 8)).toBe('xy');
    expect(rigHandleAt([square], [60, 60], 8)).toBeNull();
  });
  it('축 선 끝 가까이는 면보다 선이 아니라 면 안쪽이 이긴다', () => {
    expect(rigHandleAt([line, square], [12, 20], 8)).toBe('xy');
    expect(rigHandleAt([line, square], [4, 20], 8)).toBe('x');
  });
});

describe('카메라 개체 옮기기 손잡이', () => {
  const axes: readonly [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  it('축 셋과 면 셋', () => {
    const shapes = rigHandleWorld('move', 'eye', { position: [0, 0, 0], target: [0, 5, 0], fovY: 30 }, axes, 1);
    expect(shapes.map((s) => s.handle)).toEqual(['x', 'y', 'z', 'xy', 'xz', 'yz']);
  });
});
