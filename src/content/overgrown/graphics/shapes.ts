import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../../../lib/math/random';
import { groundHeight, ISLAND, islandEdge } from '../objects/terrain';
import type { LogShape, RockShape } from '../placement';

/** 고른 방향의 단위 벡터 */
const randomDirection = (random: () => number): Vector3 => {
  const y = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
};

/** 돌: 공을 여러 평면으로 깎고 모서리만 조금 닳게 한다. 밑동은 y 0보다 조금 아래까지 내려가 땅에 묻힌다 */
export function rockGeometry({ seed, size }: RockShape): BufferGeometry {
  const random = createRandom(seed);
  const planes = Array.from({ length: 11 }, () => ({ n: randomDirection(random), h: 0.62 + random() * 0.3 }));
  // 윗면은 살짝 기운 평평한 면
  planes.push({ n: new Vector3((random() - 0.5) * 0.4, 1, (random() - 0.5) * 0.4).normalize(), h: 0.7 });
  const ball = new IcosahedronGeometry(1, 14);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const geometry = mergeVertices(ball);
  ball.dispose();
  const position = geometry.getAttribute('position');
  const d = new Vector3();
  for (let i = 0; i < position.count; i++) {
    d.fromBufferAttribute(position as never, i).normalize();
    let sum = 1;
    for (const { n, h } of planes) sum += Math.max(0, d.dot(n) / h) ** 70;
    const r = sum ** (-1 / 70) * (1 + 0.012 * Math.sin(d.x * 17 + seed) * Math.sin(d.y * 19) * Math.sin(d.z * 15));
    position.setXYZ(i, (d.x * r * size[0]) / 2, (d.y * r * size[1]) / 2 + size[1] * 0.36, (d.z * r * size[2]) / 2);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** 속이 빈 통나무 (x 축으로 눕는다). 껍질과, 잘린 단면·속을 따로 준다 */
export function logGeometry({ length, radius }: LogShape): { bark: BufferGeometry; wood: BufferGeometry } {
  const HOLLOW = 0.66;
  const barkRadius = (angle: number, x: number) =>
    radius * (1 + 0.05 * Math.sin(angle * 11 + Math.sin(x * 9) * 1.2) + 0.03 * Math.sin(angle * 23 + x * 6) + 0.05 * Math.sin(angle * 2 + x * 3));
  const tube = (scale: number, rows: number) => {
    const geometry = new CylinderGeometry(1, 1, length, 96, rows, true);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const angle = Math.atan2(position.getZ(i), position.getX(i));
      const x = position.getY(i);
      const r = barkRadius(angle, x) * scale;
      // 축을 y에서 x로 (앞뒤가 뒤집히지 않게 한 축의 부호를 바꾼다)
      position.setXYZ(i, x, -Math.cos(angle) * r, Math.sin(angle) * r);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const bark = tube(1, 40);
  // 속은 안을 본다
  const inside = tube(HOLLOW, 1);
  const index = inside.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  inside.computeVertexNormals();
  const ring = (x: number, side: number) => {
    const n = 96;
    const points: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i <= n; i++) {
      const angle = (i / n) * Math.PI * 2;
      for (const scale of [HOLLOW, 1]) {
        const r = barkRadius(angle, x) * scale;
        points.push(x, -Math.cos(angle) * r, Math.sin(angle) * r);
        normals.push(side, 0, 0);
        uvs.push(scale, i / n);
      }
      if (i < n) {
        const a = i * 2;
        faces.push(...(side > 0 ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]));
      }
    }
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(points, 3));
    out.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    out.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    out.setIndex(faces);
    return out;
  };
  return { bark, wood: mergeGeometries([inside, ring(length / 2, 1), ring(-length / 2, -1)]) };
}

/** 섬: 풀이 덮는 윗면과, 아래로 좁아지는 흙 */
export function islandGeometry(): { top: BufferGeometry; soil: BufferGeometry } {
  const SEGMENTS = 160;
  const grid = (rings: readonly ((angle: number) => [number, number, number])[]) => {
    const points: number[] = [];
    const faces: number[] = [];
    const row = SEGMENTS + 1;
    rings.forEach((ring, k) => {
      for (let i = 0; i <= SEGMENTS; i++) {
        points.push(...ring((i / SEGMENTS) * Math.PI * 2));
        if (k > 0 && i < SEGMENTS) {
          const a = (k - 1) * row + i;
          const b = k * row + i;
          faces.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    });
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(points, 3));
    out.setIndex(faces);
    const merged = mergeVertices(out, 1e-5);
    merged.computeVertexNormals();
    return merged;
  };
  const point = (angle: number, t: number): [number, number] => [Math.cos(angle) * islandEdge(angle) * t, Math.sin(angle) * islandEdge(angle) * t];
  const top = grid(
    Array.from({ length: 49 }, (_, k) => (angle: number): [number, number, number] => {
      const [x, z] = point(angle, k / 48);
      return [x, groundHeight(x, z), z];
    }),
  );
  const rim = (t: number, drop: number, rough: number) => (angle: number): [number, number, number] => {
    const [x, z] = point(angle, t + rough * (Math.sin(angle * 17) + Math.sin(angle * 31 + 2)) * 0.5);
    const [ex, ez] = point(angle, 1);
    return [x, groundHeight(ex, ez) - drop, z];
  };
  const d = ISLAND.depth;
  return { top, soil: grid([rim(1, 0, 0), rim(1, d * 0.25, 0.006), rim(0.97, d * 0.6, 0.02), rim(0.9, d * 0.9, 0.03), rim(0.6, d * 1.05, 0.03), rim(0, d * 1.1, 0)]) };
}

/** 빨간 갓 버섯 (밑동이 원점, y 위). 갓 반지름 `cap`, 대 높이 `stem` */
export function toadstoolGeometry(cap: number, stem: number): { cap: BufferGeometry; stem: BufferGeometry } {
  const dome: Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * (Math.PI / 2) * 1.12;
    dome.push(new Vector2(Math.sin(a) * cap, stem + Math.cos(a) * cap * 0.72));
  }
  const s = cap * 0.27;
  const foot = [[s * 1.45, 0], [s * 1.15, stem * 0.2], [s * 0.92, stem * 0.6], [s, stem * 0.95]].map(([x, y]) => new Vector2(x, y));
  // 갓 밑면(주름)은 대와 같은 크림색
  const gills = [new Vector2(cap * 0.6, stem - cap * 0.02), new Vector2(dome[18].x, dome[18].y)];
  return { cap: new LatheGeometry(dome.reverse(), 36), stem: new LatheGeometry([...foot, ...gills], 28) };
}

/** 선반버섯 한 장: 벽(z 0)에서 +z로 내민 반원판. 위는 볼록하고 밑은 오목하다. 테두리는 따로 준다 */
export function shelfGeometry(radius: number): { top: BufferGeometry; rim: BufferGeometry } {
  const turned = (profile: readonly (readonly [number, number])[]) => {
    const geometry = new LatheGeometry(profile.map(([x, y]) => new Vector2(x * radius, y * radius)), 30, -Math.PI / 2 - 0.25, Math.PI + 0.5);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const a = Math.atan2(position.getX(i), position.getZ(i));
      const r = Math.hypot(position.getX(i), position.getZ(i)) / radius;
      const wave = 1 + 0.05 * Math.sin(a * 5 + radius * 90);
      position.setXYZ(i, position.getX(i) * wave, position.getY(i) + Math.sin(a * 4) * 0.035 * radius * r, position.getZ(i) * wave);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  return {
    top: turned([[0.84, 0.12], [0.6, 0.2], [0.3, 0.28], [0.001, 0.32]]),
    rim: turned([[0.001, -0.14], [0.5, -0.08], [0.85, -0.03], [0.98, 0.01], [1, 0.05], [0.95, 0.09], [0.84, 0.12]]),
  };
}

/** 양면으로 보이게 삼각형을 뒤집어 한 벌 더 넣는다. 법선은 그대로라 뒤에서 봐도 어둡게 뒤집히지 않는다. `sway`는 바람에 흔들리는 거리(`shaders/wind.ts`) */
function bothSides(points: number[], normals: number[], faces: number[], sway: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('sway', new Float32BufferAttribute(sway, 1));
  const back: number[] = [];
  for (let i = 0; i < faces.length; i += 3) back.push(faces[i], faces[i + 2], faces[i + 1]);
  geometry.setIndex([...faces, ...back]);
  return geometry;
}

/** 잎 한 장: 밑동이 원점, +z로 길이 1, 위가 +y. 가운데 맥을 따라 접히고 끝이 `droop`만큼 처지고, 바람에 `flex`만큼 흔들린다 */
export function leafGeometry(width: number, fold: number, droop: number, flex: number, segments = 5): BufferGeometry {
  const sway: number[] = [];
  const points: number[] = [];
  const normals: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const half = (width / 2) * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.04)) ** 0.75;
    const y = 0.16 * Math.sin(t * Math.PI * 0.8) - droop * t * t;
    const slope = 0.4 * Math.cos(t * Math.PI * 0.8) - 2 * droop * t;
    for (const side of [-1, 0, 1]) {
      points.push(side * half, y + Math.abs(side) * half * fold, t);
      sway.push(flex * t * t);
      const n = new Vector3(-side * fold, 1, -slope).normalize();
      normals.push(n.x, n.y, n.z);
    }
    if (i < segments) {
      const a = i * 3;
      for (const k of [0, 1]) faces.push(a + k, a + k + 3, a + k + 1, a + k + 1, a + k + 3, a + k + 4);
    }
  }
  return bothSides(points, normals, faces, sway);
}

/** 풀 한 포기: 잎 다섯이 밑동에서 벌어진다. 키 1. 법선은 위를 봐 풀밭이 한 덩어리로 부드럽게 보인다. 바람에 끝이 `flex`만큼 흔들린다 */
export function tuftGeometry(flex: number): BufferGeometry {
  const sway: number[] = [];
  const points: number[] = [];
  const normals: number[] = [];
  const faces: number[] = [];
  const BLADES = 5;
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + (b % 2) * 0.4;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new Vector3(-out.z, 0, out.x);
    const height = 0.72 + ((b * 37) % 10) * 0.03;
    const base = points.length / 3;
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const half = 0.1 * (1 - t ** 1.6) + 0.004;
      const reach = 0.06 + t * t * 0.42;
      for (const s of [-1, 1]) {
        points.push(out.x * reach + side.x * half * s, t * height, out.z * reach + side.z * half * s);
        sway.push(flex * t * t);
        const n = new Vector3(out.x * 0.45, 1, out.z * 0.45).normalize();
        normals.push(n.x, n.y, n.z);
      }
      if (i < 3) {
        const k = base + i * 2;
        faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  return bothSides(points, normals, faces, sway);
}
