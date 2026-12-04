import { Containment, type Frustum } from './frustum';

/**
 * 많은 구를 격자 칸(chunk)으로 묶어 칸 단위로 시야 절두체 컬링을 한다 (docs/analysis/culling.md).
 *
 * - 만들 때 구를 칸 순서로 다시 늘어놓는다. 같은 칸의 구는 배열에서 이어져 있다 (`order`가 원래 번호).
 * - 컬링은 비어 있지 않은 칸의 경계 상자만 먼저 본다. 칸이 통째로 안이면 그 칸의 구간을 그대로,
 *   걸쳐 있으면 그 칸의 구를 하나씩 보고, 밖이면 건너뛴다.
 * - 결과는 보이는 구의 연속 구간(시작, 개수) 목록이다. 붙은 구간은 하나로 합쳐 복사 횟수를 줄인다.
 *
 * GPU와 DOM에 의존하지 않는다. 그리는 쪽은 결과 구간대로 인스턴스 버퍼를 채워 한 번에 그린다.
 */
export class ChunkGrid {
  /** 정렬한 자리 → 원래 구 번호 */
  readonly order: Uint32Array;
  /** 칸 순서로 정렬한 구 (x, y, z, 반지름) */
  readonly spheres: Float32Array;
  /** 비어 있지 않은 칸 수 */
  readonly cellCount: number;
  /** 칸마다 정렬 배열 안의 시작 자리와 구 수 */
  private readonly cellStart: Uint32Array;
  private readonly cellSize: Uint32Array;
  /** 칸마다 구를 다 감싸는 상자 (최소 xyz, 최대 xyz) */
  private readonly cellBounds: Float32Array;

  /**
   * @param spheres 구마다 (x, y, z, 반지름)
   * @param cellSize 격자 칸 한 변. 칸이 작으면 컬링이 촘촘하고 칸 검사가 늘어난다.
   */
  constructor(spheres: Float32Array, cellSize: number) {
    const count = Math.floor(spheres.length / 4);
    if (!(cellSize > 0)) throw new Error(`칸 크기는 0보다 커야 한다: ${cellSize}`);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = spheres[i * 4], y = spheres[i * 4 + 1], z = spheres[i * 4 + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const dims = (min: number, max: number) => (count === 0 ? 1 : Math.max(1, Math.floor((max - min) / cellSize) + 1));
    const nx = dims(minX, maxX);
    const ny = dims(minY, maxY);
    const nz = dims(minZ, maxZ);
    const cellOf = (i: number) => {
      const cx = Math.min(nx - 1, Math.floor((spheres[i * 4] - minX) / cellSize));
      const cy = Math.min(ny - 1, Math.floor((spheres[i * 4 + 1] - minY) / cellSize));
      const cz = Math.min(nz - 1, Math.floor((spheres[i * 4 + 2] - minZ) / cellSize));
      return (cz * ny + cy) * nx + cx;
    };

    // 칸 번호로 세는 정렬 (counting sort). 칸 번호는 x가 가장 빨리 바뀌므로 x로 붙은 칸의 구간이 이어진다.
    const total = nx * ny * nz;
    const cells = new Uint32Array(count);
    const histogram = new Uint32Array(total + 1);
    for (let i = 0; i < count; i++) {
      const cell = cellOf(i);
      cells[i] = cell;
      histogram[cell + 1]++;
    }
    for (let c = 0; c < total; c++) histogram[c + 1] += histogram[c];
    const cursor = histogram.slice(0, total);
    this.order = new Uint32Array(count);
    this.spheres = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const slot = cursor[cells[i]]++;
      this.order[slot] = i;
      this.spheres.set(spheres.subarray(i * 4, i * 4 + 4), slot * 4);
    }

    let nonEmpty = 0;
    for (let c = 0; c < total; c++) if (histogram[c + 1] > histogram[c]) nonEmpty++;
    this.cellCount = nonEmpty;
    this.cellStart = new Uint32Array(nonEmpty);
    this.cellSize = new Uint32Array(nonEmpty);
    this.cellBounds = new Float32Array(nonEmpty * 6);
    let k = 0;
    for (let c = 0; c < total; c++) {
      const start = histogram[c];
      const end = histogram[c + 1];
      if (end === start) continue;
      this.cellStart[k] = start;
      this.cellSize[k] = end - start;
      const b = this.cellBounds;
      b[k * 6] = b[k * 6 + 1] = b[k * 6 + 2] = Infinity;
      b[k * 6 + 3] = b[k * 6 + 4] = b[k * 6 + 5] = -Infinity;
      for (let s = start; s < end; s++) {
        const r = this.spheres[s * 4 + 3];
        for (let axis = 0; axis < 3; axis++) {
          const v = this.spheres[s * 4 + axis];
          if (v - r < b[k * 6 + axis]) b[k * 6 + axis] = v - r;
          if (v + r > b[k * 6 + 3 + axis]) b[k * 6 + 3 + axis] = v + r;
        }
      }
      k++;
    }
  }

  /** 구 수 */
  get count(): number {
    return this.order.length;
  }

  /** 보이는 구간을 `out`에 채운다. 돌려주는 값은 보이는 구 수다. */
  cull(frustum: Frustum, out: VisibleRanges): number {
    out.reset(this.count);
    const b = this.cellBounds;
    const spheres = this.spheres;
    for (let k = 0; k < this.cellCount; k++) {
      const start = this.cellStart[k];
      const size = this.cellSize[k];
      const result = frustum.containsBox(b[k * 6], b[k * 6 + 1], b[k * 6 + 2], b[k * 6 + 3], b[k * 6 + 4], b[k * 6 + 5]);
      if (result === Containment.Outside) {
        out.cellsOutside++;
      } else if (result === Containment.Inside) {
        out.cellsInside++;
        out.push(start, size);
      } else {
        out.cellsPartial++;
        for (let s = start; s < start + size; s++) {
          if (frustum.intersectsSphere(spheres[s * 4], spheres[s * 4 + 1], spheres[s * 4 + 2], spheres[s * 4 + 3])) {
            out.push(s, 1);
          }
        }
      }
    }
    return out.total;
  }
}

/** `ChunkGrid.cull`의 결과: 정렬 배열 안의 보이는 연속 구간들과 칸 검사 수. 프레임마다 다시 쓴다. */
export class VisibleRanges {
  starts = new Uint32Array(0);
  counts = new Uint32Array(0);
  /** 구간 수 */
  length = 0;
  /** 보이는 구 수 */
  total = 0;
  cellsInside = 0;
  cellsPartial = 0;
  cellsOutside = 0;

  /** 비운다. 구간은 구 수보다 많을 수 없으므로 그만큼 자리를 잡아 둔다. */
  reset(capacity: number): void {
    if (this.starts.length < capacity) {
      this.starts = new Uint32Array(capacity);
      this.counts = new Uint32Array(capacity);
    }
    this.length = 0;
    this.total = 0;
    this.cellsInside = 0;
    this.cellsPartial = 0;
    this.cellsOutside = 0;
  }

  /** 구간을 더한다. 바로 앞 구간에 이어지면 합친다. */
  push(start: number, count: number): void {
    const last = this.length - 1;
    if (last >= 0 && this.starts[last] + this.counts[last] === start) {
      this.counts[last] += count;
    } else {
      this.starts[this.length] = start;
      this.counts[this.length] = count;
      this.length++;
    }
    this.total += count;
  }
}
