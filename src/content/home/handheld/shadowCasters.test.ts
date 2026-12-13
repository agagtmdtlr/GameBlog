import { describe, expect, it } from 'vitest';
import { ShadowCasterTracker, type CasterSnapshot } from './graphics/shadowCasters';

interface Fake {
  name: string;
  x: number;
  version: number;
}

const identity = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const read = (c: Fake): CasterSnapshot => ({ matrix: identity(c.x), shape: `g:${c.version}` });
const names = (list: readonly Fake[]) => list.map((c) => c.name);

describe('햇빛 그림자 다시 쓰기', () => {
  it('처음에는 모두 정적 그림에 넣어 한 번 그리고, 그대로면 다시 그리지 않는다', () => {
    const tracker = new ShadowCasterTracker<Fake>(3);
    const a = { name: 'a', x: 0, version: 0 };
    const b = { name: 'b', x: 1, version: 0 };
    const first = tracker.update([a, b], read);
    expect(first.bake).toBe(true);
    expect(names(first.still)).toEqual(['a', 'b']);
    expect(first.moving).toEqual([]);
    for (let i = 0; i < 5; i++) {
      const plan = tracker.update([a, b], read);
      expect(plan.bake).toBe(false);
      expect(plan.moving).toEqual([]);
    }
  });

  it('움직이기 시작한 것은 정적 그림에서 빼고 매 프레임 그 위에 그린다', () => {
    const tracker = new ShadowCasterTracker<Fake>(3);
    const desk = { name: 'desk', x: 0, version: 0 };
    const fan = { name: 'fan', x: 0, version: 0 };
    tracker.update([desk, fan], read);
    fan.x = 0.1;
    const started = tracker.update([desk, fan], read);
    expect(started.bake).toBe(true);
    expect(names(started.still)).toEqual(['desk']);
    expect(names(started.moving)).toEqual(['fan']);
    for (let i = 0; i < 10; i++) {
      fan.x += 0.1;
      const plan = tracker.update([desk, fan], read);
      expect(plan.bake).toBe(false);
      expect(names(plan.moving)).toEqual(['fan']);
    }
  });

  it('멈춘 뒤 정해진 프레임이 지나면 정적 그림에 다시 넣는다', () => {
    const tracker = new ShadowCasterTracker<Fake>(3);
    const key = { name: 'key', x: 0, version: 0 };
    tracker.update([key], read);
    key.x = -0.05;
    expect(tracker.update([key], read).bake).toBe(true);
    // 멈춘 뒤 두 프레임은 아직 움직이는 쪽
    expect(tracker.update([key], read)).toMatchObject({ bake: false, still: [] });
    expect(tracker.update([key], read)).toMatchObject({ bake: false, still: [] });
    const settled = tracker.update([key], read);
    expect(settled.bake).toBe(true);
    expect(names(settled.still)).toEqual(['key']);
    expect(tracker.update([key], read).bake).toBe(false);
  });

  it('모양(정점)이 바뀌거나 그리는 것이 생기고 빠지면 다시 그린다', () => {
    const tracker = new ShadowCasterTracker<Fake>(2);
    const cable = { name: 'cable', x: 0, version: 0 };
    const earphones = { name: 'earphones', x: 0, version: 0 };
    tracker.update([cable], read);
    tracker.update([cable], read);
    cable.version = 1;
    expect(names(tracker.update([cable], read).moving)).toEqual(['cable']);
    const added = tracker.update([cable, earphones], read);
    expect(added.bake).toBe(true);
    expect(names(added.still)).toEqual(['earphones']);
    tracker.update([cable, earphones], read);
    expect(tracker.update([earphones], read).bake).toBe(true);
  });

  it('범위가 바뀌면(force) 움직임이 없어도 다시 그린다', () => {
    const tracker = new ShadowCasterTracker<Fake>(2);
    const a = { name: 'a', x: 0, version: 0 };
    tracker.update([a], read);
    expect(tracker.update([a], read).bake).toBe(false);
    expect(tracker.update([a], read, true).bake).toBe(true);
  });
});
