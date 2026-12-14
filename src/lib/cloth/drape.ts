import type { Cloth } from './cloth';

/**
 * 성긴 천 시뮬레이션(`cloth.ts`)을 고운 메시에 입힌다 (docs/lib/cloth.md). 고운 점마다 격자 칸 자리(u, v: 격자 칸 단위)를 한 번 정해 두고,
 * `update`가 그 칸 네 귀퉁이 점이 제자리에서 옮겨 간 몫과 천이 모인 몫을 쌍선형으로 나눠 준다.
 * 귀퉁이 가운데 쓰지 않는 점(`cloth.active`)은 빼고 나머지 무게를 1로 맞춘다. 네 귀퉁이가 모두 쓰지 않는 점이면 움직이지 않는다.
 * 고운 점 자리를 실제로 고치는 것(주름 깊이, 창턱 같은 제 모양)은 부르는 쪽이 한다. DOM과 three.js를 쓰지 않는다.
 */
export interface ClothBinding {
  readonly count: number;
  /** 고운 점마다 성긴 천이 제자리에서 옮겨 간 몫 (천 틀 좌표, `update` 뒤 값) */
  readonly dx: Float64Array;
  readonly dy: Float64Array;
  readonly dz: Float64Array;
  /** 고운 점마다 천이 가로로 모인 몫 (1 그대로 · 1보다 크면 모였다, `Cloth.gather`) */
  readonly gather: Float64Array;
  /** 고운 점마다 바람 없는 성긴 천의 자리 (천 틀 좌표) */
  readonly restX: Float64Array;
  readonly restY: Float64Array;
  readonly restZ: Float64Array;
  /** 성긴 천의 지금 모양으로 `dx`·`dy`·`dz`·`gather`를 채운다 */
  update(): void;
  /**
   * 고운 법선 `source`(xyz 셋씩, 천 틀 좌표)를 성긴 천 면이 바람 없는 때에서 지금까지 돈 만큼 돌려 `target`에 쓴다.
   * 성긴 천 법선은 먼저 `cloth.computeNormals()`로 지금 자리에 맞춰 둔다.
   */
  turnNormals(source: ArrayLike<number>, target: Float32Array): void;
}

/** `u`·`v`: 고운 점마다 격자 칸 단위 자리 (0 ~ columns, 0 ~ rows. 벗어나면 끝 칸에 붙인다) */
export function bindCloth(cloth: Cloth, u: ArrayLike<number>, v: ArrayLike<number>): ClothBinding {
  const count = u.length;
  const cs = cloth.columns + 1;
  const { active } = cloth;
  const cell = new Int32Array(count);
  const cellU = new Float32Array(count);
  const cellV = new Float32Array(count);
  /** 고운 점마다 네 귀퉁이 무게 (a, a + 1, a + cs, a + cs + 1). 쓰지 않는 귀퉁이를 빼고 1로 맞췄다 */
  const weight = new Float64Array(count * 4);
  for (let k = 0; k < count; k++) {
    const i0 = Math.max(0, Math.min(Math.floor(u[k]), cloth.columns - 1));
    const j0 = Math.max(0, Math.min(Math.floor(v[k]), cloth.rows - 1));
    const a = j0 * cs + i0;
    cell[k] = a;
    cellU[k] = Math.max(0, Math.min(1, u[k] - i0));
    cellV[k] = Math.max(0, Math.min(1, v[k] - j0));
    const uu = cellU[k];
    const vv = cellV[k];
    const o = k * 4;
    weight[o] = (1 - uu) * (1 - vv);
    weight[o + 1] = uu * (1 - vv);
    weight[o + 2] = (1 - uu) * vv;
    weight[o + 3] = uu * vv;
    if (active[a] && active[a + 1] && active[a + cs] && active[a + cs + 1]) continue;
    weight[o] *= active[a];
    weight[o + 1] *= active[a + 1];
    weight[o + 2] *= active[a + cs];
    weight[o + 3] *= active[a + cs + 1];
    const sum = weight[o] + weight[o + 1] + weight[o + 2] + weight[o + 3];
    for (let n = o; n < o + 4; n++) weight[n] = sum > 1e-9 ? weight[n] / sum : 0;
  }

  const dx = new Float64Array(count);
  const dy = new Float64Array(count);
  const dz = new Float64Array(count);
  const gather = new Float64Array(count);
  const restX = new Float64Array(count);
  const restY = new Float64Array(count);
  const restZ = new Float64Array(count);
  const gathered = new Float32Array(cs * (cloth.rows + 1));
  {
    const { restX: rx, restY: ry, restZ: rz } = cloth;
    for (let k = 0; k < count; k++) {
      const a = cell[k];
      const b = a + 1;
      const d = a + cs;
      const e = d + 1;
      const wa = weight[k * 4];
      const wb = weight[k * 4 + 1];
      const wd = weight[k * 4 + 2];
      const we = weight[k * 4 + 3];
      restX[k] = wa * rx[a] + wb * rx[b] + wd * rx[d] + we * rx[e];
      restY[k] = wa * ry[a] + wb * ry[b] + wd * ry[d] + we * ry[e];
      restZ[k] = wa * rz[a] + wb * rz[b] + wd * rz[d] + we * rz[e];
    }
  }

  return {
    count,
    dx,
    dy,
    dz,
    gather,
    restX,
    restY,
    restZ,
    update() {
      const { x: cx, y: cy, z: cz, restX: rx, restY: ry, restZ: rz } = cloth;
      cloth.gather(gathered);
      for (let k = 0; k < count; k++) {
        const a = cell[k];
        const b = a + 1;
        const d = a + cs;
        const e = d + 1;
        const wa = weight[k * 4];
        const wb = weight[k * 4 + 1];
        const wd = weight[k * 4 + 2];
        const we = weight[k * 4 + 3];
        dx[k] = wa * (cx[a] - rx[a]) + wb * (cx[b] - rx[b]) + wd * (cx[d] - rx[d]) + we * (cx[e] - rx[e]);
        dy[k] = wa * (cy[a] - ry[a]) + wb * (cy[b] - ry[b]) + wd * (cy[d] - ry[d]) + we * (cy[e] - ry[e]);
        dz[k] = wa * (cz[a] - rz[a]) + wb * (cz[b] - rz[b]) + wd * (cz[d] - rz[d]) + we * (cz[e] - rz[e]);
        gather[k] = wa * gathered[a] + wb * gathered[b] + wd * gathered[d] + we * gathered[e];
      }
    },
    turnNormals(source, target) {
      const { nx, ny, nz, restNx, restNy, restNz } = cloth;
      for (let k = 0; k < count; k++) {
        const a = cell[k];
        const b = a + 1;
        const d = a + cs;
        const e = d + 1;
        const wa = weight[k * 4];
        const wb = weight[k * 4 + 1];
        const wd = weight[k * 4 + 2];
        const we = weight[k * 4 + 3];
        // 바람 없는 때와 지금의 성긴 법선 (귀퉁이 법선은 이웃 차분이라 서로 같은 쪽을 본다)
        let px = wa * restNx[a] + wb * restNx[b] + wd * restNx[d] + we * restNx[e];
        let py = wa * restNy[a] + wb * restNy[b] + wd * restNy[d] + we * restNy[e];
        let pz = wa * restNz[a] + wb * restNz[b] + wd * restNz[d] + we * restNz[e];
        let qx = wa * nx[a] + wb * nx[b] + wd * nx[d] + we * nx[e];
        let qy = wa * ny[a] + wb * ny[b] + wd * ny[d] + we * ny[e];
        let qz = wa * nz[a] + wb * nz[b] + wd * nz[d] + we * nz[e];
        const sx = source[k * 3];
        const sy = source[k * 3 + 1];
        const sz = source[k * 3 + 2];
        const lp = Math.sqrt(px * px + py * py + pz * pz);
        const lq = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (lp < 1e-6 || lq < 1e-6) {
          target[k * 3] = sx;
          target[k * 3 + 1] = sy;
          target[k * 3 + 2] = sz;
          continue;
        }
        px /= lp;
        py /= lp;
        pz /= lp;
        qx /= lq;
        qy /= lq;
        qz /= lq;
        // p를 q로 돌리는 가장 짧은 회전 (로드리게스): v' = v c + (axis × v) + axis (axis · v) / (1 + c)
        const cx = py * qz - pz * qy;
        const cy = pz * qx - px * qz;
        const cz = px * qy - py * qx;
        const c = px * qx + py * qy + pz * qz;
        if (c < -0.999) {
          target[k * 3] = sx;
          target[k * 3 + 1] = sy;
          target[k * 3 + 2] = sz;
          continue;
        }
        const f = (cx * sx + cy * sy + cz * sz) / (1 + c);
        target[k * 3] = sx * c + (cy * sz - cz * sy) + cx * f;
        target[k * 3 + 1] = sy * c + (cz * sx - cx * sz) + cy * f;
        target[k * 3 + 2] = sz * c + (cx * sy - cy * sx) + cz * f;
      }
    },
  };
}
