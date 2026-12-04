import { describe, expect, it } from 'vitest';
import { FlyCamera } from '../common/flyCamera';
import { fieldSpec } from './index';
import { buildSphereField } from './objects/sphereField';
import { SPHERES_TUNING } from './tuning';

describe('구체 들판', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPHERES_TUNING.problems).toEqual([]);
  });

  it('같은 값이면 같은 배치이고, 구는 범위 안 반지름을 갖는다', () => {
    const spec = { ...fieldSpec(), count: 5000 };
    const a = buildSphereField(spec);
    const b = buildSphereField(spec);
    expect(a.spheres).toEqual(b.spheres);
    expect(a.colors).toEqual(b.colors);
    expect(a.spheres.length).toBe(5000 * 4);
    for (let i = 0; i < 5000; i++) {
      const r = a.spheres[i * 4 + 3];
      expect(r).toBeGreaterThanOrEqual(spec.radius[0]);
      expect(r).toBeLessThanOrEqual(spec.radius[1]);
      expect(Number.isFinite(a.spheres[i * 4])).toBe(true);
    }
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

  it('위쪽은 시선과 수직이다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(300, 450);
    const view = camera.view(1, 70, 400);
    const look = camera.look;
    const dot = look[0] * view.up[0] + look[1] * view.up[1] + look[2] * view.up[2];
    expect(Math.abs(dot)).toBeLessThan(1e-9);
  });
});
