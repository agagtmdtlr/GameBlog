/**
 * 커튼 천 시뮬레이션 (2026-12-13 사용자 요청: 바람에 휘날리게). 자락 한 장을 성긴 격자 점들로 두고 위치 기반 동역학(PBD)으로 푼다:
 * 점마다 중력·바람·제자리로 돌아가려는 약한 힘을 받아 움직인 뒤, 이웃 점 사이 거리(가로·세로, 대각, 한 칸 건너)를 되돌려 천처럼 묶는다.
 * 맨 윗줄은 봉 고리에 걸려 움직이지 않는다. 바람은 천 면에 수직인 몫만 밀고(천에 대한 상대 속도라 저절로 흔들림을 누그러뜨린다),
 * 가로 거리는 늘어나는 것만 강하게 막고 줄어드는 것은 느슨히 두어 바람에 밀린 자리는 천이 모여 주름이 깊어질 수 있다.
 * 시간은 고정 간격(`STEP`)으로 나눠 풀어 화면 빠르기와 상관없이 같게 움직인다. 좌표·단위는 판 좌표(월드 1 = 9cm), 초.
 * 고운 모양(주름)은 이 격자가 아니라 `deskCurtain.ts`가 얹는다: 이 격자의 움직임(제자리에서 옮겨 간 몫)을 고운 격자로 나눠 준다.
 */

/** 고정 시간 간격 (초)과 한 화면에 몰아 푸는 최대 걸음 */
export const STEP = 1 / 60;
const MAX_STEPS = 4;

export const CLOTH = {
  /** 중력 (판 좌표/s², 9.81 m/s² ÷ 0.09 m) */
  gravity: 9.81 / 0.09,
  /** 걸음마다 남기는 속도 몫 (공기 저항) */
  keep: 0.992,
  /** 바람 끌림 (1/s): 천과 바람의 상대 속도에 곱해 면에 수직으로 민다 */
  drag: 1.1,
  /** 제자리로 돌아가려는 힘 (1/s², 가로·옆 방향만): 천의 뻣뻣함과 걸린 모양의 버릇 */
  memory: 1.5,
  /** 거리 되돌림 반복 수와 굳기 (가로가 줄어들 때, 대각, 한 칸 건너 굽힘) */
  iterations: 6,
  slack: 0.12,
  shear: 0.6,
  bend: 0.2,
} as const;

export interface ClothOptions {
  /** 칸 수 (가로 s, 세로 t: 0 아랫단 ~ 1 봉) */
  readonly columns: number;
  readonly rows: number;
  /** 바람 없는 자리 (s, t → x, y, z) */
  rest(s: number, t: number): readonly [number, number, number];
  /** 점이 넘지 못하는 x 범위 (y, z에 따라 벽·창턱): [가장 뒤, 가장 앞] */
  bounds(y: number, z: number): readonly [number, number];
}

/** 바람: 점 자리(y, z)와 시각으로 바람 속도를 `out`에 채운다 (판 좌표/s) */
export type WindField = (y: number, z: number, seconds: number, out: [number, number, number]) => void;

export interface Cloth {
  readonly columns: number;
  readonly rows: number;
  /** 지금 자리와 바람 없는 자리 (점 k = j × (columns + 1) + i) */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly restX: Float32Array;
  readonly restY: Float32Array;
  readonly restZ: Float32Array;
  /** 시각(초)까지 푼다. 처음 부르거나 시각이 크게 건너뛰면(탭을 다시 연 때) 한 걸음만 간다 */
  advance(seconds: number, wind: WindField): void;
  /** 가로 이웃 사이가 제 길이에 대해 줄어든 몫 (점마다, 1 그대로 · 1보다 크면 모였다) */
  gather(out: Float32Array): void;
}

export function createCloth(options: ClothOptions): Cloth {
  const { columns, rows } = options;
  const stride = columns + 1;
  const count = stride * (rows + 1);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const restX = new Float32Array(count);
  const restY = new Float32Array(count);
  const restZ = new Float32Array(count);
  const prevX = new Float32Array(count);
  const prevY = new Float32Array(count);
  const prevZ = new Float32Array(count);
  const minX = new Float32Array(count);
  const maxX = new Float32Array(count);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const k = j * stride + i;
      const [px, py, pz] = options.rest(i / columns, j / rows);
      restX[k] = x[k] = prevX[k] = px;
      restY[k] = y[k] = prevY[k] = py;
      restZ[k] = z[k] = prevZ[k] = pz;
      const [lo, hi] = options.bounds(py, pz);
      minX[k] = lo;
      maxX[k] = hi;
    }
  }
  // 맨 윗줄(봉)은 걸려 있다
  const free = new Uint8Array(count);
  for (let k = 0; k < rows * stride; k++) free[k] = 1;

  // 거리 묶음: 두 점, 제 길이, 굳기, 줄어듦도 막는지
  const pairs: number[] = [];
  const lengths: number[] = [];
  const stiffness: number[] = [];
  const link = (a: number, b: number, k: number) => {
    pairs.push(a, b);
    lengths.push(Math.hypot(restX[b] - restX[a], restY[b] - restY[a], restZ[b] - restZ[a]));
    stiffness.push(k);
  };
  /** 가로 묶음은 늘어남만 단단히 막는다 (굳기 음수 = 줄어들 때는 `slack`) */
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const k = j * stride + i;
      if (i < columns) link(k, k + 1, -1);
      if (j < rows) link(k, k + stride, 1);
      if (i < columns && j < rows) {
        link(k, k + stride + 1, CLOTH.shear);
        link(k + 1, k + stride, CLOTH.shear);
      }
      if (i + 2 <= columns) link(k, k + 2, CLOTH.bend);
      if (j + 2 <= rows) link(k, k + 2 * stride, CLOTH.bend);
    }
  }
  // 봉에 걸린 점까지의 끈: 같은 세로줄 봉 점에서 제 길이보다 멀어지지 못한다 (긴 천이 제 무게에 늘어나지 않게, 거리 되돌림만으로는 무르다)
  const anchorLength = new Float32Array(count);
  for (let k = 0; k < rows * stride; k++) {
    let length = 0;
    for (let m = k; m < rows * stride; m += stride) length += Math.hypot(restX[m + stride] - restX[m], restY[m + stride] - restY[m], restZ[m + stride] - restZ[m]);
    anchorLength[k] = length;
  }
  const pairA = Int32Array.from(pairs.filter((_, n) => n % 2 === 0));
  const pairB = Int32Array.from(pairs.filter((_, n) => n % 2 === 1));
  const pairLength = Float32Array.from(lengths);
  const pairStiffness = Float32Array.from(stiffness);

  // 법선 (바람이 미는 방향): 격자 이웃 차분
  const nx = new Float32Array(count);
  const ny = new Float32Array(count);
  const nz = new Float32Array(count);
  const normals = () => {
    for (let j = 0; j <= rows; j++) {
      const j0 = Math.max(j - 1, 0) * stride;
      const j1 = Math.min(j + 1, rows) * stride;
      for (let i = 0; i <= columns; i++) {
        const i0 = Math.max(i - 1, 0);
        const i1 = Math.min(i + 1, columns);
        const r = j * stride + i1;
        const l = j * stride + i0;
        const u = j1 + i;
        const d = j0 + i;
        const sx = x[r] - x[l];
        const sy = y[r] - y[l];
        const sz = z[r] - z[l];
        const tx = x[u] - x[d];
        const ty = y[u] - y[d];
        const tz = z[u] - z[d];
        const ax = sy * tz - sz * ty;
        const ay = sz * tx - sx * tz;
        const az = sx * ty - sy * tx;
        const len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
        const k = j * stride + i;
        nx[k] = ax / len;
        ny[k] = ay / len;
        nz[k] = az / len;
      }
    }
  };

  const air: [number, number, number] = [0, 0, 0];
  const dt2 = STEP * STEP;
  const step = (seconds: number, wind: WindField) => {
    normals();
    for (let k = 0; k < count; k++) {
      if (!free[k]) continue;
      const vx = (x[k] - prevX[k]) * CLOTH.keep;
      const vy = (y[k] - prevY[k]) * CLOTH.keep;
      const vz = (z[k] - prevZ[k]) * CLOTH.keep;
      wind(y[k], z[k], seconds, air);
      // 바람과 천의 상대 속도 중 면에 수직인 몫
      const rx = air[0] - vx / STEP;
      const ry = air[1] - vy / STEP;
      const rz = air[2] - vz / STEP;
      const push = CLOTH.drag * (rx * nx[k] + ry * ny[k] + rz * nz[k]);
      const ax = push * nx[k] - CLOTH.memory * (x[k] - restX[k]);
      const ay = push * ny[k] - CLOTH.memory * (y[k] - restY[k]);
      const az = push * nz[k] - CLOTH.gravity;
      prevX[k] = x[k];
      prevY[k] = y[k];
      prevZ[k] = z[k];
      x[k] += vx + ax * dt2;
      y[k] += vy + ay * dt2;
      z[k] += vz + az * dt2;
    }
    const n = pairA.length;
    for (let it = 0; it < CLOTH.iterations; it++) {
      for (let p = 0; p < n; p++) {
        const a = pairA[p];
        const b = pairB[p];
        const dx = x[b] - x[a];
        const dy = y[b] - y[a];
        const dz = z[b] - z[a];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-6) continue;
        const rest = pairLength[p];
        let k = pairStiffness[p];
        if (k < 0) k = d > rest ? 1 : CLOTH.slack;
        const wa = free[a];
        const wb = free[b];
        const w = wa + wb;
        if (!w) continue;
        const c = ((d - rest) / d) * k;
        const ca = (c * wa) / w;
        const cb = (c * wb) / w;
        x[a] += dx * ca;
        y[a] += dy * ca;
        z[a] += dz * ca;
        x[b] -= dx * cb;
        y[b] -= dy * cb;
        z[b] -= dz * cb;
      }
      // 봉 끈, 그리고 벽·창턱 뒤로, 방 쪽으로 너무 멀리 가지 않는다
      for (let k = 0; k < count; k++) {
        if (free[k]) {
          const top = rows * stride + (k % stride);
          const dx = x[k] - x[top];
          const dy = y[k] - y[top];
          const dz = z[k] - z[top];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > anchorLength[k]) {
            const f = anchorLength[k] / d;
            x[k] = x[top] + dx * f;
            y[k] = y[top] + dy * f;
            z[k] = z[top] + dz * f;
          }
        }
        if (x[k] < minX[k]) x[k] = minX[k];
        else if (x[k] > maxX[k]) x[k] = maxX[k];
      }
    }
  };

  let last = Number.NaN;
  let time = 0;
  let pending = 0;
  return {
    columns,
    rows,
    x,
    y,
    z,
    restX,
    restY,
    restZ,
    advance(seconds, wind) {
      const dt = seconds - last;
      last = seconds;
      if (!(dt > 0) || dt > 0.25) {
        // 처음이거나 오래 멈췄다 돌아온 때: 밀린 시간을 따라잡지 않는다
        if (Number.isNaN(dt) || dt > 0.25) {
          time = seconds;
          pending = 0;
          step(time, wind);
        }
        return;
      }
      pending += dt;
      let steps = 0;
      while (pending >= STEP && steps < MAX_STEPS) {
        pending -= STEP;
        time += STEP;
        step(time, wind);
        steps++;
      }
      if (steps === MAX_STEPS) pending = 0;
    },
    gather(out) {
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= columns; i++) {
          const k = j * stride + i;
          const a = j * stride + Math.max(i - 1, 0);
          const b = j * stride + Math.min(i + 1, columns);
          const now = Math.hypot(x[b] - x[a], y[b] - y[a], z[b] - z[a]);
          const was = Math.hypot(restX[b] - restX[a], restY[b] - restY[a], restZ[b] - restZ[a]);
          out[k] = now > 1e-6 ? was / now : 1;
        }
      }
    },
  };
}
