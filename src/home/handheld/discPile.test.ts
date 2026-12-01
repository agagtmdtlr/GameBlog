import { describe, expect, it } from 'vitest';
import { dropPile, footprintPoints, type PileItem } from './graphics/discPile';
import { discPileItems, pileSupports } from './graphics/deskDiscs';

const box = (x: number, y: number, turn = 0): PileItem => ({ shape: { kind: 'box', width: 1, depth: 1 }, thickness: 0.1, x, y, turn });

describe('떨어뜨린 무더기', () => {
  it('아무것도 없으면 책상에 판판하게 놓인다', () => {
    const [pose] = dropPile([box(0, 0)]);
    expect(pose.z).toBeCloseTo(0);
    expect(pose.slopeU).toBe(0);
    expect(pose.slopeV).toBe(0);
  });

  it('다 올라타면 아래 물건 위에 판판하게 놓인다', () => {
    const [, top] = dropPile([box(0, 0), box(0.05, 0)]);
    expect(top.z).toBeCloseTo(0.1, 2);
    expect(Math.abs(top.slopeU)).toBeLessThan(0.02);
  });

  it('일부만 걸치면 걸친 쪽이 들려 기운다', () => {
    // 오른쪽으로 0.7 비켜 떨어뜨리면 왼쪽 끝이 아래 상자에 걸치고 오른쪽 끝은 책상에 닿는다
    const [, top] = dropPile([box(0, 0), box(0.7, 0)]);
    expect(top.slopeU).toBeLessThan(-0.05);
    expect(top.z).toBeGreaterThan(0);
    expect(top.z).toBeLessThan(0.1);
  });

  it('디스크 무더기는 책상을 뚫지 않고 낮게 흐트러져 쌓인다', () => {
    const items = discPileItems();
    const poses = dropPile(items, [...pileSupports()]);
    poses.forEach((pose, i) => {
      for (const [u, v] of footprintPoints(items[i].shape)) {
        expect(pose.z + pose.slopeU * u + pose.slopeV * v).toBeGreaterThanOrEqual(-1e-9);
      }
    });
    // 한 줌을 쏟은 무더기라 가장 높이 얹힌 것도 케이스 다섯 장 높이(약 5cm)를 넘지 않는다
    expect(Math.max(...poses.map((p) => p.z))).toBeLessThan(0.55);
    // 가지런하지 않다: 여럿이 비스듬히 기댄다
    expect(poses.filter((p) => Math.hypot(p.slopeU, p.slopeV) > 0.03).length).toBeGreaterThanOrEqual(3);
  });
});
