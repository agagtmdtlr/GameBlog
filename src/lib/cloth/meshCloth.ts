import { type Cloth, type ClothPhysics, type WindField, createCloth } from './cloth';
import { type ClothBinding, bindCloth } from './drape';

/**
 * 이미 모양이 있는 천 메시(모델에 든 커튼·걸린 천)에 천 시뮬레이션을 붙인다 (docs/lib/cloth.md "규약").
 * 메시 점을 천 틀(x 앞, y 폭, z 위)로 옮겨 넘기면, 앞에서 본 (y, z) 면에 성긴 격자를 깔고 점이 닿는 칸만 쓴다:
 * 칸 점의 바람 없는 자리는 (y, z)는 격자 그대로, x는 둘레 메시 점의 무게 평균이다 (천을 앞에서 본 높이 그림으로 본다).
 * 맨 위 띠(`pinBand`) 안의 쓰는 점은 걸려 있다. 메시 점은 격자가 옮겨 간 몫을 쌍선형으로 받고, 둘레 격자 면에서 앞뒤로 떨어진 몫(모델의 주름)은
 * 천이 모이면 깊어진다. 법선은 격자 면이 돈 만큼 돌린다. 앞에서 볼 때 겹치는 부분(난간 위로 넘어간 자락 뒤쪽)은 `front`로 빼면 움직이지 않는다.
 * DOM과 three.js를 쓰지 않는다.
 */
export interface MeshClothOptions {
  /** 메시 점 자리 (천 틀, xyz 셋씩) */
  readonly positions: ArrayLike<number>;
  /** 격자 칸 크기 (천 틀 단위) */
  readonly spacing: number;
  readonly metersPerUnit: number;
  /** 맨 위에서 이만큼 안의 격자 점은 걸려 있다 (천 틀 단위). 없으면 맨 윗줄만 */
  readonly pinBand?: number;
  /** 가장 앞 점에서 이만큼 뒤까지만 움직이는 천으로 본다 (없으면 모두) */
  readonly front?: number;
  /** 바람 없는 자리에서 뒤로 (벽·난간 쪽), 앞으로 나갈 수 있는 거리 */
  readonly back: number;
  readonly reach: number;
  /** 바닥 높이 (없으면 막지 않는다) */
  readonly floor?: number;
  /** 천이 모이거나 펴질 때 주름 깊이가 따라 바뀌는 몫 (0이면 그대로) */
  readonly gather?: number;
  readonly physics?: Partial<ClothPhysics>;
  /** 한 걸음 시간 (초, `ClothOptions.step`) */
  readonly step?: number;
}

export interface MeshCloth {
  readonly cloth: Cloth;
  readonly binding: ClothBinding;
  /** 움직이는 메시 점 수 (나머지는 제자리) */
  readonly moving: number;
  /**
   * 시각(초)까지 풀어 `positions`(천 틀, 바람 없는 자리에서 시작한 배열을 그대로 고친다)와,
   * `normals`가 있으면 원래 법선 `source`를 돌린 값을 `target`에 쓴다. 이번에 걸음을 가지 않았으면 아무것도 고치지 않고 거짓을 돌려준다.
   */
  update(seconds: number, wind: WindField, positions: Float32Array, normals?: { source: ArrayLike<number>; target: Float32Array }): boolean;
}

export function createMeshCloth(options: MeshClothOptions): MeshCloth {
  const p = options.positions;
  const count = p.length / 3;
  let maxX = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < count; k++) maxX = Math.max(maxX, p[k * 3]);
  const frontLimit = options.front === undefined ? Number.NEGATIVE_INFINITY : maxX - options.front;
  // 움직이는 점: 앞쪽에 있는 점
  const moving: number[] = [];
  let y0 = Number.POSITIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  let z0 = Number.POSITIVE_INFINITY;
  let z1 = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < count; k++) {
    if (p[k * 3] < frontLimit) continue;
    moving.push(k);
    y0 = Math.min(y0, p[k * 3 + 1]);
    y1 = Math.max(y1, p[k * 3 + 1]);
    z0 = Math.min(z0, p[k * 3 + 2]);
    z1 = Math.max(z1, p[k * 3 + 2]);
  }
  const columns = Math.max(2, Math.round((y1 - y0) / options.spacing));
  const rows = Math.max(2, Math.round((z1 - z0) / options.spacing));
  const stride = columns + 1;
  const nodes = stride * (rows + 1);
  const u = new Float64Array(moving.length);
  const v = new Float64Array(moving.length);
  // 격자 점마다 둘레 메시 점의 앞뒤 자리 무게 평균
  const weight = new Float64Array(nodes);
  const depth = new Float64Array(nodes);
  moving.forEach((k, m) => {
    u[m] = ((p[k * 3 + 1] - y0) / (y1 - y0 || 1)) * columns;
    v[m] = ((p[k * 3 + 2] - z0) / (z1 - z0 || 1)) * rows;
    const i0 = Math.min(Math.floor(u[m]), columns - 1);
    const j0 = Math.min(Math.floor(v[m]), rows - 1);
    const fu = u[m] - i0;
    const fv = v[m] - j0;
    const a = j0 * stride + i0;
    const corners: [number, number][] = [
      [a, (1 - fu) * (1 - fv)],
      [a + 1, fu * (1 - fv)],
      [a + stride, (1 - fu) * fv],
      [a + stride + 1, fu * fv],
    ];
    for (const [node, w] of corners) {
      weight[node] += w;
      depth[node] += w * p[k * 3];
    }
  });
  const used = (i: number, j: number) => weight[j * stride + i] > 1e-4;
  const at = (i: number, j: number) => (used(i, j) ? depth[j * stride + i] / weight[j * stride + i] : maxX);
  const pinBand = options.pinBand ?? options.spacing * 0.5;
  const cloth = createCloth({
    columns,
    rows,
    metersPerUnit: options.metersPerUnit,
    rest: (s, t) => {
      const i = Math.round(s * columns);
      const j = Math.round(t * rows);
      return [at(i, j), y0 + s * (y1 - y0), z0 + t * (z1 - z0)];
    },
    active: used,
    pinned: (_i, j) => z0 + (j / rows) * (z1 - z0) >= z1 - pinBand,
    bounds: (x) => [x - options.back, x + options.reach],
    floor: options.floor,
    physics: options.physics,
    step: options.step,
  });
  const binding = bindCloth(cloth, u, v);
  // 메시 점이 둘레 격자 면에서 앞뒤로 떨어진 몫 (모델의 주름)
  const fold = new Float64Array(moving.length);
  const restP = Float32Array.from(p);
  moving.forEach((k, m) => (fold[m] = p[k * 3] - binding.restX[m]));
  const turnedSource = new Float32Array(moving.length * 3);
  const turned = new Float32Array(moving.length * 3);
  const gatherStrength = options.gather ?? 0;

  return {
    cloth,
    binding,
    moving: moving.length,
    update(seconds, wind, positions, normals) {
      if (!cloth.advance(seconds, wind)) return false;
      binding.update();
      const { dx, dy, dz, gather } = binding;
      for (let m = 0; m < moving.length; m++) {
        const k = moving[m];
        const deepen = gatherStrength ? Math.min(1.5, Math.max(0.7, 1 + gatherStrength * (gather[m] - 1))) : 1;
        positions[k * 3] = restP[k * 3] + dx[m] + fold[m] * (deepen - 1);
        positions[k * 3 + 1] = restP[k * 3 + 1] + dy[m];
        positions[k * 3 + 2] = restP[k * 3 + 2] + dz[m];
      }
      if (!normals) return true;
      cloth.computeNormals();
      const { source, target } = normals;
      for (let m = 0; m < moving.length; m++) {
        const k = moving[m];
        turnedSource[m * 3] = source[k * 3];
        turnedSource[m * 3 + 1] = source[k * 3 + 1];
        turnedSource[m * 3 + 2] = source[k * 3 + 2];
      }
      binding.turnNormals(turnedSource, turned);
      for (let m = 0; m < moving.length; m++) {
        const k = moving[m];
        target[k * 3] = turned[m * 3];
        target[k * 3 + 1] = turned[m * 3 + 1];
        target[k * 3 + 2] = turned[m * 3 + 2];
      }
      return true;
    },
  };
}
