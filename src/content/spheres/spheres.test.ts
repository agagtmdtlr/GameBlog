import { describe, expect, it } from 'vitest';
import { FlyCamera } from '../common/flyCamera';
import { fieldSpec, splitField } from './index';
import { MESH_SHAPE_KINDS, buildSphereField } from './objects/sphereField';
import { SPHERES_TUNING } from './tuning';

describe('구체 들판', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPHERES_TUNING.problems).toEqual([]);
  });

  it('같은 값이면 같은 배치이고, 구는 범위 안 반지름을 갖는다', () => {
    const spec = { ...fieldSpec(), count: 5000 };
    const a = buildSphereField(spec);
    const b = buildSphereField(spec);
    expect(a.bounds).toEqual(b.bounds);
    expect(a.kinds).toEqual(b.kinds);
    expect(a.colors).toEqual(b.colors);
    expect(a.bounds.length).toBe(5000 * 4);
    for (let i = 0; i < 5000; i++) {
      const r = a.bounds[i * 4 + 3];
      expect(r).toBeGreaterThanOrEqual(spec.radius[0]);
      expect(r).toBeLessThanOrEqual(spec.radius[1]);
      expect(Number.isFinite(a.bounds[i * 4])).toBe(true);
      const q = a.rotations.subarray(i * 4, i * 4 + 4);
      expect(Math.hypot(q[0], q[1], q[2], q[3])).toBeCloseTo(1, 5);
    }
  });

  it('도형 몫만큼 메시 모양이 섞이고, 나누면 구와 도형이 빠짐없이 갈린다', () => {
    const field = buildSphereField({ ...fieldSpec(), count: 20000, shapeShare: 0.5 });
    const perKind = new Array(MESH_SHAPE_KINDS.length + 1).fill(0);
    for (const kind of field.kinds) perKind[kind]++;
    expect(perKind[0] / 20000).toBeGreaterThan(0.45);
    expect(perKind[0] / 20000).toBeLessThan(0.55);
    for (let k = 1; k < perKind.length; k++) expect(perKind[k]).toBeGreaterThan(1000);
    const { spheres, shapes } = splitField(field);
    expect(spheres.kinds.length + shapes.kinds.length).toBe(20000);
    expect(spheres.kinds.every((k) => k === 0)).toBe(true);
    expect(shapes.kinds.every((k) => k !== 0)).toBe(true);
  });
});

describe('FlyCamera', () => {
  it('바라보는 방향으로 날아간다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(0, -200); // 위를 본다
    camera.steer(1, 0);
    for (let i = 0; i < 240; i++) camera.fixedStep(1 / 120);
    const [x, y, z] = camera.position;
    expect(y).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
    expect(Math.abs(x)).toBeLessThan(1e-6);
  });

  it('E·Q는 바라보는 방향과 상관없이 곧장 위아래로 난다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(400, 300); // 옆 아래를 본다
    camera.steer(0, 0, 1);
    for (let i = 0; i < 240; i++) camera.fixedStep(1 / 120);
    const [x, y, z] = camera.position;
    expect(y).toBeGreaterThan(0);
    expect(Math.hypot(x, z)).toBeLessThan(1e-9);
    camera.steer(0, 0, -1);
    for (let i = 0; i < 960; i++) camera.fixedStep(1 / 120);
    expect(camera.position[1]).toBeLessThan(0);
  });

  it('Shift면 boost배 빠르게 날고, 여러 방향을 함께 눌러도 빠르기는 같다', () => {
    const fly = (forward: number, strafe: number, rise: number, fast: boolean) => {
      const camera = new FlyCamera([0, 0, 0]);
      camera.steer(forward, strafe, rise, fast);
      for (let i = 0; i < 1200; i++) camera.fixedStep(1 / 120);
      const [x, y, z] = camera.position;
      return Math.hypot(x, y, z);
    };
    expect(fly(1, 0, 0, true) / fly(1, 0, 0, false)).toBeCloseTo(3, 6);
    expect(fly(1, 1, 1, false)).toBeCloseTo(fly(1, 0, 0, false), 6);
  });

  it('위쪽은 시선과 수직이다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(300, 450);
    const view = camera.view(1, 70, 400);
    const look = camera.look;
    const dot = look[0] * view.up[0] + look[1] * view.up[1] + look[2] * view.up[2];
    expect(Math.abs(dot)).toBeLessThan(1e-9);
  });
});

describe('디버그 패널 글', () => {
  it('FPS와 전체·층·모양별 그린 수 / 전체 수를 보인다', async () => {
    const { formatPanel } = await import('./graphics/debugPanel');
    const stats = (visible: number, total: number) => ({ total, visible, cellsInside: 1, cellsPartial: 2, cellsOutside: 3, ranges: 1, milliseconds: 0.5 });
    const text = formatPanel(
      { spheres: stats(100, 1000), shapes: stats(50, 1000), perShape: [{ name: 'cube', drawn: 50, total: 1000 }], culling: true },
      59.94,
      16.68,
      20,
    );
    expect(text).toContain('FPS 59.9');
    expect(text).toMatch(/all\s+150 \/\s+2,000\s+7\.5%/);
    expect(text).toMatch(/sphere\s+100 \/\s+1,000\s+10\.0%/);
    expect(text).toMatch(/cube\s+50 \/\s+1,000/);
    expect(text).toContain('culling ON');
  });
});
