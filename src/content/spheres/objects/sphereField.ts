import type { Vec3 } from '../../../lib/math/math';
import { createRandom } from '../../../lib/math/random';
import { materialPicker } from './materials';

/**
 * 들판에 놓이는 모양. `sphere`는 임포스터로 그리고 나머지는 메시를 인스턴싱해 그린다 (`graphics/`).
 * 메시는 모두 감싸는 구의 반지름이 1이 되게 맞춰 두므로, 배치의 반지름이 곧 크기다.
 */
export const SHAPE_KINDS = ['sphere', 'cube', 'torus', 'cone', 'cylinder', 'octahedron', 'torusKnot'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** 구가 아닌 모양 (메시로 그리는 것). 번호는 `SHAPE_KINDS`의 번호 - 1 */
export const MESH_SHAPE_KINDS = SHAPE_KINDS.slice(1) as readonly Exclude<ShapeKind, 'sphere'>[];

/** 배치를 정하는 값 (튜닝 `field` 페이지) */
export interface SphereFieldSpec {
  count: number;
  seed: number;
  /** 놓이는 정육면체의 반 변 (가운데는 원점) */
  halfSize: number;
  clusterCount: number;
  /** 무리에 드는 몫 (0~1). 나머지는 고르게 흩어진다. */
  clusterShare: number;
  /** 무리마다 고르는 표준 편차의 범위 */
  clusterSpread: readonly number[];
  /** 반지름(감싸는 구) 범위. 작은 것이 더 많다. */
  radius: readonly number[];
  /** 구가 아닌 모양의 몫 (0~1). 그 몫을 메시 모양들이 고르게 나눈다. */
  shapeShare: number;
  /** 무리 색 (sRGB 0~1). 무리마다 차례로 돌려 쓴다. */
  palette: readonly Vec3[];
  /** 흩어진 것의 색 (sRGB 0~1) */
  scatterColor: Vec3;
  /** 재질마다 고를 비중 (`FIELD_MATERIALS` 순서). 없으면 모두 툰 */
  materialWeights?: readonly number[];
}

/** 만들어진 배치. 순서는 의미가 없다. */
export interface SphereField {
  /** 개체마다 (x, y, z, 감싸는 구 반지름) */
  bounds: Float32Array;
  /** 개체마다 `SHAPE_KINDS`의 번호 */
  kinds: Uint8Array;
  /** 개체마다 처음 자세 (단위 쿼터니언 x, y, z, w). 구는 쓰지 않는다. */
  rotations: Float32Array;
  /** 개체마다 (r, g, b, 도는 빠르기) 바이트. 색은 sRGB, 도는 빠르기는 0~255가 -최대~+최대 */
  colors: Uint8Array;
  /** 개체마다 재질 번호 (`FIELD_MATERIALS`) */
  materials: Uint8Array;
}

/**
 * 공간에 구와 여러 모양을 흩뿌린다. 대부분은 성운처럼 뭉친 무리(가우스 분포)에 들고, 나머지는 공간 전체에 고르게 흩어진다.
 * 무리마다 팔레트 색 하나를 갖고, 개체마다 밝기를 조금씩 흔든다. 같은 값이면 늘 같은 배치다. GPU와 DOM에 의존하지 않는다.
 */
export function buildSphereField(spec: SphereFieldSpec): SphereField {
  const random = createRandom(spec.seed);
  const count = Math.max(0, Math.floor(spec.count));
  const half = spec.halfSize;
  const [spreadMin, spreadMax] = spec.clusterSpread;
  const [radiusMin, radiusMax] = spec.radius;
  const uniform = () => (random() * 2 - 1) * half;

  const clusters: { center: Vec3; spread: number; color: Vec3 }[] = [];
  for (let c = 0; c < spec.clusterCount; c++) {
    clusters.push({
      center: [uniform() * 0.9, uniform() * 0.9, uniform() * 0.9],
      spread: spreadMin + (spreadMax - spreadMin) * random(),
      color: spec.palette[c % spec.palette.length] ?? spec.scatterColor,
    });
  }

  // 표준 정규 분포 (Box–Muller)
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

  const bounds = new Float32Array(count * 4);
  const kinds = new Uint8Array(count);
  const rotations = new Float32Array(count * 4);
  const colors = new Uint8Array(count * 4);
  const materials = new Uint8Array(count);
  // 재질은 따로 둔 난수 줄기로 고른다: 비중을 바꿔도 자리·모양·색은 그대로다.
  const materialRandom = createRandom(spec.seed ^ 0x5eed);
  const pickMaterial = materialPicker(spec.materialWeights ?? [1]);
  for (let i = 0; i < count; i++) {
    materials[i] = pickMaterial(materialRandom());
    let position: Vec3;
    let color: Vec3;
    if (clusters.length > 0 && random() < spec.clusterShare) {
      const cluster = clusters[Math.floor(random() * clusters.length)];
      const s = cluster.spread;
      position = [
        cluster.center[0] + gaussian() * s,
        cluster.center[1] + gaussian() * s,
        cluster.center[2] + gaussian() * s,
      ];
      color = cluster.color;
    } else {
      position = [uniform(), uniform(), uniform()];
      color = spec.scatterColor;
    }
    const u = random();
    bounds[i * 4] = position[0];
    bounds[i * 4 + 1] = position[1];
    bounds[i * 4 + 2] = position[2];
    bounds[i * 4 + 3] = radiusMin + (radiusMax - radiusMin) * u * u * u;

    kinds[i] = random() < spec.shapeShare ? 1 + Math.floor(random() * MESH_SHAPE_KINDS.length) : 0;

    // 고르게 퍼진 무작위 회전 (Shoemake)
    const a = random();
    const b = random() * 2 * Math.PI;
    const c = random() * 2 * Math.PI;
    const r1 = Math.sqrt(1 - a);
    const r2 = Math.sqrt(a);
    rotations[i * 4] = r1 * Math.sin(b);
    rotations[i * 4 + 1] = r1 * Math.cos(b);
    rotations[i * 4 + 2] = r2 * Math.sin(c);
    rotations[i * 4 + 3] = r2 * Math.cos(c);

    const shade = 0.82 + 0.18 * random();
    colors[i * 4] = Math.round(Math.min(1, color[0] * shade) * 255);
    colors[i * 4 + 1] = Math.round(Math.min(1, color[1] * shade) * 255);
    colors[i * 4 + 2] = Math.round(Math.min(1, color[2] * shade) * 255);
    colors[i * 4 + 3] = Math.floor(random() * 256);
  }
  return { bounds, kinds, rotations, colors, materials };
}

/** 배치에서 `keep`에 드는 개체만 뽑는다 (순서 유지). 구 층과 메시 층에 나눠 줄 때 쓴다. */
export function pickField(field: SphereField, keep: (kind: number) => boolean): SphereField {
  let n = 0;
  for (let i = 0; i < field.kinds.length; i++) if (keep(field.kinds[i])) n++;
  const out: SphereField = {
    bounds: new Float32Array(n * 4),
    kinds: new Uint8Array(n),
    rotations: new Float32Array(n * 4),
    colors: new Uint8Array(n * 4),
    materials: new Uint8Array(n),
  };
  let k = 0;
  for (let i = 0; i < field.kinds.length; i++) {
    if (!keep(field.kinds[i])) continue;
    out.bounds.set(field.bounds.subarray(i * 4, i * 4 + 4), k * 4);
    out.rotations.set(field.rotations.subarray(i * 4, i * 4 + 4), k * 4);
    out.colors.set(field.colors.subarray(i * 4, i * 4 + 4), k * 4);
    out.kinds[k] = field.kinds[i];
    out.materials[k] = field.materials[i];
    k++;
  }
  return out;
}
