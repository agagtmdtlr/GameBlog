import { CatmullRomCurve3, Group, Mesh, SphereGeometry, TubeGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { createRandom } from '../../../lib/math/random';
import { onDevice } from '../objects/device';
import { BUSHES, MOSS, SHELVES, TOADSTOOLS, VINES } from '../objects/growth';
import { GREENS, type Leaf } from './foliage';
import { shelfGeometry, toadstoolGeometry } from './shapes';

const UP = new Vector3(0, 1, 0);

/** 게임기에 붙어 자란 것을 만드는 데 쓰는 재질과 만들기 (층이 준다) */
export interface GrowthKit {
  readonly bark: Material;
  readonly red: Material;
  readonly cream: Material;
  readonly orange: Material;
  readonly pale: Material;
  mesh(geometry: BufferGeometry, material: Material): Mesh;
  leaves(shape: 'leaf' | 'tuft', leaves: readonly Leaf[], palette: readonly number[]): Object3D;
}

/** 게임기에 붙어 자란 덩굴·덤불·이끼·버섯 (`objects/growth.ts`의 자리, 게임기 좌표) */
export function createGrowth(kit: GrowthKit): Object3D[] {
  const random = createRandom(9);
  return [...vines(kit, random), kit.leaves('leaf', bushes(random), GREENS.bush), kit.leaves('tuft', moss(random), GREENS.moss), ...toadstools(kit, random), ...shelves(kit)];
}

function vines(kit: GrowthKit, random: () => number): Object3D[] {
  const out: Object3D[] = [];
  const leaves: Leaf[] = [];
  for (const vine of VINES) {
    const curve = new CatmullRomCurve3(vine.path.map((p) => new Vector3(...p.position)));
    const normals = new CatmullRomCurve3(vine.path.map((p) => new Vector3(...p.normal)));
    out.push(kit.mesh(new TubeGeometry(curve, vine.path.length * 10, vine.radius, 8), kit.bark));
    const length = curve.getLength();
    for (let s = vine.spacing * 0.5, i = 0; s < length; s += vine.spacing, i++) {
      const t = curve.getUtoTmapping(0, s);
      const along = curve.getTangent(t);
      const normal = normals.getPoint(t).normalize();
      // 줄기 양옆으로 번갈아, 겉면에서 조금 들려 뻗는다
      const forward = new Vector3()
        .crossVectors(along, normal)
        .normalize()
        .multiplyScalar(i % 2 ? 1 : -1)
        .addScaledVector(along, 0.35 + random() * 0.3)
        .addScaledVector(normal, 0.35 + random() * 0.35)
        .addScaledVector(UP, -0.2)
        .normalize();
      const size = vine.leaf * (0.75 + random() * 0.5);
      leaves.push({ position: curve.getPoint(t), up: normal, forward, scale: [size, size, size], tint: random() });
    }
  }
  out.push(kit.leaves('leaf', leaves, GREENS.vine));
  return out;
}

function bushes(random: () => number): Leaf[] {
  return BUSHES.flatMap((bush) => {
    const center = new Vector3(...bush.at.position);
    return Array.from({ length: bush.leaves }, (): Leaf => {
      const y = random();
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      const d = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const depth = random();
      const position = new Vector3(d.x, d.y * bush.rise, d.z).multiplyScalar(bush.radius * (0.62 + 0.4 * depth)).add(center);
      const forward = d.clone().add(new Vector3(random() - 0.5, random() * 0.3 - 0.35, random() - 0.5)).normalize();
      const size = bush.leaf * (0.7 + random() * 0.5);
      // 속 잎은 어둡고 겉 잎은 밝다
      return { position, up: d.add(new Vector3(0, 0.8, 0)).normalize(), forward, scale: [size, size, size], tint: depth * 0.7 + random() * 0.3 };
    });
  });
}

function moss(random: () => number): Leaf[] {
  return MOSS.flatMap((band) =>
    Array.from({ length: band.count }, (): Leaf => {
      const u = band.from[0] + random() * (band.to[0] - band.from[0]);
      // 땅에서 자란 띠는 땅 쪽에, 윗모서리 띠는 꼭대기 쪽에 더 몰린다
      const k = band.face === 'top' ? random() : random() ** 1.8;
      const v = band.from[1] < 0.5 ? band.from[1] + k * (band.to[1] - band.from[1]) : band.to[1] - k * (band.to[1] - band.from[1]);
      const p = onDevice(band.face, u, v, -0.006);
      const size = band.size * (0.6 + random() * 0.6);
      return { position: new Vector3(...p.position), up: new Vector3(...p.normal), spin: random() * 6.3, scale: [size, size * 0.6, size], tint: random() };
    }),
  );
}

function toadstools(kit: GrowthKit, random: () => number): Object3D[] {
  const dot = new SphereGeometry(1, 12, 8);
  return TOADSTOOLS.map((t) => {
    const { cap, stem } = toadstoolGeometry(t.cap, t.stem);
    const group = new Group().add(kit.mesh(cap, kit.red), kit.mesh(stem, kit.cream));
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const b = 0.2 + (i / 8) * 1.05;
      const on = new Vector3(Math.cos(a) * Math.sin(b), Math.cos(b) * 0.72, Math.sin(a) * Math.sin(b));
      const speck = kit.mesh(dot, kit.cream);
      speck.position.copy(on).multiplyScalar(t.cap).add(new Vector3(0, t.stem, 0));
      speck.quaternion.setFromUnitVectors(UP, new Vector3(on.x, on.y / 0.52, on.z).normalize());
      const size = t.cap * (0.1 + random() * 0.07);
      speck.scale.set(size, size * 0.35, size);
      group.add(speck);
    }
    group.position.set(...t.at.position);
    group.rotation.set(t.tilt[0], 0, t.tilt[1]);
    return group;
  });
}

function shelves(kit: GrowthKit): Object3D[] {
  return SHELVES.map((shelf) => {
    const { top, rim } = shelfGeometry(shelf.radius);
    const group = new Group().add(kit.mesh(top, kit.orange), kit.mesh(rim, kit.pale));
    group.position.set(...shelf.at.position);
    // 벽에서 내미는 +z를 오른쪽 옆면 바깥(+x)으로 돌리고, 앞 모서리 쪽으로 조금 튼다
    group.rotation.y = Math.PI / 2 - shelf.turn;
    return group;
  });
}
