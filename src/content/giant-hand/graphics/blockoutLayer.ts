import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createToonNodeMaterial } from '../../../lib/shading/node';
import type { SceneLights } from '../../../lib/shading';
import { BLOCKS, POND, type Block, type Kind } from '../objects/composition';
import { COLUMNS, groundHeight, MOUNTAIN_Z, ROWS } from '../objects/terrain';
import { CAMERA, type Vec3 } from '../objects/view';
import { GIANT_HAND_TUNING, TUNED } from '../tuning';

type Surface = Kind | 'grass' | 'mountain' | 'water';

/** 지형 격자 칸을 나누는 수 (높이표 한 칸마다) */
const SUBDIVIDE = 4;

/** 높이표를 잘게 나눈 격자 좌표 */
function steps(values: readonly number[]): number[] {
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    for (let j = 1; j <= SUBDIVIDE; j++) out.push(values[i - 1] + ((values[i] - values[i - 1]) * j) / SUBDIVIDE);
  }
  return out;
}

/** 면마다 법선이 따로인 삼각형 묶음 (각진 면 그대로 음영이 진다) */
function flatGeometry(points: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** 지형: 산비탈이 시작하는 깊이를 경계로 풀밭과 바위 두 메시 */
function terrainGeometries(): { grass: BufferGeometry; mountain: BufferGeometry } {
  const xs = steps(COLUMNS);
  const zs = steps(ROWS.map(([z]) => z));
  const grass: number[] = [];
  const mountain: number[] = [];
  const point = (x: number, z: number): Vec3 => [x, groundHeight(x, z), z];
  for (let r = 0; r + 1 < zs.length; r++) {
    const near = zs[r];
    const far = zs[r + 1];
    const out = near > MOUNTAIN_Z ? grass : mountain;
    for (let c = 0; c + 1 < xs.length; c++) {
      const a = point(xs[c], near);
      const b = point(xs[c + 1], near);
      const d = point(xs[c], far);
      const e = point(xs[c + 1], far);
      out.push(...a, ...b, ...e, ...a, ...e, ...d);
    }
  }
  return { grass: flatGeometry(grass), mountain: flatGeometry(mountain) };
}

/** 연못 면: 둘레를 가운데에서 부채꼴로 나눈다 */
function pondGeometry(): BufferGeometry {
  const center = POND.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]] as Vec3, [0, 0, 0] as Vec3).map((v) => v / POND.length);
  const points: number[] = [];
  POND.forEach((p, i) => points.push(...center, ...POND[(i + 1) % POND.length], ...p));
  return flatGeometry(points);
}

/** 단위 큐브를 `from`→`to`로 눕히고, 옆면 하나는 카메라를 보게 돌린다 */
function blockMatrix(block: Block): Matrix4 {
  const from = new Vector3(...block.from);
  const to = new Vector3(...block.to);
  const center = from.clone().add(to).multiplyScalar(0.5);
  const along = to.clone().sub(from);
  const length = along.length();
  const y = along.normalize();
  const toCamera = new Vector3(...CAMERA.position).sub(center).normalize();
  // 긴 축이 땅에 수직인 것(소녀, 바위)은 세상의 앞을 그대로 본다.
  const facing = Math.abs(y.x) < 1e-6 && Math.abs(y.z) < 1e-6 ? new Vector3(0, 0, 1) : toCamera;
  const z = facing.clone().addScaledVector(y, -facing.dot(y)).normalize();
  const x = y.clone().cross(z);
  return new Matrix4().makeBasis(x, y, z).scale(new Vector3(block.width, length, block.thickness)).setPosition(center);
}

/** 큐브 배치와 지형. 색과 빛은 튜닝 `blockout`이다. */
export class BlockoutLayer implements RenderLayer {
  readonly object = new Group();
  private readonly materials = new Map<Surface, MeshBasicNodeMaterial>();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly edges = new EdgesGeometry(this.box);
  private readonly lines = new LineBasicMaterial();
  private readonly geometries: BufferGeometry[];
  /** 장면 광원 묶음 (`lib/shading`의 `SceneLights`): 블록아웃은 툰 음영이라 해 방향만 쓴다 (튜닝 `blockout.lightDirection`) */
  private readonly lights: SceneLights = {
    sun: { direction: new Vector3(...TUNED.blockout.lightDirection).normalize(), color: [1, 1, 1] },
  };

  constructor() {
    for (const block of BLOCKS) {
      const matrix = blockMatrix(block);
      const mesh = new Mesh(this.box, this.material(block.kind));
      const outline = new LineSegments(this.edges, this.lines);
      for (const object of [mesh, outline]) {
        object.matrixAutoUpdate = false;
        object.matrix.copy(matrix);
        this.object.add(object);
      }
    }
    const { grass, mountain } = terrainGeometries();
    const water = pondGeometry();
    this.geometries = [grass, mountain, water];
    this.object.add(new Mesh(grass, this.material('grass')), new Mesh(mountain, this.material('mountain')), new Mesh(water, this.material('water')));
  }

  update(): void {
    this.lines.color.setRGB(...TUNED.blockout.edge, SRGBColorSpace);
  }

  dispose(): void {
    this.box.dispose();
    this.edges.dispose();
    this.lines.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
  }

  private material(surface: Surface): MeshBasicNodeMaterial {
    let material = this.materials.get(surface);
    if (!material) {
      material = createToonNodeMaterial({
        color: GIANT_HAND_TUNING.uniform('blockout', surface),
        lights: this.lights,
        shadeLevels: [1, 0.78, 0.58],
        rim: 0,
        side: DoubleSide,
      });
      this.materials.set(surface, material);
    }
    return material;
  }
}
