import { describe, expect, it } from 'vitest';
import { BOWL, FISH, FISH_HALF_HEIGHT, FISH_HALF_LENGTH, fishPose, GRAVEL_RELIEF, hitWater, PLANTS, sliceRadius, WATER_RADIUS } from './bowl';
import { OrbitCamera } from './orbit';
import { FISHBOWL_TUNING } from './tuning';

describe('어항 모양', () => {
  it('유리 껍데기 안에 물, 물 위에 입구, 물 아래에 자갈이 놓인다', () => {
    expect(BOWL.inner).toBeLessThan(BOWL.outer);
    expect(BOWL.water).toBeLessThan(BOWL.cut);
    expect(BOWL.cut).toBeLessThan(BOWL.inner);
    expect(BOWL.gravel + GRAVEL_RELIEF).toBeLessThan(BOWL.water);
    expect(BOWL.gravel).toBeGreaterThan(-BOWL.inner);
    expect(BOWL.table).toBe(-BOWL.outer);
    expect(WATER_RADIUS).toBeCloseTo(sliceRadius(BOWL.inner, BOWL.water));
  });

  it('수초는 자갈 위 물속에 선다', () => {
    expect(Math.hypot(PLANTS.x, PLANTS.z) + 0.2).toBeLessThan(sliceRadius(BOWL.inner, BOWL.gravel));
    expect(BOWL.gravel + PLANTS.height).toBeLessThan(BOWL.water);
  });
});

describe('물고기', () => {
  it('헤엄치는 동안 유리·자갈·수면에 닿지 않는다', () => {
    for (let i = 0; i < FISH.length; i++) {
      for (let t = 0; t < 600; t += 0.37) {
        const { position, heading } = fishPose(i, t);
        const [x, y, z] = position;
        expect(Math.hypot(x, y, z) + FISH_HALF_LENGTH, `물고기 ${i}, ${t}초`).toBeLessThan(BOWL.inner);
        expect(y - FISH_HALF_HEIGHT).toBeGreaterThan(BOWL.gravel + GRAVEL_RELIEF);
        expect(y + FISH_HALF_HEIGHT).toBeLessThan(BOWL.water);
        expect(Math.hypot(...heading)).toBeCloseTo(1);
      }
    }
  });

  it('수초 위로 지나간다', () => {
    for (let i = 0; i < FISH.length; i++) {
      for (let t = 0; t < 600; t += 0.37) {
        const y = fishPose(i, t).position[1];
        expect(y - FISH_HALF_HEIGHT).toBeGreaterThan(BOWL.gravel + PLANTS.height);
      }
    }
  });
});

describe('관찰 카메라', () => {
  it('높이와 거리가 범위를 넘지 않아 탁자 아래나 어항 안으로 들어가지 않는다', () => {
    const orbit = new OrbitCamera();
    orbit.drag(0, 100000, 0.016);
    orbit.zoom(0.001);
    expect(orbit.pitch).toBeLessThan(Math.PI / 2);
    let [x, y, z] = orbit.position();
    expect(Math.hypot(x, y, z)).toBeGreaterThan(BOWL.outer);
    orbit.drag(0, -100000, 0.016);
    orbit.zoom(1000);
    [x, y, z] = orbit.position();
    // 탁자 밖에서만 탁자 높이 아래로 내려간다.
    if (y < BOWL.table) expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(3.2);
  });

  it('손을 놓으면 관성이 줄고, 가만두면 저절로 돈다', () => {
    const orbit = new OrbitCamera();
    orbit.drag(-50, 0, 0.016);
    const start = orbit.yaw;
    orbit.update(0.5, false);
    const coasted = orbit.yaw - start;
    expect(coasted).toBeGreaterThan(0);
    const before = orbit.yaw;
    for (let i = 0; i < 600; i++) orbit.update(1 / 60, false);
    expect(orbit.yaw).toBeGreaterThan(before);
  });

  it('화면 가운데 광선은 앞을 본다', () => {
    const orbit = new OrbitCamera();
    const ray = orbit.ray(0, 0, 1.6);
    const { forward } = orbit.basis();
    ray.forEach((value, i) => expect(value).toBeCloseTo(forward[i]));
  });
});

describe('물결', () => {
  it('위에서 수면을 누르면 그 자리, 밖이나 아래에서 누르면 없음', () => {
    expect(hitWater([0, 3, 0], [0, -1, 0])).toEqual({ x: 0, z: 0 });
    expect(hitWater([2, 3, 0], [0, -1, 0])).toBeNull();
    expect(hitWater([0, -0.5, 0], [0, 1, 0])).toBeNull();
  });
});

describe('어항 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(FISHBOWL_TUNING.problems).toEqual([]);
  });
});
