import { describe, expect, it } from 'vitest';
import { PhysicsWorld, RAPIER } from '.';

function dropBox(height: number) {
  const physics = new PhysicsWorld();
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5, 10).setTranslation(0, -0.5, 0));
  const box = physics.add(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, height, 0), RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5));
  return { physics, box };
}

describe('Rapier 물리 세계', () => {
  it('떨어진 상자가 땅 위에 멈춘다', () => {
    const { physics, box } = dropBox(3);
    for (let i = 0; i < 240; i++) physics.step(1 / 60);
    expect(physics.pose(box, 1).position[1]).toBeCloseTo(0.5, 1);
    physics.dispose();
    physics.dispose();
  });

  it('보간은 지난 걸음과 이번 걸음 사이에 있다', () => {
    const { physics, box } = dropBox(3);
    for (let i = 0; i < 10; i++) physics.step(1 / 60);
    const before = physics.pose(box, 0).position[1];
    const after = physics.pose(box, 1).position[1];
    const middle = physics.pose(box, 0.5).position[1];
    expect(after).toBeLessThan(before);
    expect(middle).toBeCloseTo((before + after) / 2, 6);
    physics.dispose();
  });

  it('간격을 바꾸면 World.timestep도 바뀐다', () => {
    const { physics } = dropBox(3);
    physics.step(1 / 120);
    expect(physics.world.timestep).toBeCloseTo(1 / 120, 6);
    physics.step(1 / 30);
    expect(physics.world.timestep).toBeCloseTo(1 / 30, 6);
    physics.dispose();
  });

  it('순간 이동 뒤 snap하면 보간이 옛 자리에서 끌려오지 않는다', () => {
    const { physics, box } = dropBox(3);
    physics.step(1 / 60);
    physics.body(box).setTranslation({ x: 5, y: 2, z: 0 }, true);
    physics.snap(box);
    expect(physics.pose(box, 0).position).toEqual(physics.pose(box, 1).position);
    expect(physics.pose(box, 0).position[0]).toBeCloseTo(5, 6);
    physics.dispose();
  });

  it('같은 입력이면 같은 결과다 (한 기기 안의 결정성)', () => {
    const run = () => {
      const { physics, box } = dropBox(4);
      physics.body(box).setAngvel({ x: 1, y: 2, z: 0.5 }, true);
      for (let i = 0; i < 120; i++) physics.step(1 / 60);
      const pose = physics.pose(box, 1);
      physics.dispose();
      return pose;
    };
    expect(run()).toEqual(run());
  });
});
