import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial } from 'three';
import { CURTAIN, curtainPanel, gust } from './graphics/deskCurtain';
import { WINDOW } from './graphics/windowLight';

const panels = WINDOW.curtain.panels.map((p, i) => curtainPanel(p.y[0], p.y[1], p.fold, p.depth, i * 7 + 3, i ? CURTAIN.gatheredSway : 1, new MeshBasicMaterial()));
const positions = (i: number) => panels[i].mesh.geometry.attributes.position.array as Float32Array;
const normals = (i: number) => panels[i].mesh.geometry.attributes.normal.array as Float32Array;

/** 판 좌표로 옮긴 자리 (자락은 `WINDOW.curtain.x`에 걸린다) */
function points(i: number): [number, number, number][] {
  const p = positions(i);
  const out: [number, number, number][] = [];
  for (let k = 0; k < p.length; k += 3) out.push([p[k] + WINDOW.curtain.x, p[k + 1], p[k + 2]]);
  return out;
}

describe('창가 커튼', () => {
  it('바람의 세기는 0 ~ 1이다', () => {
    for (let s = 0; s < 120; s += 0.37) {
      expect(gust(s)).toBeGreaterThanOrEqual(0);
      expect(gust(s)).toBeLessThanOrEqual(1);
    }
  });

  for (const time of [null, 3, 7.5, 12]) {
    it(`벽·창턱을 뚫지 않고 봉과 아랫단 사이에 걸린다 (${time === null ? '바람 없음' : `${time}초`})`, () => {
      panels.forEach((panel, i) => {
        if (time !== null) panel.update(time);
        for (const [x, y, z] of points(i)) {
          expect(x).toBeGreaterThan(WINDOW.wallX + 0.05);
          expect(z).toBeLessThanOrEqual(WINDOW.curtain.rodZ + 1e-6);
          expect(z).toBeGreaterThanOrEqual(WINDOW.curtain.hemZ - 1e-6);
          // 창턱 높이 아래, 창턱 앞뒤 범위 안이면 창턱 앞 끝보다 방 쪽이다
          const sillY = y > WINDOW.y[0] - WINDOW.sill.overhang && y < WINDOW.y[1] + WINDOW.sill.overhang;
          if (sillY && z <= WINDOW.z[0] + WINDOW.sill.rise) expect(x).toBeGreaterThan(WINDOW.wallX + WINDOW.sill.reach);
        }
      });
    });
  }

  it('법선은 단위 길이이고 대체로 방 쪽을 본다', () => {
    panels.forEach((panel, i) => {
      panel.update(5);
      const n = normals(i);
      let toRoom = 0;
      for (let k = 0; k < n.length; k += 3) {
        expect(Math.hypot(n[k], n[k + 1], n[k + 2])).toBeCloseTo(1, 4);
        toRoom += n[k];
      }
      expect(toRoom / (n.length / 3)).toBeGreaterThan(0.3);
    });
  });

  it('바람은 아랫단을 방 쪽으로만 민다', () => {
    const still = curtainPanel(-11.8, -5.6, 1.4, 0.32, 3, 1, new MeshBasicMaterial());
    const rest = Float32Array.from(still.mesh.geometry.attributes.position.array);
    // 바람이 가장 센 때를 찾는다
    let strongest = 0;
    for (let s = 0; s < 40; s += 0.1) if (gust(s) > gust(strongest)) strongest = s;
    still.update(strongest);
    const moved = still.mesh.geometry.attributes.position.array;
    const columns = Math.round((6.2 / 1.4) * CURTAIN.foldSegments) + 1;
    // 아랫단 줄의 평균 x가 방 쪽으로 늘었다
    let before = 0;
    let after = 0;
    for (let i = 0; i < columns; i++) {
      before += rest[i * 3];
      after += moved[i * 3];
    }
    expect((after - before) / columns).toBeGreaterThan(CURTAIN.sway.push * 0.5);
    // 봉 줄은 거의 그대로다
    const top = CURTAIN.rows * columns;
    for (let i = 0; i < columns; i++) expect(Math.abs(moved[(top + i) * 3] - rest[(top + i) * 3])).toBeLessThan(1e-3);
  });
});
