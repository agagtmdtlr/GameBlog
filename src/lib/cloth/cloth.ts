/**
 * 천 시뮬레이션 (docs/lib/cloth.md). 천 한 장을 성긴 격자 점들로 두고 위치 기반 동역학(PBD)으로 푼다:
 * 점마다 중력·바람·제자리로 돌아가려는 약한 힘을 받아 움직인 뒤, 이웃 점 사이 거리(가로·세로, 대각, 한 칸 건너)를 되돌려 천처럼 묶는다.
 * 걸린 점(기본은 맨 윗줄)은 움직이지 않는다. 바람은 천 면에 수직인 몫만 밀고(천에 대한 상대 속도라 저절로 흔들림을 누그러뜨린다),
 * 가로 거리는 늘어나는 것만 강하게 막고 줄어드는 것은 느슨히 두어 바람에 밀린 자리는 천이 모여 주름이 깊어질 수 있다.
 * 시간은 고정 간격(`CLOTH_STEP`)으로 나눠 풀어 화면 빠르기와 상관없이 같게 움직인다.
 *
 * 좌표는 천의 틀: x는 천 면에 수직(앞쪽), y는 천 폭, z는 위다. 단위는 부르는 쪽이 정하고 `metersPerUnit`으로 알린다 (중력에 쓴다).
 * 격자 점 k = j × (columns + 1) + i (i 가로, j 세로: 0 아랫단 ~ rows 맨 위).
 * 고운 모양(주름)은 이 격자가 아니라 부르는 쪽 메시가 얹는다: `drape.ts`의 `bindCloth`가 격자의 움직임을 고운 점들로 나눠 준다.
 * DOM과 three.js를 쓰지 않는다.
 */

/** 고정 시간 간격 (초)과 한 화면에 몰아 푸는 최대 걸음 */
export const CLOTH_STEP = 1 / 60;
const MAX_STEPS = 4;

/** 천의 물성. 단위가 있는 값은 천 틀의 단위(`metersPerUnit`)를 따른다 */
export interface ClothPhysics {
  /** 걸음마다 남기는 속도 몫 (공기 저항) */
  readonly keep: number;
  /** 바람 끌림 (1/s): 천과 바람의 상대 속도에 곱해 면에 수직으로 민다 */
  readonly drag: number;
  /** 제자리로 돌아가려는 힘 (1/s², 앞뒤·옆 방향): 천의 뻣뻣함과 걸린 모양의 버릇 */
  readonly memory: number;
  /** 위아래로 제자리에 돌아가려는 힘 (1/s²). 아래가 걸리지 않고 옆으로만 걸린 천(늘어진 장식천)의 처짐을 막는다 */
  readonly memoryUp: number;
  /** 거리 되돌림 반복 수와 굳기 (가로가 줄어들 때, 대각, 한 칸 건너 굽힘) */
  readonly iterations: number;
  readonly slack: number;
  readonly shear: number;
  readonly bend: number;
}

/** 기본 물성 (메인 페이지 커튼에 맞춘 값) */
export const CLOTH_PHYSICS: ClothPhysics = {
  keep: 0.992,
  drag: 1.1,
  memory: 1.5,
  memoryUp: 0,
  iterations: 6,
  slack: 0.12,
  shear: 0.6,
  bend: 0.2,
};

export interface ClothOptions {
  /** 칸 수 (가로 i, 세로 j: 0 아랫단 ~ rows 맨 위) */
  readonly columns: number;
  readonly rows: number;
  /** 천 틀 단위 하나의 길이 (미터). 중력(9.81 m/s²)을 이 단위로 바꾼다 */
  readonly metersPerUnit: number;
  /** 바람 없는 자리 (가로 몫 s, 세로 몫 t: 0 ~ 1 → x, y, z) */
  rest(s: number, t: number): readonly [number, number, number];
  /** 쓰는 점 (없으면 모두). 쓰지 않는 점은 움직이지 않고 묶음에서 빠진다: 천 모양이 네모가 아닐 때 */
  active?(i: number, j: number): boolean;
  /** 걸린 점 (없으면 맨 윗줄). 걸린 점에 이어지지 않은 쓰는 점은 걸린 점으로 본다 */
  pinned?(i: number, j: number): boolean;
  /** 점이 넘지 못하는 x 범위 (바람 없는 자리에 따라 벽·창턱): [가장 뒤, 가장 앞]. 없으면 막지 않는다 */
  bounds?(x: number, y: number, z: number): readonly [number, number];
  /** 점이 내려가지 못하는 z (바닥). 없으면 막지 않는다 */
  readonly floor?: number;
  /** 기본 물성(`CLOTH_PHYSICS`)에서 바꿀 값 */
  readonly physics?: Partial<ClothPhysics>;
  /** 한 걸음 시간 (초, 없으면 `CLOTH_STEP`). 천이 많은 씬은 1/30로 줄여 값을 아낀다 */
  readonly step?: number;
}

/** 바람: 점 자리와 시각으로 바람 속도를 `out`에 채운다 (천 틀 단위/s) */
export type WindField = (x: number, y: number, z: number, seconds: number, out: [number, number, number]) => void;

export interface Cloth {
  readonly columns: number;
  readonly rows: number;
  /** 지금 자리와 바람 없는 자리 */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly restX: Float32Array;
  readonly restY: Float32Array;
  readonly restZ: Float32Array;
  /** 쓰는 점 1, 아닌 점 0 */
  readonly active: Uint8Array;
  /** 면 법선: 지금(`computeNormals`를 부른 때)과 바람 없는 때. 쓰지 않는 점은 이웃 없이 구해 뜻이 없다 */
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  readonly nz: Float32Array;
  readonly restNx: Float32Array;
  readonly restNy: Float32Array;
  readonly restNz: Float32Array;
  /** 시각(초)까지 푼다. 처음 부르거나 시각이 크게 건너뛰면(탭을 다시 연 때) 한 걸음만 간다. 간 걸음 수를 돌려준다 */
  advance(seconds: number, wind: WindField): number;
  /** 지금 자리로 법선(`nx`·`ny`·`nz`)을 다시 구한다. 걸음마다 바람을 받기 전에도 구한다 */
  computeNormals(): void;
  /** 가로 이웃 사이가 제 길이에 대해 줄어든 몫 (점마다, 1 그대로 · 1보다 크면 모였다) */
  gather(out: Float32Array): void;
}

export function createCloth(options: ClothOptions): Cloth {
  const { columns, rows } = options;
  const physics: ClothPhysics = { ...CLOTH_PHYSICS, ...options.physics };
  const gravity = 9.81 / options.metersPerUnit;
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
  const minX = new Float32Array(count).fill(Number.NEGATIVE_INFINITY);
  const maxX = new Float32Array(count).fill(Number.POSITIVE_INFINITY);
  const active = new Uint8Array(count);
  const free = new Uint8Array(count);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const k = j * stride + i;
      const [px, py, pz] = options.rest(i / columns, j / rows);
      restX[k] = x[k] = prevX[k] = px;
      restY[k] = y[k] = prevY[k] = py;
      restZ[k] = z[k] = prevZ[k] = pz;
      if (options.bounds) {
        const [lo, hi] = options.bounds(px, py, pz);
        minX[k] = lo;
        maxX[k] = hi;
      }
      active[k] = !options.active || options.active(i, j) ? 1 : 0;
      const pinned = options.pinned ? options.pinned(i, j) : j === rows;
      free[k] = active[k] && !pinned ? 1 : 0;
    }
  }

  // 거리 묶음: 두 점, 제 길이, 굳기 (음수 = 늘어남만 단단히 막고 줄어들 때는 `slack`)
  const pairs: number[] = [];
  const lengths: number[] = [];
  const stiffness: number[] = [];
  const link = (a: number, b: number, k: number) => {
    if (!active[a] || !active[b]) return;
    pairs.push(a, b);
    lengths.push(Math.hypot(restX[b] - restX[a], restY[b] - restY[a], restZ[b] - restZ[a]));
    stiffness.push(k);
  };
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const k = j * stride + i;
      if (i < columns) link(k, k + 1, -1);
      if (j < rows) link(k, k + stride, 1);
      if (i < columns && j < rows) {
        link(k, k + stride + 1, physics.shear);
        link(k + 1, k + stride, physics.shear);
      }
      if (i + 2 <= columns && active[k + 1]) link(k, k + 2, physics.bend);
      if (j + 2 <= rows && active[k + stride]) link(k, k + 2 * stride, physics.bend);
    }
  }
  const pairA = Int32Array.from(pairs.filter((_, n) => n % 2 === 0));
  const pairB = Int32Array.from(pairs.filter((_, n) => n % 2 === 1));
  const pairLength = Float32Array.from(lengths);
  const pairStiffness = Float32Array.from(stiffness);

  // 걸린 점까지의 끈: 가로·세로 이웃을 따라 가장 가까운 걸린 점에서 그 길을 따라 잰 길이보다 멀어지지 못한다
  // (긴 천이 제 무게에 늘어나지 않게, 거리 되돌림만으로는 무르다). 맨 윗줄이 걸린 네모 천이면 같은 세로줄 맨 위 점이다.
  const { anchor, anchorLength } = tethers();
  function tethers(): { anchor: Int32Array; anchorLength: Float32Array } {
    const toward = new Int32Array(count).fill(-1);
    const distance = new Float64Array(count).fill(Number.POSITIVE_INFINITY);
    const edge = (a: number, b: number) => Math.hypot(restX[b] - restX[a], restY[b] - restY[a], restZ[b] - restZ[a]);
    // 걸린 점에서 퍼져 나가는 가장 짧은 길 (점이 많지 않아 단순한 선택으로 충분하다)
    const done = new Uint8Array(count);
    for (let k = 0; k < count; k++) if (active[k] && !free[k]) distance[k] = 0;
    for (;;) {
      let best = -1;
      for (let k = 0; k < count; k++) if (!done[k] && active[k] && distance[k] < Number.POSITIVE_INFINITY && (best < 0 || distance[k] < distance[best])) best = k;
      if (best < 0) break;
      done[best] = 1;
      const i = best % stride;
      const neighbours = [i > 0 ? best - 1 : -1, i < columns ? best + 1 : -1, best - stride, best + stride];
      for (const n of neighbours) {
        if (n < 0 || n >= count || !active[n] || done[n]) continue;
        const d = distance[best] + edge(best, n);
        if (d < distance[n]) {
          distance[n] = d;
          toward[n] = best;
        }
      }
    }
    const anchor = new Int32Array(count).fill(-1);
    const anchorLength = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      if (!free[k]) continue;
      if (toward[k] < 0) {
        // 걸린 점에 이어지지 않았다: 떨어지지 않게 걸어 둔다
        free[k] = 0;
        continue;
      }
      // 이 점에서 걸린 점 쪽으로 한 칸씩 잰다
      let length = 0;
      let m = k;
      while (free[m] && toward[m] >= 0) {
        length += edge(m, toward[m]);
        m = toward[m];
      }
      anchor[k] = m;
      anchorLength[k] = length;
    }
    return { anchor, anchorLength };
  }

  // 법선 (바람이 미는 방향): 격자 이웃 차분 (쓰지 않는 이웃은 제 점으로 갈음한다)
  const nx = new Float32Array(count);
  const ny = new Float32Array(count);
  const nz = new Float32Array(count);
  const computeNormals = () => {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const k = j * stride + i;
        const r = i < columns && active[k + 1] ? k + 1 : k;
        const l = i > 0 && active[k - 1] ? k - 1 : k;
        const u = j < rows && active[k + stride] ? k + stride : k;
        const d = j > 0 && active[k - stride] ? k - stride : k;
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
        nx[k] = ax / len;
        ny[k] = ay / len;
        nz[k] = az / len;
      }
    }
  };
  computeNormals();
  const restNx = Float32Array.from(nx);
  const restNy = Float32Array.from(ny);
  const restNz = Float32Array.from(nz);

  const { keep, drag, memory, memoryUp, iterations, slack } = physics;
  const floor = options.floor ?? Number.NEGATIVE_INFINITY;
  const air: [number, number, number] = [0, 0, 0];
  const STEP = options.step ?? CLOTH_STEP;
  const dt2 = STEP * STEP;
  const step = (seconds: number, wind: WindField) => {
    computeNormals();
    for (let k = 0; k < count; k++) {
      if (!free[k]) continue;
      const vx = (x[k] - prevX[k]) * keep;
      const vy = (y[k] - prevY[k]) * keep;
      const vz = (z[k] - prevZ[k]) * keep;
      wind(x[k], y[k], z[k], seconds, air);
      // 바람과 천의 상대 속도 중 면에 수직인 몫
      const rx = air[0] - vx / STEP;
      const ry = air[1] - vy / STEP;
      const rz = air[2] - vz / STEP;
      const push = drag * (rx * nx[k] + ry * ny[k] + rz * nz[k]);
      const ax = push * nx[k] - memory * (x[k] - restX[k]);
      const ay = push * ny[k] - memory * (y[k] - restY[k]);
      let az = push * nz[k] - gravity;
      if (memoryUp) az -= memoryUp * (z[k] - restZ[k]);
      prevX[k] = x[k];
      prevY[k] = y[k];
      prevZ[k] = z[k];
      x[k] += vx + ax * dt2;
      y[k] += vy + ay * dt2;
      z[k] += vz + az * dt2;
    }
    const n = pairA.length;
    for (let it = 0; it < iterations; it++) {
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
        if (k < 0) k = d > rest ? 1 : slack;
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
      // 걸린 점까지의 끈, 그리고 벽·창턱 뒤로, 앞으로 너무 멀리, 바닥 밑으로 가지 않는다
      for (let k = 0; k < count; k++) {
        if (!active[k]) continue;
        if (free[k]) {
          const top = anchor[k];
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
        if (z[k] < floor) z[k] = floor;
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
    active,
    nx,
    ny,
    nz,
    restNx,
    restNy,
    restNz,
    computeNormals,
    advance(seconds, wind) {
      const dt = seconds - last;
      last = seconds;
      if (!(dt > 0) || dt > 0.25) {
        // 처음이거나 오래 멈췄다 돌아온 때: 밀린 시간을 따라잡지 않는다
        if (Number.isNaN(dt) || dt > 0.25) {
          time = seconds;
          pending = 0;
          step(time, wind);
          return 1;
        }
        return 0;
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
      return steps;
    },
    gather(out) {
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= columns; i++) {
          const k = j * stride + i;
          const a = i > 0 && active[k - 1] ? k - 1 : k;
          const b = i < columns && active[k + 1] ? k + 1 : k;
          const now = Math.hypot(x[b] - x[a], y[b] - y[a], z[b] - z[a]);
          const was = Math.hypot(restX[b] - restX[a], restY[b] - restY[a], restZ[b] - restZ[a]);
          out[k] = now > 1e-6 ? was / now : 1;
        }
      }
    },
  };
}
