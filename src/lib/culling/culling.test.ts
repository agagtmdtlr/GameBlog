import { describe, expect, it } from 'vitest';
import { mat4LookAt, mat4Multiply, mat4Perspective } from '../../engine/math';
import { ChunkGrid, Containment, Frustum, VisibleRanges } from '.';

/** 원점에서 -Z를 보는 90도 카메라 (가까운 면 1, 먼 면 100) */
function lookDownMinusZ(): Frustum {
  const projection = mat4Perspective(Math.PI / 2, 1, 1, 100);
  const view = mat4LookAt([0, 0, 0], [0, 0, -1], [0, 1, 0]);
  return new Frustum().setFromMatrix(mat4Multiply(projection, view));
}

describe('Frustum', () => {
  it('앞의 구는 보이고 뒤·옆·먼 면 너머는 안 보인다', () => {
    const f = lookDownMinusZ();
    expect(f.intersectsSphere(0, 0, -10, 1)).toBe(true);
    expect(f.intersectsSphere(0, 0, 10, 1)).toBe(false);
    expect(f.intersectsSphere(50, 0, -10, 1)).toBe(false);
    expect(f.intersectsSphere(0, 0, -150, 1)).toBe(false);
    // 반지름이 면에 걸치면 보인다.
    expect(f.intersectsSphere(11, 0, -10, 1.5)).toBe(true);
  });

  it('상자를 안·밖·걸침으로 가른다', () => {
    const f = lookDownMinusZ();
    expect(f.containsBox(-1, -1, -11, 1, 1, -9)).toBe(Containment.Inside);
    expect(f.containsBox(-1, -1, 5, 1, 1, 9)).toBe(Containment.Outside);
    expect(f.containsBox(-20, -1, -11, 1, 1, -9)).toBe(Containment.Partial);
  });
});

describe('ChunkGrid', () => {
  /** 한 줄로 늘어선 구 (x = -50 … 49, z = -20) 와 카메라 뒤의 구 */
  function makeSpheres(): Float32Array {
    const list: number[] = [];
    for (let x = -50; x < 50; x++) list.push(x, 0, -20, 0.5);
    for (let x = -50; x < 50; x++) list.push(x, 0, 20, 0.5);
    return new Float32Array(list);
  }

  it('정렬해도 구는 그대로 다 있다', () => {
    const source = makeSpheres();
    const grid = new ChunkGrid(source, 8);
    expect(grid.count).toBe(200);
    const seen = new Set(grid.order);
    expect(seen.size).toBe(200);
    for (let slot = 0; slot < grid.count; slot++) {
      const i = grid.order[slot];
      expect(grid.spheres[slot * 4]).toBe(source[i * 4]);
      expect(grid.spheres[slot * 4 + 2]).toBe(source[i * 4 + 2]);
    }
  });

  it('컬링 결과는 하나씩 검사한 결과와 같다', () => {
    const grid = new ChunkGrid(makeSpheres(), 8);
    const f = lookDownMinusZ();
    const ranges = new VisibleRanges();
    const visible = grid.cull(f, ranges);

    const fromRanges = new Set<number>();
    for (let r = 0; r < ranges.length; r++) {
      for (let s = ranges.starts[r]; s < ranges.starts[r] + ranges.counts[r]; s++) fromRanges.add(s);
    }
    const expected = new Set<number>();
    for (let s = 0; s < grid.count; s++) {
      const [x, y, z, radius] = grid.spheres.subarray(s * 4, s * 4 + 4);
      if (f.intersectsSphere(x, y, z, radius)) expected.add(s);
    }
    expect(visible).toBe(fromRanges.size);
    expect(fromRanges).toEqual(expected);
    // 90도 시야에서 z = -20 줄은 x가 약 ±20인 구만 보이고, 뒤의 줄은 하나도 안 보인다.
    expect(visible).toBeGreaterThan(35);
    expect(visible).toBeLessThan(50);
    expect(ranges.cellsOutside).toBeGreaterThan(0);
  });

  it('붙은 구간은 합친다', () => {
    const ranges = new VisibleRanges();
    ranges.reset(10);
    ranges.push(0, 3);
    ranges.push(3, 2);
    ranges.push(7, 1);
    expect(ranges.length).toBe(2);
    expect([ranges.starts[0], ranges.counts[0], ranges.starts[1], ranges.counts[1]]).toEqual([0, 5, 7, 1]);
    expect(ranges.total).toBe(6);
  });

  it('구가 없어도 된다', () => {
    const grid = new ChunkGrid(new Float32Array(0), 8);
    expect(grid.cull(lookDownMinusZ(), new VisibleRanges())).toBe(0);
  });
});
