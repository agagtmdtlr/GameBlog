import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OctahedronGeometry,
  RawShaderMaterial,
  Sphere,
  TorusGeometry,
  TorusKnotGeometry,
  Vector2,
  Vector3,
} from 'three';
import shapeVert from '../shaders/shape.vert?raw';
import shapeFrag from '../shaders/shape.frag?raw';
import type { CameraView, Environment } from '../../../engine/frame';
import { normalize } from '../../../engine/math';
import type { RenderLayer } from '../../../engine/render/graphics';
import { ChunkGrid, Frustum, VisibleRanges } from '../../../lib/culling';
import { resolveShading } from '../../../lib/shading';
import { MESH_SHAPE_KINDS, type ShapeKind, type SphereField } from '../objects/sphereField';
import { TUNED } from '../tuning';
import { cullMatrix, emptyStats, sameMatrix, type CullStats } from './cullView';

/** 모양마다의 기본 지오메트리. 만든 뒤 감싸는 구가 원점 가운데 반지름 1이 되게 맞춘다. */
const BASE_GEOMETRY: Record<Exclude<ShapeKind, 'sphere'>, () => BufferGeometry> = {
  cube: () => new BoxGeometry(1, 1, 1),
  torus: () => new TorusGeometry(1, 0.36, 10, 24),
  cone: () => new ConeGeometry(0.8, 1.6, 20),
  cylinder: () => new CylinderGeometry(0.75, 0.75, 1.4, 20),
  octahedron: () => new OctahedronGeometry(1),
  torusKnot: () => new TorusKnotGeometry(1, 0.3, 48, 6),
};

/** 한 모양의 인스턴스 그리기와 그 버퍼 */
interface ShapeBatch {
  mesh: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  offsets: InstancedBufferAttribute;
  rotations: InstancedBufferAttribute;
  colors: InstancedBufferAttribute;
  /** 이번 프레임에 채운 수 */
  filled: number;
}

/**
 * 구가 아닌 모양(정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭)을 그리는 층 (docs/analysis/spheres.md).
 *
 * 모든 모양을 감싸는 구로 한 격자(`ChunkGrid`)에 묶어 한 번에 컬링하고, 보이는 개체를 모양별 인스턴스 버퍼에 나눠 모은다.
 * 모양마다 인스턴스 그리기 한 번이다. 개체는 처음 자세에서 자기 축으로 천천히 돈다(정점 셰이더, 감싸는 구는 그대로라 컬링과 무관).
 */
export class ShapeLayer implements RenderLayer {
  readonly object = new Group();
  readonly stats: CullStats = emptyStats();
  /** `false`면 컬링 없이 모든 모양을 그린다 (비교용, 개발 콘솔 `__game.shapes.culling = false`) */
  culling = true;

  private readonly material: RawShaderMaterial;
  private readonly bases: BufferGeometry[];
  private batches: ShapeBatch[] = [];
  /** 모양마다 전체 개체 수 */
  private totals: number[] = [];
  private grid!: ChunkGrid;
  /** 칸 순서로 늘어놓은 모양 번호(0부터, `MESH_SHAPE_KINDS`)와 인스턴스 값 */
  private sortedKinds!: Uint8Array;
  private sortedRotations!: Float32Array;
  private sortedColors!: Uint8Array;
  private readonly frustum = new Frustum();
  private readonly ranges = new VisibleRanges();
  private readonly lastMatrix = new Float32Array(16);
  private lastCulling = true;
  private dirty = true;
  private time = 0;

  constructor(
    field: SphereField,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: shapeVert,
      fragmentShader: resolveShading(shapeFrag),
      uniforms: {
        uTime: { value: 0 },
        uSpinMax: { value: 0 },
        uCameraPos: { value: new Vector3() },
        uLightDir: { value: new Vector3() },
        uLightColor: { value: new Vector3() },
        uSkyColor: { value: new Vector3() },
        uGroundColor: { value: new Vector3() },
        uFogColor: { value: new Vector3() },
        uFogRange: { value: new Vector2() },
        uToonEdges: { value: new Vector2() },
        uToonLevels: { value: new Vector3() },
        uRim: { value: 0 },
        uRimEdge: { value: 0 },
      },
    });
    this.bases = MESH_SHAPE_KINDS.map((kind) => unitGeometry(BASE_GEOMETRY[kind]()));
    this.setField(field);
  }

  /** 씬 시간 (초). 개체가 도는 각을 정한다. 일시 정지 중에는 멈춘다. */
  set(time: number): void {
    this.time = time;
  }

  /** 배치를 바꾼다 (메시 모양만 든 배치). 격자와 모양별 버퍼를 새로 만든다. */
  setField(field: SphereField): void {
    this.grid = new ChunkGrid(field.bounds, TUNED.field.cellSize);
    const count = this.grid.count;
    this.sortedKinds = new Uint8Array(count);
    this.sortedRotations = new Float32Array(count * 4);
    this.sortedColors = new Uint8Array(count * 4);
    const perKind = new Array<number>(MESH_SHAPE_KINDS.length).fill(0);
    for (let slot = 0; slot < count; slot++) {
      const i = this.grid.order[slot];
      const kind = field.kinds[i] - 1;
      this.sortedKinds[slot] = kind;
      perKind[kind]++;
      this.sortedRotations.set(field.rotations.subarray(i * 4, i * 4 + 4), slot * 4);
      this.sortedColors.set(field.colors.subarray(i * 4, i * 4 + 4), slot * 4);
    }

    for (const batch of this.batches) {
      this.object.remove(batch.mesh);
      batch.mesh.geometry.dispose();
    }
    this.totals = perKind;
    this.batches = this.bases.map((base, kind) => {
      const capacity = perKind[kind];
      const geometry = new InstancedBufferGeometry();
      geometry.index = base.index;
      geometry.setAttribute('position', base.getAttribute('position'));
      geometry.setAttribute('normal', base.getAttribute('normal'));
      geometry.boundingSphere = new Sphere();
      const offsets = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const rotations = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const colors = new InstancedBufferAttribute(new Uint8Array(capacity * 4), 4, true).setUsage(DynamicDrawUsage);
      geometry.setAttribute('aOffset', offsets);
      geometry.setAttribute('aRotation', rotations);
      geometry.setAttribute('aColor', colors);
      geometry.instanceCount = 0;
      const mesh = new Mesh(geometry, this.material);
      // 이 층이 개체마다 직접 컬링한다.
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return { mesh, offsets, rotations, colors, filled: 0 };
    });
    this.stats.total = count;
    this.dirty = true;
  }

  /** 모양별 (이름, 이번에 그린 수, 전체 수). 디버그 패널이 읽는다. */
  perShape(): { name: string; drawn: number; total: number }[] {
    return MESH_SHAPE_KINDS.map((name, kind) => ({ name, drawn: this.batches[kind]?.filled ?? 0, total: this.totals[kind] ?? 0 }));
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    this.cull(camera);

    const u = this.material.uniforms;
    u.uTime.value = this.time;
    u.uSpinMax.value = TUNED.field.spinMax;
    u.uCameraPos.value.fromArray(camera.position);
    u.uLightDir.value.fromArray(normalize(environment.lightDirection));
    u.uLightColor.value.fromArray(environment.lightColor);
    u.uSkyColor.value.fromArray(environment.skyColor);
    u.uGroundColor.value.fromArray(environment.groundColor);
    u.uFogColor.value.fromArray(environment.background);
    u.uFogRange.value.set(environment.fog?.near ?? 0, environment.fog?.far ?? 0);
    const look = TUNED.sphere;
    u.uToonEdges.value.fromArray(look.toonEdges);
    u.uToonLevels.value.fromArray(look.toonLevels);
    u.uRim.value = look.rim;
    u.uRimEdge.value = look.rimEdge;
  }

  /** 절두체 안의 개체를 모양별 버퍼 앞쪽에 나눠 모은다. 행렬이 지난번과 같으면 그대로 둔다. */
  private cull(camera: CameraView): void {
    const matrix = cullMatrix(camera, this.canvas);
    if (!this.dirty && this.culling === this.lastCulling && sameMatrix(matrix, this.lastMatrix)) return;
    this.lastMatrix.set(matrix);
    this.lastCulling = this.culling;
    this.dirty = false;

    const started = performance.now();
    const ranges = this.ranges;
    if (this.culling) {
      this.grid.cull(this.frustum.setFromMatrix(matrix), ranges);
    } else {
      ranges.reset(this.grid.count);
      ranges.push(0, this.grid.count);
    }

    for (const batch of this.batches) batch.filled = 0;
    const bounds = this.grid.spheres;
    const kinds = this.sortedKinds;
    const rotations = this.sortedRotations;
    const colors = this.sortedColors;
    for (let r = 0; r < ranges.length; r++) {
      const end = ranges.starts[r] + ranges.counts[r];
      for (let slot = ranges.starts[r]; slot < end; slot++) {
        const batch = this.batches[kinds[slot]];
        const at = batch.filled++ * 4;
        const s = slot * 4;
        const offsets = batch.offsets.array as Float32Array;
        offsets[at] = bounds[s];
        offsets[at + 1] = bounds[s + 1];
        offsets[at + 2] = bounds[s + 2];
        offsets[at + 3] = bounds[s + 3];
        const rotation = batch.rotations.array as Float32Array;
        rotation[at] = rotations[s];
        rotation[at + 1] = rotations[s + 1];
        rotation[at + 2] = rotations[s + 2];
        rotation[at + 3] = rotations[s + 3];
        const color = batch.colors.array as Uint8Array;
        color[at] = colors[s];
        color[at + 1] = colors[s + 1];
        color[at + 2] = colors[s + 2];
        color[at + 3] = colors[s + 3];
      }
    }
    for (const batch of this.batches) {
      for (const attribute of [batch.offsets, batch.rotations, batch.colors]) {
        attribute.clearUpdateRanges();
        if (batch.filled > 0) attribute.addUpdateRange(0, batch.filled * 4);
        attribute.needsUpdate = true;
      }
      batch.mesh.geometry.instanceCount = batch.filled;
    }

    const stats = this.stats;
    stats.visible = ranges.total;
    stats.cellsInside = ranges.cellsInside;
    stats.cellsPartial = ranges.cellsPartial;
    stats.cellsOutside = ranges.cellsOutside;
    stats.ranges = ranges.length;
    stats.milliseconds = performance.now() - started;
  }

  dispose(): void {
    for (const batch of this.batches) batch.mesh.geometry.dispose();
    for (const base of this.bases) base.dispose();
    this.material.dispose();
  }
}

/** 감싸는 구가 원점 가운데 반지름 1이 되게 옮기고 줄인다. */
function unitGeometry(geometry: BufferGeometry): BufferGeometry {
  geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere!;
  geometry.translate(-sphere.center.x, -sphere.center.y, -sphere.center.z);
  geometry.computeBoundingSphere();
  const radius = geometry.boundingSphere!.radius;
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  // 법선은 크기를 같은 비율로 바꿔도 방향이 같다. uv는 쓰지 않는다.
  geometry.deleteAttribute('uv');
  return geometry;
}
