import { describe, expect, it } from 'vitest';
import { bindCloth, createCloth, createMeshCloth, flutter, gust, type WindField } from '.';

/** 앞(+x)으로 미는 바람 */
const push = (speed: number): WindField => (_x, _y, _z, _seconds, out) => {
  out[0] = speed;
  out[1] = 0;
  out[2] = 0;
};

/** 폭 1, 높이 1 (미터)인 평평한 천 */
function sheet(options: Partial<Parameters<typeof createCloth>[0]> = {}) {
  return createCloth({ columns: 4, rows: 4, metersPerUnit: 1, rest: (s, t) => [0, s, t], ...options });
}

describe('천 시뮬레이션', () => {
  it('바람이 없으면 제자리에 있고, 걸린 맨 윗줄은 바람에도 움직이지 않는다', () => {
    const still = sheet();
    for (let f = 0; f <= 120; f++) still.advance(f / 60, push(0));
    for (let k = 0; k < still.x.length; k++) expect(Math.abs(still.x[k] - still.restX[k])).toBeLessThan(1e-3);

    const windy = sheet();
    for (let f = 0; f <= 120; f++) windy.advance(f / 60, push(3));
    const top = 4 * 5;
    for (let i = 0; i <= 4; i++) expect(windy.x[top + i]).toBe(windy.restX[top + i]);
    // 아랫단은 앞으로 밀린다
    expect(windy.x[2]).toBeGreaterThan(0.01);
  });

  it('앞뒤 한계와 바닥을 넘지 않는다', () => {
    const cloth = sheet({ bounds: () => [-0.05, 0.1], floor: 0.02 });
    for (let f = 0; f <= 300; f++) {
      cloth.advance(f / 60, push(f < 150 ? 8 : -8));
      for (let k = 0; k < cloth.x.length; k++) {
        expect(cloth.x[k]).toBeGreaterThanOrEqual(-0.05 - 1e-6);
        expect(cloth.x[k]).toBeLessThanOrEqual(0.1 + 1e-6);
        expect(cloth.z[k]).toBeGreaterThanOrEqual(0.02 - 1e-6);
      }
    }
  });

  it('쓰지 않는 격자 점은 움직이지 않고, 묶은 고운 점은 그 귀퉁이를 빼고 따른다', () => {
    const cloth = sheet({ active: (i) => i < 4 });
    for (let f = 0; f <= 60; f++) cloth.advance(f / 60, push(3));
    for (let j = 0; j <= 4; j++) expect(cloth.x[j * 5 + 4]).toBe(cloth.restX[j * 5 + 4]);
    // 쓰지 않는 귀퉁이(i = 4)에 걸친 점은 i = 3 쪽만 따른다
    const binding = bindCloth(cloth, [3.5], [0]);
    binding.update();
    expect(binding.dx[0]).toBeCloseTo(cloth.x[3] - cloth.restX[3], 9);
  });

  it('바람 세기는 0~1, 펄럭임은 1 둘레다', () => {
    for (let t = 0; t < 60; t += 0.7) {
      expect(gust(t, 0.45)).toBeGreaterThanOrEqual(0);
      expect(gust(t, 0.45)).toBeLessThanOrEqual(1);
      expect(Math.abs(flutter(0.3, 0.2, t, 1, 0.45) - 1)).toBeLessThanOrEqual(0.45 + 1e-9);
    }
  });
});

describe('메시 천', () => {
  /** 폭 1m, 높이 1.2m 메시 (앞뒤 주름이 있다) */
  function mesh() {
    const n = 40 * 30;
    const p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const y = (k % 40) / 39;
      const z = (Math.floor(k / 40) / 29) * 1.2;
      p[k * 3] = 0.03 * Math.sin(y * 20);
      p[k * 3 + 1] = y;
      p[k * 3 + 2] = z;
    }
    return p;
  }

  it('바람에 앞으로 흔들리되 맨 위는 걸려 있고 한계 안에 있다', () => {
    const rest = mesh();
    const positions = Float32Array.from(rest);
    const normals = new Float32Array(rest.length);
    const source = new Float32Array(rest.length);
    for (let k = 0; k < source.length; k += 3) source[k] = 1;
    const sim = createMeshCloth({ positions: rest, spacing: 0.2, metersPerUnit: 1, back: 0.1, reach: 0.3, physics: { iterations: 5 }, step: 1 / 30 });
    expect(sim.moving).toBe(rest.length / 3);
    let stepped = 0;
    for (let f = 0; f <= 240; f++) if (sim.update(f / 60, push(4), positions, { source, target: normals })) stepped++;
    expect(stepped).toBeGreaterThan(100);
    expect(stepped).toBeLessThan(140);
    let topMoved = 0;
    let bottomMoved = 0;
    for (let k = 0; k < rest.length; k += 3) {
      const d = positions[k] - rest[k];
      expect(d).toBeLessThan(0.3 + 0.05);
      if (rest[k + 2] > 1.199) topMoved = Math.max(topMoved, Math.abs(d));
      if (rest[k + 2] < 0.05) bottomMoved = Math.max(bottomMoved, d);
      expect(Math.hypot(normals[k], normals[k + 1], normals[k + 2])).toBeCloseTo(1, 3);
    }
    expect(topMoved).toBeLessThan(0.01);
    expect(bottomMoved).toBeGreaterThan(0.02);
  });

  it('`front`를 주면 앞쪽 점만 움직인다', () => {
    const rest = mesh();
    // 뒤쪽 꼬리: 절반을 0.5m 뒤로
    for (let k = 0; k < rest.length; k += 6) rest[k] -= 0.5;
    const positions = Float32Array.from(rest);
    const sim = createMeshCloth({ positions: rest, spacing: 0.2, metersPerUnit: 1, front: 0.1, back: 0.05, reach: 0.3 });
    expect(sim.moving).toBe(rest.length / 6);
    for (let f = 0; f <= 120; f++) sim.update(f / 60, push(4), positions);
    for (let k = 0; k < rest.length; k += 6) expect(positions[k]).toBe(rest[k]);
  });
});
