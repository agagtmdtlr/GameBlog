import {
  BufferAttribute,
  BufferGeometry,
  type Material,
  Matrix3,
  Matrix4,
  Mesh,
  type Object3D,
  ShaderMaterial,
  Vector3,
} from 'three';
import { BatchPlanner, type BatchCandidate, type BatchPlannerOptions } from './batchPlanner';
import { isPbrMaterial } from '../styles/pbr/pbrMaterial';

import { BAKED_LOCAL_NORMAL, BAKED_LOCAL_POSITION } from './bakedLocal';
export { BAKED_LOCAL_NORMAL, BAKED_LOCAL_POSITION };

export interface StaticBatcherOptions extends BatchPlannerOptions {
  /** 묶지 않을 메시 (따로 그리는 데 쓰는 것, 그리기 직전에 손대는 것) */
  readonly exclude?: (mesh: Mesh) => boolean;
}

/** 묶음 때문에 숨긴 구성원 → 바깥에서 정한 `visible` 값 (숨긴 동안 들어온 값을 여기 받는다) */
const intended = new WeakMap<Object3D, { visible: boolean }>();

/** 바깥에서 정한 `visible`. 묶음 때문에 숨긴 구성원은 `visible`이 늘 `false`로 읽히므로, 보일 것인지는 이것으로 본다 */
export function intendedVisible(object: Object3D): boolean {
  return intended.get(object)?.visible ?? object.visible;
}

/**
 * `traverseVisible`처럼 보이는 것만 내려가되, 묶음 때문에 숨긴 구성원은 보이는 것으로 보고 묶음 메시는 건너뛴다.
 * 편집기 고르기 상자처럼 소품의 메시마다 보는 일에 쓴다.
 */
export function traverseIntended(object: Object3D, visit: (object: Object3D) => void): void {
  if (!intendedVisible(object) || object.userData.staticBatch === true) return;
  visit(object);
  for (const child of object.children) traverseIntended(child, visit);
}

export interface StaticBatcherStats {
  /** 지금 묶음 수 (그리기 호출 하나씩) */
  readonly batches: number;
  /** 묶음에 든 메시 수 (따로 그리지 않는 그리기 호출) */
  readonly batched: number;
}

interface Description {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly materialVersion: number;
  readonly versions: number;
  readonly attributeCount: number;
  readonly flags: number;
  readonly renderOrder: number;
  readonly layers: number;
  readonly key: string;
  readonly shape: string;
}

interface Batch {
  readonly mesh: Mesh;
  readonly members: readonly Mesh[];
}

/** 주소의 `?batch=off`(`0`·`false`도)면 묶지 않는다. 기본은 묶는다 */
export function batchRequested(search: string): boolean {
  const value = new URLSearchParams(search).get('batch')?.toLowerCase();
  return value !== 'off' && value !== '0' && value !== 'false';
}

/** 묶음이 쓰는 재질: 공용 PBR은 같은 uniform 객체를 나눠 쓰는 쌍둥이(구운 좌표 읽기), 내장 재질은 그대로 */
const twins = new WeakMap<Material, Material>();

function batchMaterial(source: Material): Material {
  // TSL판 PBR(WebGPU 길): 물체 좌표를 쓰는 재질은 구운 좌표를 읽는 쌍둥이를 스스로 만든다 (`createPbrNodeMaterial`이 `userData.batchTwin`을 단다)
  const makeTwin = (source.userData as { batchTwin?: () => Material }).batchTwin;
  if (makeTwin) {
    let twin = twins.get(source);
    if (twin && twin.userData.sourceVersion !== source.version) {
      twin.dispose();
      twin = undefined;
    }
    if (!twin) {
      twin = makeTwin();
      twin.userData.sourceVersion = source.version;
      twins.set(source, twin);
    }
    return twin;
  }
  if (!isPbrMaterial(source)) return source;
  let twin = twins.get(source);
  // 원래 재질을 다시 지었으면(`needsUpdate`: 정의·면 등이 바뀜) 쌍둥이도 새로 만든다
  if (twin && twin.userData.sourceVersion !== source.version) {
    twin.dispose();
    twin = undefined;
  }
  if (!twin) {
    const material = new ShaderMaterial({
      name: `${source.name}|batch`,
      vertexShader: source.vertexShader,
      fragmentShader: source.fragmentShader,
      // 같은 uniform 객체: 원래 재질의 값을 바꾸면(튜닝, 화면 빛, 톤 매핑) 묶음에도 그대로 든다
      uniforms: source.uniforms,
      defines: { ...source.defines, PBR_BAKED_LOCAL: '' },
      glslVersion: source.glslVersion,
      side: source.side,
      transparent: source.transparent,
      premultipliedAlpha: source.premultipliedAlpha,
      depthWrite: source.depthWrite,
      depthTest: source.depthTest,
      blending: source.blending,
      polygonOffset: source.polygonOffset,
      polygonOffsetFactor: source.polygonOffsetFactor,
      polygonOffsetUnits: source.polygonOffsetUnits,
    });
    material.userData.sourceVersion = source.version;
    twins.set(source, (twin = material));
  }
  return twin;
}

/** 묶을 수 있는 재질인지: 공용 PBR과 three.js 내장 재질 (다른 셰이더 재질은 물체 좌표를 어떻게 쓰는지 몰라 묶지 않는다) */
function batchable(material: Material): boolean {
  if (material.transparent) return false;
  if (isPbrMaterial(material)) return true;
  return !(material instanceof ShaderMaterial);
}

const DEFAULT_BEFORE_RENDER = Mesh.prototype.onBeforeRender;
const DEFAULT_AFTER_RENDER = Mesh.prototype.onAfterRender;

/** 묶을 수 있는 메시인지 (모양·그리기 방식만 본다. 보이는지는 순회가 본다) */
function candidateMesh(object: Object3D): object is Mesh {
  if (!(object instanceof Mesh)) return false;
  const mesh = object as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return false;
  // 숨기면 자식도 숨으므로 자식이 있는 메시는 두고, 그리기 직전에 손대는 메시(자세·uniform을 거기서 정하는 것)도 둔다
  if (mesh.children.length) return false;
  if (mesh.onBeforeRender !== DEFAULT_BEFORE_RENDER || mesh.onAfterRender !== DEFAULT_AFTER_RENDER) return false;
  if (Array.isArray(mesh.material) || !batchable(mesh.material)) return false;
  const geometry = mesh.geometry;
  if (!geometry.getAttribute('position')) return false;
  // 재질이 하나면 three.js는 지오메트리 그룹을 보지 않고 전부 그리므로 그룹은 상관없다
  if (Object.keys(geometry.morphAttributes).length) return false;
  if (geometry.drawRange.start !== 0 || Number.isFinite(geometry.drawRange.count)) return false;
  return true;
}

/** 정점 속성 구성 (이름·크기). 같은 구성끼리만 이어 붙인다 */
function attributeSignature(geometry: BufferGeometry): string {
  return Object.keys(geometry.attributes)
    .sort()
    .map((name) => `${name}:${geometry.getAttribute(name).itemSize}`)
    .join(',');
}

const worldToRoot = new Matrix4();
const toRoot = new Matrix4();
const normalToRoot = new Matrix3();
const point = new Vector3();
const column = new Vector3();

/**
 * 메시들을 `root` 좌표로 옮겨 한 지오메트리로 잇는다. 위치·법선·접선은 옮기고 나머지 속성은 그대로 잇는다.
 * 늘 색인을 단다. 거울처럼 뒤집힌 행렬이면 삼각형 차례를 뒤집어 앞면이 그대로 보이게 한다.
 * `bakeLocal`이면 공용 PBR 표면 무늬가 읽는 물체 자체 좌표(월드 배율)와 법선을 속성으로 굽는다.
 */
export function mergeIntoRoot(root: Object3D, members: readonly Mesh[], bakeLocal: boolean): BufferGeometry {
  worldToRoot.copy(root.matrixWorld).invert();
  const first = members[0].geometry;
  const names = Object.keys(first.attributes);
  let vertexCount = 0;
  let indexCount = 0;
  for (const { geometry } of members) {
    const count = geometry.getAttribute('position').count;
    vertexCount += count;
    indexCount += geometry.index ? geometry.index.count : count;
  }
  const arrays: Record<string, Float32Array> = {};
  for (const name of names) arrays[name] = new Float32Array(vertexCount * first.getAttribute(name).itemSize);
  const localPositions = bakeLocal ? new Float32Array(vertexCount * 3) : null;
  const localNormals = bakeLocal ? new Float32Array(vertexCount * 3) : null;
  const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let vertexOffset = 0;
  let indexOffset = 0;
  for (const mesh of members) {
    const geometry = mesh.geometry;
    toRoot.multiplyMatrices(worldToRoot, mesh.matrixWorld);
    normalToRoot.getNormalMatrix(toRoot);
    const flip = toRoot.determinant() < 0;
    const count = geometry.getAttribute('position').count;
    const scale = column.setFromMatrixColumn(mesh.matrixWorld, 0).length();
    for (const name of names) {
      const attribute = geometry.getAttribute(name);
      const size = attribute.itemSize;
      const out = arrays[name];
      for (let i = 0; i < count; i++) {
        const o = (vertexOffset + i) * size;
        if (name === 'position') {
          point.fromBufferAttribute(attribute, i);
          if (localPositions) {
            // pbr.vert의 `position * length(modelMatrix[0].xyz)`와 같은 값
            const l = (vertexOffset + i) * 3;
            localPositions[l] = point.x * scale;
            localPositions[l + 1] = point.y * scale;
            localPositions[l + 2] = point.z * scale;
          }
          point.applyMatrix4(toRoot).toArray(out, o);
        } else if (name === 'normal') {
          point.fromBufferAttribute(attribute, i);
          if (localNormals) point.toArray(localNormals, (vertexOffset + i) * 3);
          point.applyMatrix3(normalToRoot).normalize().toArray(out, o);
        } else if (name === 'tangent') {
          point.fromBufferAttribute(attribute, i).transformDirection(toRoot).toArray(out, o);
          out[o + 3] = attribute.getComponent(i, 3) * (flip ? -1 : 1);
        } else {
          for (let c = 0; c < size; c++) out[o + c] = attribute.getComponent(i, c);
        }
      }
    }
    const source = geometry.index;
    const triangles = source ? source.count : count;
    for (let i = 0; i < triangles; i++) {
      // 뒤집힌 행렬이면 삼각형마다 둘째·셋째 꼭짓점을 바꾼다
      const j = flip && i % 3 !== 0 ? (i % 3 === 1 ? i + 1 : i - 1) : i;
      index[indexOffset + i] = vertexOffset + (source ? source.getX(j) : j);
    }
    vertexOffset += count;
    indexOffset += triangles;
  }

  const merged = new BufferGeometry();
  for (const name of names) merged.setAttribute(name, new BufferAttribute(arrays[name], first.getAttribute(name).itemSize));
  if (localPositions && localNormals) {
    merged.setAttribute(BAKED_LOCAL_POSITION, new BufferAttribute(localPositions, 3));
    merged.setAttribute(BAKED_LOCAL_NORMAL, new BufferAttribute(localNormals, 3));
  }
  merged.setIndex(new BufferAttribute(index, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 오래 멈춰 있는 메시를 재질이 같은 것끼리 한 메시로 이어 그려 그리기 호출을 줄인다 (docs/lib/batching.md).
 * 구성원은 숨기고(`visible = false`) 이어 붙인 메시를 `root` 아래에 더한다. 구성원이 움직이면 그 묶음을 바로 풀고,
 * 다시 멈추면 이어 붙인다 (`batchPlanner.ts`). 숨긴 구성원도 월드 행렬은 갱신되고 광선 고르기는 그대로 맞는다.
 * 프레임마다 그리기 전에 `update`를 부른다.
 */
export class StaticBatcher {
  private readonly planner: BatchPlanner<Mesh>;
  private readonly batches = new Map<string, Batch>();
  private readonly candidates: BatchCandidate<Mesh>[] = [];
  private readonly descriptions = new WeakMap<Mesh, Description>();
  private enabled = true;

  constructor(
    private readonly root: Object3D,
    private readonly options: StaticBatcherOptions = {},
  ) {
    this.planner = new BatchPlanner<Mesh>(options);
  }

  get stats(): StaticBatcherStats {
    let batched = 0;
    for (const batch of this.batches.values()) batched += batch.members.length;
    return { batches: this.batches.size, batched };
  }

  /** 묶음을 쓸지. 끄면 바로 모두 푼다 */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  /** 후보를 보고 묶음을 풀거나 잇는다. 바뀐 것이 있으면 `true` */
  update(): boolean {
    if (!this.enabled) return false;
    // 편집기의 재질 슬롯처럼 uniform 객체를 바꿔 끼운 원래 재질은 그리지 않으니, 쌍둥이 재질이 대신 다시 올린다
    for (const { mesh, members } of this.batches.values()) {
      const source = members[0].material as Material & { uniformsNeedUpdate?: boolean };
      if (mesh.material !== source && source.uniformsNeedUpdate) {
        (mesh.material as ShaderMaterial).uniformsNeedUpdate = true;
        source.uniformsNeedUpdate = false;
      }
    }
    this.root.updateMatrixWorld();
    this.candidates.length = 0;
    this.collect(this.root);
    const { unbuild, build } = this.planner.update(this.candidates);
    this.candidates.length = 0;
    for (const key of unbuild) this.release(key);
    for (const { key, members } of build) this.bind(key, members);
    return unbuild.length > 0 || build.length > 0;
  }

  /** 묶음을 잠시 풀어 구성원을 따로 그리게 한 채 `run`을 부른다 (편집기 픽셀 고르기처럼 메시마다 그리는 일) */
  withSources<T>(run: () => T): T {
    const kept: Batch[] = [...this.batches.values()];
    for (const batch of kept) this.show(batch, false);
    try {
      return run();
    } finally {
      for (const batch of kept) this.show(batch, true);
    }
  }

  /** 모든 묶음을 풀고 잊는다 */
  clear(): void {
    for (const key of [...this.batches.keys()]) this.release(key);
    this.planner.reset();
  }

  /** 모두 풀고 이 묶개가 쓴 쌍둥이 재질도 버린다 (원래 재질과 uniform 값은 그대로 둔다) */
  dispose(): void {
    const used = new Set<Material>();
    for (const { mesh, members } of this.batches.values()) if (mesh.material !== members[0].material) used.add(members[0].material as Material);
    this.clear();
    for (const source of used) {
      twins.get(source)?.dispose();
      twins.delete(source);
    }
  }

  private collect(object: Object3D): void {
    if (!intendedVisible(object)) return;
    if (object.userData.staticBatch === true) return;
    if (candidateMesh(object) && !this.options.exclude?.(object)) {
      const { key, shape } = this.describe(object);
      this.candidates.push({ item: object, key, matrix: object.matrixWorld.elements, shape });
    }
    for (const child of object.children) this.collect(child);
  }

  /** 메시의 묶음 열쇠와 모양 값. 프레임마다 글자를 새로 잇지 않게, 값이 그대로면 지난 글자를 쓴다 */
  private describe(mesh: Mesh): { key: string; shape: string } {
    const material = mesh.material as Material;
    const geometry = mesh.geometry;
    let versions = geometry.index ? geometry.index.version : -1;
    let attributeCount = 0;
    for (const name in geometry.attributes) {
      const attribute = geometry.attributes[name] as BufferAttribute & { data?: { version: number } };
      versions = (versions * 31 + (attribute.data ? attribute.data.version : attribute.version)) | 0;
      attributeCount++;
    }
    const flags = (mesh.castShadow ? 1 : 0) | (mesh.receiveShadow ? 2 : 0) | (mesh.frustumCulled ? 4 : 0);
    let cached = this.descriptions.get(mesh);
    if (
      !cached ||
      cached.geometry !== geometry ||
      cached.material !== material ||
      cached.materialVersion !== material.version ||
      cached.versions !== versions ||
      cached.attributeCount !== attributeCount ||
      cached.flags !== flags ||
      cached.renderOrder !== mesh.renderOrder ||
      cached.layers !== mesh.layers.mask
    ) {
      cached = {
        geometry,
        material,
        materialVersion: material.version,
        versions,
        attributeCount,
        flags,
        renderOrder: mesh.renderOrder,
        layers: mesh.layers.mask,
        key: `${material.uuid}|${flags}|${mesh.renderOrder}|${mesh.layers.mask}|${attributeSignature(geometry)}`,
        shape: `${geometry.id}:${versions}:${attributeCount}:${material.id}:${material.version}`,
      };
      this.descriptions.set(mesh, cached);
    }
    return cached;
  }

  private bind(key: string, members: readonly Mesh[]): void {
    this.release(key);
    const first = members[0];
    const source = first.material as Material;
    const material = batchMaterial(source);
    const geometry = mergeIntoRoot(this.root, members, material !== source);
    const mesh = new Mesh(geometry, material);
    mesh.name = `batch:${first.name || source.name || source.type}`;
    mesh.userData.staticBatch = true;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.layers.mask = first.layers.mask;
    mesh.frustumCulled = first.frustumCulled;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    mesh.updateMatrixWorld(true);
    const batch = { mesh, members };
    this.batches.set(key, batch);
    this.show(batch, true);
  }

  private release(key: string): void {
    const batch = this.batches.get(key);
    if (!batch) return;
    this.batches.delete(key);
    this.show(batch, false);
    batch.mesh.removeFromParent();
    batch.mesh.geometry.dispose();
  }

  /**
   * `batched`면 묶음 메시를 보이고 구성원을 숨긴다. 아니면 반대.
   * 숨긴 동안 구성원의 `visible`은 늘 `false`로 읽히고, 바깥(호버 외곽선 등)이 쓴 값은 따로 받아 두었다가 풀 때 돌려준다.
   * 그래서 숨긴 사이에 바깥이 감추거나 보여도 다음 `update`가 그 구성원을 후보에서 빼거나 넣어 묶음을 다시 짠다.
   */
  private show(batch: Batch, batched: boolean): void {
    batch.mesh.visible = batched;
    for (const member of batch.members) {
      const state = intended.get(member);
      if (batched && !state) {
        const own = { visible: member.visible };
        intended.set(member, own);
        Object.defineProperty(member, 'visible', {
          configurable: true,
          enumerable: true,
          get: () => false,
          set: (value: boolean) => (own.visible = value),
        });
      } else if (!batched && state) {
        intended.delete(member);
        delete (member as { visible?: boolean }).visible;
        member.visible = state.visible;
      }
    }
  }
}
