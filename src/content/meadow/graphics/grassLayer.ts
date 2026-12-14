import { BufferAttribute, Group, InstancedBufferGeometry, Mesh } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { MeadowFrame } from '../shaders/frame';
import { createGrassMaterial, createGrassUniforms, type GrassUniforms } from '../shaders/grass';
import { MeadowTerrain } from '../shaders/terrain';
import type { Vec3 } from '../../../lib/math/math';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { WindFrame } from '../objects/wind';
import { TUNED } from '../tuning';

/** 잎 하나의 마디 수. 마디마다 정점 두 개, 끝에 하나다. 키가 커서 휜 모양이 매끄럽도록 5마디다. */
const SEGMENTS = 5;

/**
 * 잎의 모양. 키는 캐릭터 몸(중심 높이 약 1.3)에 닿는 풀숲 높이다 (2026-11-28 사용자 요청, 0.35~0.8에서 키움).
 * `pushReach`는 몸이 잎을 눕히는 수평 거리(몸 반지름의 배수)로, 캐릭터 둘레가 풀숲 속에서 트여 보이게 한다.
 * 잎 색의 채도(`saturation`)는 흐린 날의 회색 빛에 맞춰 낮춘다. 먼 잎이 녹아드는 땅 색도 같이 낮춘다.
 * 값은 튜닝(`tuning.ts`의 grass: 키·폭·밀어내기·색·채도·녹는 거리)이고, 층이 프레임마다 uniform으로 옮긴다.
 */
export const GRASS_BLADE = TUNED.grass;

/**
 * 잔디 격자. 가까울수록 촘촘하고, 멀수록 성기고 잎이 넓다. 이웃 격자는 카메라 거리 `band`로 몫을 나눠 맞물린다.
 * 격자 가운데는 카메라에서 바라보는 쪽으로 `ahead`만큼 앞이다.
 */
export const GRASS_RINGS = [
  { spacing: 0.13, size: 320, ahead: 15, band: [-2, -1, 16, 21], widthScale: 1 },
  { spacing: 0.4, size: 260, ahead: 40, band: [16, 21, 46, 54], widthScale: 2.6 },
  { spacing: 1.0, size: 220, ahead: 90, band: [46, 54, 110, 130], widthScale: 6 },
] as const;

/** 카메라 수평 거리(`GRASS_BLADE.colorFade`): 이 사이에서 잎 색이 땅 색으로 녹아든다. 그 너머는 안개가 땅과 함께 덮는다. */

/** 밑동에서 끝으로 가며 가늘어지는 잎 하나 */
function bladeGeometry(): InstancedBufferGeometry {
  const position: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const t = i / SEGMENTS;
    position.push(-0.5, t, 0, 0.5, t, 0);
  }
  position.push(0, 1, 0);
  const index: number[] = [];
  for (let i = 0; i < SEGMENTS - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const last = (SEGMENTS - 1) * 2;
  index.push(last, last + 1, SEGMENTS * 2);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  return geometry;
}

/**
 * 초원 잔디를 그린다. 잔디는 버퍼에 담지 않고, 정점 셰이더가 격자 칸의 월드 좌표에서 해시로 잎을 만든다.
 * 그래서 초원이 아무리 넓어도 카메라 둘레 격자 셋만큼(약 21만 8천 칸)만 그린다. 바람은 정점 셰이더가 휜다.
 */
export class GrassLayer implements RenderLayer {
  readonly object = new Group();
  private readonly meshes: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>[];
  private readonly rings: { frame: MeadowFrame; terrain: MeadowTerrain; u: GrassUniforms }[];
  private wind: WindFrame | undefined;
  private pusher: { center: Vec3; radius: number } | undefined;
  private swellTime = 0;

  /** @param groundColor 잔디 아래 땅의 색 (선형 RGB). 먼 잎이 이 색을 받은 땅으로 녹아든다. */
  constructor(private readonly groundColor: Vec3) {
    this.rings = [];
    this.meshes = GRASS_RINGS.map((ring) => {
      const geometry = bladeGeometry();
      geometry.instanceCount = ring.size * ring.size;
      const state = { frame: new MeadowFrame(), terrain: new MeadowTerrain(), u: createGrassUniforms() };
      this.rings.push(state);
      const material = createGrassMaterial(ring, state.frame, state.terrain, state.u);
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    });
  }

  /** 이번 프레임의 바람, 잔디를 밀어내는 몸, 땅 너울의 시각. 씬이 `frame`을 만들 때 넘긴다. */
  set(wind: WindFrame, pusher: { center: Vec3; radius: number }, swellTime: number): void {
    this.wind = wind;
    this.pusher = pusher;
    this.swellTime = swellTime;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const [cx, , cz] = camera.position;
    const fx = camera.target[0] - cx;
    const fz = camera.target[2] - cz;
    const fl = Math.hypot(fx, fz) || 1;
    const forward = [fx / fl, fz / fl];
    // 먼 잎이 녹아드는 색: 해를 정면으로 받은 땅의 툰 색 (밝은 단계 + 앰비언트)
    const ambient = environment.groundColor.map((g, i) => g * 0.4 + environment.skyColor[i] * 0.6);
    const lit = this.groundColor.map((c, i) => c * (environment.lightColor[i] / Math.PI + ambient[i]));
    const luma = 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2];
    const fade = lit.map((c) => luma + (c - luma) * GRASS_BLADE.saturation);

    GRASS_RINGS.forEach((ring, index) => {
      const { frame, terrain, u } = this.rings[index];
      frame.update(camera, environment);
      terrain.update(this.swellTime);
      u.cameraForward.value.set(forward[0], forward[1]);
      // 칸에 맞춰 옮겨야 잎이 카메라를 따라 미끄러지지 않는다.
      u.gridCenter.value.set(Math.round((cx + forward[0] * ring.ahead) / ring.spacing), Math.round((cz + forward[1] * ring.ahead) / ring.spacing));
      u.fadeColor.value.fromArray(fade);
      // 튜닝 값 (편집기에서 바꾸면 다음 프레임에 보인다)
      const blade = GRASS_BLADE;
      u.height.value.set(blade.height[0], blade.height[1], blade.tallHeight[0], blade.tallHeight[1]);
      u.tallChance.value = blade.tallChance;
      u.width.value.fromArray(blade.width);
      u.pushReach.value = blade.pushReach;
      u.saturation.value = blade.saturation;
      u.rootColor.value.fromArray(blade.rootColor);
      u.tipColor.value.fromArray(blade.tipColor);
      u.colorFade.value.fromArray(blade.colorFade);
      const wind = this.wind;
      if (wind) {
        u.time.value = wind.time;
        u.windDir.value.set(wind.direction[0], wind.direction[1]);
        u.windStrength.value = wind.strength;
        u.gustTravel.value = wind.gustTravel;
      }
      const p = this.pusher;
      if (p) u.pusher.value.set(p.center[0], p.center[1], p.center[2], p.radius);
    });
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
