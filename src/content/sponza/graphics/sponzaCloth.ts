import { type BufferAttribute, DynamicDrawUsage, Matrix3, Matrix4, type Mesh, Vector3 } from 'three';
import { createMeshCloth, flutter, gust, type MeshCloth, type WindField } from '../../../lib/cloth';
import type { CameraView } from '../../../runtime/frame';

/**
 * Sponza의 천 메시를 공용 천 시뮬레이션(`lib/cloth`의 `createMeshCloth`, docs/lib/cloth.md)으로 바람에 움직인다
 * (2026-12-14 사용자 요청: 천 시뮬레이션을 공용 모듈로 빼고 Sponza 천 메시에도 적용).
 * 1층 아치 사이에 바닥까지 늘어진 커튼 10장(`hanging`, 맨 윗줄이 걸렸다)과 2층 난간에 걸쳐 늘어진 장식천 8장(`draped`,
 * 난간 위로 넘어간 자락과 뒤쪽 꼬리는 움직이지 않고 아트리움 쪽 앞자락만 흔들린다)이다.
 * 바람은 아트리움을 가로지르는 산들바람 하나다: 방향이 천천히 돌고 세졌다 잦아들며, 천을 타고 오르는 물결로 펄럭인다.
 * 시뮬레이션은 월드 미터 단위의 천 틀(x 아트리움 쪽, y 천 폭, z 위)에서 하고 메시 자리·법선으로 되돌려 쓴다.
 * 카메라가 보는 쪽에 있고 `farthest`보다 가까운 천만 푼다 (나머지는 그 모양 그대로 멈춘다).
 */
export const SPONZA_CLOTH = {
  /** glTF 재질 번호 (리소스 `sponza/model`. 이름이 없어 번호로 고른다): 1층 커튼, 2층 장식천 */
  materials: { hanging: [17, 18, 19], draped: [14, 15, 16] },
  /** 성긴 격자 칸 (미터)과 한 걸음 시간 (초: 천이 18장이라 1/30로 아낀다. 장마다 번갈아 걸음을 가 한 프레임에 몰리지 않는다) */
  spacing: 0.2,
  step: 1 / 30,
  iterations: 5,
  /** 천이 모이거나 펴질 때 모델 주름 깊이가 따라 바뀌는 몫 */
  gather: 0.6,
  /**
   * 천 종류별: 바람 빠르기 (m/s), 바람 없는 자리에서 뒤로·앞으로 나갈 수 있는 거리 (미터), 제자리로 돌아가려는 힘 (1/s²).
   * 장식천은 앞자락만 움직이고(가장 앞에서 `front` 미터 안), 맨 위 `pinBand` 미터는 난간에 걸려 있으며, 뒤로는 난간 앞면에 막힌다.
   */
  hanging: { speed: 0.84, back: 0.4, reach: 0.5, memory: 1, memoryUp: 0 },
  draped: { speed: 2.2, back: 0.03, reach: 0.5, memory: 1.5, memoryUp: 3, front: 0.2, pinBand: 0.1 },
  /**
   * 바람: 가장 잔잔할 때 남는 몫, 세졌다 잦아드는 빠르기 (rad/s), 펄럭이는 몫과 그 물결 배율 (미터 → 메인 커튼 판 좌표 9cm),
   * 방향이 도는 빠르기 (rad/s), 아트리움 긴 쪽(월드 x)으로 쏠리는 몫
   */
  wind: { calm: 0.3, gustRate: 0.45, turbulence: 0.45, flutterScale: 11, turn: 0.11, along: 0.3 },
  /** 이보다 먼 천은 풀지 않는다 (미터: 이만큼 떨어지면 20cm 흔들림이 몇 픽셀이다) */
  farthest: 18,
  /** 천이 움직이는 동안 햇빛 그림자를 다시 그리는 가장 짧은 간격 (초) */
  shadowInterval: 0.1,
} as const;

export type SponzaClothKind = 'hanging' | 'draped';

/** glTF 재질 번호로 천 종류를 고른다 (천이 아니면 `null`) */
export function sponzaClothKind(material: number | undefined): SponzaClothKind | null {
  if (material === undefined) return null;
  if ((SPONZA_CLOTH.materials.hanging as readonly number[]).includes(material)) return 'hanging';
  if ((SPONZA_CLOTH.materials.draped as readonly number[]).includes(material)) return 'draped';
  return null;
}

interface ClothPiece {
  readonly mesh: Mesh;
  readonly sim: MeshCloth;
  readonly wind: WindField;
  /** 천 틀 자리·법선 (시뮬레이션이 고친다)과 바람 없는 법선 */
  readonly framePosition: Float32Array;
  readonly frameNormal: Float32Array;
  readonly restNormal: Float32Array;
  /** 천 틀 → 메시 자리: 월드 = 천 틀 축 바꿈, 메시 = 월드 역행렬 */
  readonly toMesh: Float64Array;
  readonly normalToMesh: Float64Array;
  readonly position: BufferAttribute;
  readonly normal: BufferAttribute;
  /** 월드 둘레 구 (보이는지 볼 때) */
  readonly center: Vector3;
  readonly radius: number;
  /** 첫 걸음을 늦출 프레임 수 (장마다 번갈아 걸음을 가게) */
  delay: number;
}

export class SponzaCloth {
  /** 개발 콘솔용 수치: 천 장 수, 움직이는 정점 수, 이번 프레임에 푼 장 수, 걸린 시간 (ms) */
  readonly stats = { pieces: 0, vertices: 0, updated: 0, ms: 0 };
  /** 천이 움직였는지. 층이 햇빛 그림자를 다시 그리고 `false`로 되돌린다 */
  changed = false;
  private readonly pieces: ClothPiece[] = [];

  add(mesh: Mesh, kind: SponzaClothKind): void {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position') as BufferAttribute;
    const normal = geometry.getAttribute('normal') as BufferAttribute;
    if (!position?.isBufferAttribute || !normal?.isBufferAttribute || position.itemSize !== 3 || normal.itemSize !== 3) return;
    // glTF 버퍼를 다른 메시와 나눠 쓸 수 있어 제 배열로 떼어 낸다
    position.array = Float32Array.from(position.array as ArrayLike<number>);
    normal.array = Float32Array.from(normal.array as ArrayLike<number>);
    position.setUsage(DynamicDrawUsage);
    normal.setUsage(DynamicDrawUsage);
    const count = position.count;

    mesh.updateWorldMatrix(true, false);
    const world = mesh.matrixWorld;
    const normalMatrix = new Matrix3().getNormalMatrix(world);
    const p = new Vector3();
    const worldPoints = new Float32Array(count * 3);
    const box = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
    for (let k = 0; k < count; k++) {
      p.fromBufferAttribute(position, k).applyMatrix4(world);
      p.toArray(worldPoints, k * 3);
      box.min.min(p);
      box.max.max(p);
    }
    const center = box.min.clone().add(box.max).multiplyScalar(0.5);
    // 천 면에 수직인 축: 수평 두 축 가운데 짧은 쪽. 앞(+x)은 아트리움 가운데(월드 원점) 쪽이다
    const normalAxis = box.max.z - box.min.z < box.max.x - box.min.x ? 2 : 0;
    const widthAxis = normalAxis === 2 ? 0 : 2;
    const sign = center.getComponent(normalAxis) > 0 ? -1 : 1;
    // 월드 → 천 틀 (x = sign × 수직 축, y = 폭 축, z = 위)
    const toFrame = new Matrix4();
    const e = toFrame.elements;
    e.fill(0);
    e[normalAxis * 4] = sign;
    e[widthAxis * 4 + 1] = 1;
    e[1 * 4 + 2] = 1;
    e[15] = 1;
    const frameToWorld = toFrame.clone().invert();
    const toMesh = new Matrix4().copy(world).invert().multiply(frameToWorld);
    const normalToMesh = new Matrix3().getNormalMatrix(new Matrix4().copy(world).invert()).multiply(new Matrix3().setFromMatrix4(frameToWorld));

    const framePosition = new Float32Array(count * 3);
    const restNormal = new Float32Array(count * 3);
    const n = new Vector3();
    const frameNormalMatrix = new Matrix3().setFromMatrix4(toFrame).multiply(normalMatrix);
    let floor = Infinity;
    for (let k = 0; k < count; k++) {
      p.fromArray(worldPoints, k * 3).applyMatrix4(toFrame);
      p.toArray(framePosition, k * 3);
      floor = Math.min(floor, p.z);
      n.fromBufferAttribute(normal, k).applyMatrix3(frameNormalMatrix).normalize();
      n.toArray(restNormal, k * 3);
    }

    const c = SPONZA_CLOTH;
    const look = c[kind];
    const sim = createMeshCloth({
      positions: framePosition,
      spacing: c.spacing,
      metersPerUnit: 1,
      front: kind === 'draped' ? c.draped.front : undefined,
      pinBand: kind === 'draped' ? c.draped.pinBand : undefined,
      back: look.back,
      reach: look.reach,
      // 바닥까지 늘어진 커튼은 아랫단 아래로 가지 못한다
      floor: kind === 'hanging' ? floor - 0.01 : undefined,
      gather: c.gather,
      physics: { memory: look.memory, memoryUp: look.memoryUp, iterations: c.iterations },
      step: c.step,
    });
    const seed = this.pieces.length * 1.7 + 0.4;
    const w = c.wind;
    const wind: WindField = (_x, y, z, seconds, out) => {
      // 아트리움을 가로지르는 바람 (월드 z 몫이 천을 앞뒤로 민다, 방향이 천천히 돈다)
      const across = Math.cos(w.turn * seconds + 0.6 * Math.sin(0.031 * seconds));
      const v = look.speed * (w.calm + (1 - w.calm) * gust(seconds, w.gustRate)) * flutter(z, y, seconds, seed, w.turbulence, w.flutterScale);
      const worldAcross = across * v;
      const worldAlong = w.along * v;
      // 월드 (along: x, across: z) → 천 틀 (x = sign × 수직 축, y = 폭 축)
      out[0] = sign * (normalAxis === 2 ? worldAcross : worldAlong);
      out[1] = widthAxis === 0 ? worldAlong : worldAcross;
      out[2] = 0;
    };
    const size = box.max.clone().sub(box.min).length() / 2;
    // 바람에 밀려도 화면 밖으로 잘려 나가지 않게 경계 구를 넉넉히 둔다 (메시 단위)
    geometry.computeBoundingSphere();
    const scale = world.getMaxScaleOnAxis() || 1;
    if (geometry.boundingSphere) geometry.boundingSphere.radius += look.reach / scale;

    this.pieces.push({
      mesh,
      sim,
      wind,
      framePosition: Float32Array.from(framePosition),
      frameNormal: Float32Array.from(restNormal),
      restNormal,
      toMesh: Float64Array.from(toMesh.elements),
      normalToMesh: Float64Array.from(normalToMesh.elements),
      position,
      normal,
      center,
      radius: size + look.reach,
      delay: this.pieces.length % 2,
    });
    this.stats.pieces++;
    this.stats.vertices += sim.moving;
  }

  /** 시각(초)까지 바람에 움직인다. `camera`가 보는 쪽 천만 푼다 */
  update(seconds: number, camera: CameraView | null): void {
    const started = performance.now();
    let updated = 0;
    for (const piece of this.pieces) {
      if (camera && !inView(camera, piece.center, piece.radius, SPONZA_CLOTH.farthest)) continue;
      if (piece.delay > 0) {
        piece.delay--;
        continue;
      }
      if (!piece.sim.update(seconds, piece.wind, piece.framePosition, { source: piece.restNormal, target: piece.frameNormal })) continue;
      writeBack(piece);
      updated++;
      this.changed = true;
    }
    this.stats.updated = updated;
    this.stats.ms = performance.now() - started;
  }
}

/** 천 틀 자리·법선을 메시 속성으로 되돌려 쓴다 */
function writeBack(piece: ClothPiece): void {
  const m = piece.toMesh;
  const r = piece.normalToMesh;
  const src = piece.framePosition;
  const srcN = piece.frameNormal;
  const pos = piece.position.array as Float32Array;
  const nor = piece.normal.array as Float32Array;
  for (let k = 0; k < pos.length; k += 3) {
    const x = src[k];
    const y = src[k + 1];
    const z = src[k + 2];
    pos[k] = m[0] * x + m[4] * y + m[8] * z + m[12];
    pos[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    pos[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = srcN[k];
    const ny = srcN[k + 1];
    const nz = srcN[k + 2];
    const ox = r[0] * nx + r[3] * ny + r[6] * nz;
    const oy = r[1] * nx + r[4] * ny + r[7] * nz;
    const oz = r[2] * nx + r[5] * ny + r[8] * nz;
    const len = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
    nor[k] = ox / len;
    nor[k + 1] = oy / len;
    nor[k + 2] = oz / len;
  }
  piece.position.needsUpdate = true;
  piece.normal.needsUpdate = true;
}

/**
 * 카메라가 보는 쪽에 구가 조금이라도 드는지. 화면 비율을 몰라 세로 시야각을 넓은 화면(가로 2.4배)까지 덮는 원뿔로 본다.
 * `farthest`보다 먼 구는 보이지 않는 것으로 친다.
 */
export function inView(camera: CameraView, center: Vector3, radius: number, farthest = Number.POSITIVE_INFINITY): boolean {
  const [px, py, pz] = camera.position;
  const [tx, ty, tz] = camera.target;
  let fx = tx - px;
  let fy = ty - py;
  let fz = tz - pz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const cx = center.x - px;
  const cy = center.y - py;
  const cz = center.z - pz;
  const distance = Math.hypot(cx, cy, cz);
  if (distance <= radius) return true;
  if (distance - radius > farthest) return false;
  const angle = Math.acos(Math.max(-1, Math.min(1, (cx * fx + cy * fy + cz * fz) / distance)));
  const half = Math.min(Math.PI / 2, Math.atan(Math.tan(camera.fovY / 2) * 2.4));
  return angle - Math.asin(Math.min(1, radius / distance)) <= half;
}
