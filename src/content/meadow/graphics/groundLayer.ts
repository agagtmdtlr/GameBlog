import { BufferAttribute, BufferGeometry, Mesh, Sphere } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { MeadowFrame } from '../shaders/frame';
import { createGroundMaterial, createGroundUniforms } from '../shaders/ground';
import { MeadowTerrain } from '../shaders/terrain';
import type { Vec3 } from '../../../lib/math/math';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { GRASS_BLADE } from './grassLayer';

/**
 * 땅 격자: 칸 크기와 한 변의 칸 수. 카메라 둘레 ±150을 덮어 안개 끝(125) 너머까지 간다.
 * 그 밖은 하늘색(안개 색)이라 땅이 끝나는 곳이 보이지 않는다.
 */
export const GROUND_GRID = { spacing: 1.25, size: 240 };

/** 칸 번호 격자 지오메트리. 정점 셰이더가 칸 번호를 월드 좌표와 너울 높이로 옮긴다. */
function gridGeometry(): BufferGeometry {
  const { size } = GROUND_GRID;
  const row = size + 1;
  const half = size / 2;
  const positions = new Float32Array(row * row * 2);
  for (let j = 0; j <= size; j++) {
    for (let i = 0; i <= size; i++) positions.set([i - half, j - half], (j * row + i) * 2);
  }
  const indices = new Uint32Array(size * size * 6);
  let k = 0;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const a = j * row + i;
      // 위에서 보아 반시계 방향이 앞면이다 (+Z가 아래쪽 줄).
      indices.set([a, a + row, a + 1, a + 1, a + row, a + row + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  // 2성분 `position`으로는 경계 구를 계산할 수 없으므로(NaN) 미리 둔다. 컬링은 끄므로 값은 쓰이지 않는다.
  geometry.boundingSphere = new Sphere();
  return geometry;
}

/**
 * 초원 땅을 그린다. 땅이 바다처럼 너울지므로(`meadowSwell`) 정해진 메시 대신 카메라를 따라가는 격자를
 * 정점 셰이더가 지금 너울 위로 올린다. 잔디와 같은 땅 함수(`MeadowTerrain`)와 같은 시각을 쓰므로 잔디 뿌리와 맞는다.
 */
export class GroundLayer implements RenderLayer {
  readonly object: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private swellTime = 0;
  private readonly frame = new MeadowFrame();
  private readonly terrain = new MeadowTerrain();
  private readonly u = createGroundUniforms(GROUND_GRID.spacing);

  /** @param albedo 땅 색 (선형 RGB) */
  constructor(private readonly albedo: Vec3) {
    this.object = new Mesh(
      gridGeometry(),
      createGroundMaterial(this.frame, this.terrain, this.u),
    );
    this.object.frustumCulled = false;
  }

  /** 땅 너울의 시각 (`MeadowWorld.time`). 씬이 `frame`을 만들 때 넘긴다. */
  set(swellTime: number): void {
    this.swellTime = swellTime;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const u = this.u;
    // 칸에 맞춰 옮겨야 땅이 카메라를 따라 미끄러지지 않는다.
    u.gridCenter.value.set(Math.round(camera.position[0] / GROUND_GRID.spacing), Math.round(camera.position[2] / GROUND_GRID.spacing));
    this.terrain.update(this.swellTime);
    this.frame.update(camera, environment);
    // 튜닝 값: 땅 색(같은 배열을 편집기가 고친다)과 잔디와 같은 채도
    u.albedo.value.fromArray(this.albedo);
    u.saturation.value = GRASS_BLADE.saturation;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
