import type { Vec3 } from '../../../engine/math';
import { createRandom } from '../../../engine/random';

/** 구 배치를 정하는 값 (튜닝 `field` 페이지) */
export interface SphereFieldSpec {
  count: number;
  seed: number;
  /** 구가 놓이는 정육면체의 반 변 (가운데는 원점) */
  halfSize: number;
  clusterCount: number;
  /** 무리에 드는 구의 몫 (0~1). 나머지는 고르게 흩어진다. */
  clusterShare: number;
  /** 무리마다 고르는 표준 편차의 범위 */
  clusterSpread: readonly number[];
  /** 반지름 범위. 작은 구가 더 많다. */
  radius: readonly number[];
  /** 무리 색 (sRGB 0~1). 무리마다 차례로 돌려 쓴다. */
  palette: readonly Vec3[];
  /** 흩어진 구의 색 (sRGB 0~1) */
  scatterColor: Vec3;
}

/** 만들어진 구들. 순서는 의미가 없다. */
export interface SphereField {
  /** 구마다 (x, y, z, 반지름) */
  spheres: Float32Array;
  /** 구마다 (r, g, b, 255) sRGB 바이트 */
  colors: Uint8Array;
}

/**
 * 공간에 구를 흩뿌린다. 대부분은 성운처럼 뭉친 무리(가우스 분포)에 들고, 나머지는 공간 전체에 고르게 흩어진다.
 * 무리마다 팔레트 색 하나를 갖고, 구마다 밝기를 조금씩 흔든다. 같은 값이면 늘 같은 배치다. GPU와 DOM에 의존하지 않는다.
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

  const spheres = new Float32Array(count * 4);
  const colors = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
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
    spheres[i * 4] = position[0];
    spheres[i * 4 + 1] = position[1];
    spheres[i * 4 + 2] = position[2];
    spheres[i * 4 + 3] = radiusMin + (radiusMax - radiusMin) * u * u * u;
    const shade = 0.82 + 0.18 * random();
    colors[i * 4] = Math.round(Math.min(1, color[0] * shade) * 255);
    colors[i * 4 + 1] = Math.round(Math.min(1, color[1] * shade) * 255);
    colors[i * 4 + 2] = Math.round(Math.min(1, color[2] * shade) * 255);
    colors[i * 4 + 3] = 255;
  }
  return { spheres, colors };
}
