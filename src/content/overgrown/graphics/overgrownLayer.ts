import {
  Box3,
  CanvasTexture,
  Color,
  DepthTexture,
  Group,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  RenderTarget,
  SRGBColorSpace,
  Vector3,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
  type BufferGeometry,
  type Material,
} from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { defineEditScene } from '../../../lib/editable';
import { RayPicker } from '../../../lib/editable/graphics/rayPicker';
import { createHandheldModel, type HandheldModel } from '../../../lib/handheld/graphics/handheldModel';
import type { HandheldSkin } from '../../../lib/handheld/graphics/skin';
import { BEZEL, BODY, MODEL_SCALE, SCREEN, toModel } from '../../../lib/handheld/layout';
import { createRandom } from '../../../lib/math/random';
import { createRansomCanvas } from '../../../lib/ransomText';
import { editableObjects, followTuning, spawnLayout, type KindDef, type KindSpec, type Kinds, type Spot } from '../../../lib/sceneObjects';
import { PBR_SCREEN_LIGHTS, SURFACE_KINDS, type PbrOptions, type SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import type { FrameView } from '../../../runtime/frame';
import type { Graphics, RenderLayer } from '../../../runtime/render/graphics';
import { DEVICE, DEVICE_HALF_DEPTH, DEVICE_HALF_WIDTH } from '../objects/device';
import { groundHeight, onIsland } from '../objects/terrain';
import { KIND_SPECS, LAYOUT, SPACES, type LogShape, type RockShape, type SproutShape } from '../placement';
import { OVERGROWN_TUNING, TUNED } from '../tuning';
import { GREENS, leafInstances, type Leaf } from './foliage';
import { createGrowth } from './growth';
import { createLcdCanvas } from './lcd';
import { islandGeometry, leafGeometry, logGeometry, rockGeometry, tuftGeometry } from './shapes';

/** 게임기 너비 1이 9cm (플라스틱 결의 크기) */
const DEVICE_METERS = 0.09;
const SHADOW_SIZE = 2048;
/** 그림자가 덮는 반 너비 (섬 전체) */
const SHADOW_HALF = 2.2;
const GRASS_TUFTS = 4200;

const linear = (hex: number): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/**
 * 풀밭 섬과 게임기, 그 위에 자란 것들을 그리는 층 (docs/content/overgrown.md).
 * 큰 오브제는 배치 파일(`layout.json`)에서 만들고, 게임기에 붙은 것은 게임기 무리 안에 겉면 좌표로 둔다.
 */
export class OvergrownLayer implements RenderLayer {
  readonly object = new Group();
  private readonly disposables = new Set<{ dispose(): void }>();
  private readonly stops: (() => void)[] = [];
  private readonly sunColor = new Vector3();
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly sky = new Vector3();
  private readonly ground = new Vector3();
  private readonly shadowCamera = new OrthographicCamera(-SHADOW_HALF, SHADOW_HALF, SHADOW_HALF, -SHADOW_HALF, 0.5, 12);
  private readonly shadowMatrix = new Matrix4();
  private readonly shadowTarget: RenderTarget;
  private readonly depthOnly = new MeshBasicNodeMaterial({ colorWrite: false });
  private readonly shadowDirection = new Vector3(Number.NaN, 0, 0);
  private shadowDirty = true;
  private readonly glow = {
    positions: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
    normals: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3(0, 0, 1)),
    colors: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  };
  private readonly lights: SceneLights;
  /** 편집기 고르기가 쓰는, 지난 프레임과 같은 카메라 */
  private readonly pickCamera = new PerspectiveCamera();
  private readonly leafShapes = {
    leaf: leafGeometry(0.62, 0.3, 0.22),
    broad: leafGeometry(0.36, 0.35, 0.55, 12),
    blade: leafGeometry(0.2, 0.4, 0.5, 9),
    tuft: tuftGeometry(),
  };
  private readonly foliage: Material;
  private model: HandheldModel | null = null;

  constructor(private readonly graphics: Graphics) {
    const depth = new DepthTexture(SHADOW_SIZE, SHADOW_SIZE);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shadowTarget = new RenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthTexture: depth, depthBuffer: true, count: 0 });
    this.lights = {
      sun: {
        direction: this.sunDirection,
        color: this.sunColor,
        shadow: { texture: depth, matrix: this.shadowMatrix, bias: 0.0006, normalBias: 0.008, texel: 1 / SHADOW_SIZE },
      },
      ambient: { sky: this.sky, ground: this.ground },
      panels: { count: 1, ...this.glow, size: 0.35 },
    };
    this.foliage = this.material({ roughness: 0.62 });
    for (const shape of Object.values(this.leafShapes)) this.disposables.add(shape);

    this.object.add(this.createIsland());
    const kinds = this.kinds();
    const objects = spawnLayout<Group>(LAYOUT, kinds, TUNED.objects);
    for (const o of objects) {
      o.instance.name = o.id;
      this.object.add(o.instance);
    }
    this.stops.push(followTuning(OVERGROWN_TUNING, 'objects', objects, kinds, () => (this.shadowDirty = true)));

    const picker = new RayPicker();
    const targets = objects.map((o) => ({ id: o.id, object: o.instance }));
    const editables = editableObjects(objects, { kinds, spaces: SPACES, page: 'objects', group: '섬 위 오브제' });
    this.stops.push(
      defineEditScene({
        content: 'overgrown',
        canvas: () => (graphics.canvas.isConnected ? graphics.canvas : null),
        viewProjection: () => graphics.viewProjection(),
        pick: (x, y, limit) => picker.pick(this.object, this.pickCamera, targets, x, y, limit),
        objects: () => editables,
      }),
    );
  }

  update({ camera, environment }: FrameView): void {
    const l = TUNED.light;
    this.sunDirection.set(...environment.lightDirection);
    this.sunColor.set(...l.sunColor).multiplyScalar(l.sunStrength);
    this.sky.set(...l.sky).multiplyScalar(l.ambient);
    this.ground.set(...l.ground).multiplyScalar(l.ambient);
    this.updateGlow();

    const pick = this.pickCamera;
    const { clientWidth, clientHeight } = this.graphics.canvas;
    pick.fov = (camera.fovY * 180) / Math.PI;
    pick.aspect = clientWidth / Math.max(1, clientHeight);
    pick.near = camera.near;
    pick.far = camera.far;
    pick.position.set(...camera.position);
    pick.lookAt(...camera.target);
    pick.updateProjectionMatrix();
    pick.updateMatrixWorld();
  }

  /** 액정이 앞을 비추는 초록빛: 게임기를 옮기면 따라간다 */
  private updateGlow(): void {
    if (!this.model) return;
    const { root } = this.model;
    root.updateWorldMatrix(true, false);
    const [x, y] = toModel(SCREEN.x + SCREEN.width / 2, SCREEN.y + SCREEN.height / 2);
    this.glow.positions[0].set(x, y, BEZEL.depth).applyMatrix4(root.matrixWorld);
    this.glow.normals[0].set(0, 0, 1).transformDirection(root.matrixWorld);
    this.glow.colors[0].set(0.45, 1, 0.22).multiplyScalar(TUNED.light.screenGlow);
  }

  /** 해 그림자: 해 방향이나 자리가 바뀔 때만 깊이 그림을 다시 그린다 */
  prepare(renderer: WebGPURenderer): void {
    if (!this.shadowDirty && this.shadowDirection.equals(this.sunDirection)) return;
    this.shadowDirty = false;
    this.shadowDirection.copy(this.sunDirection);
    const camera = this.shadowCamera;
    const gpu = renderer.coordinateSystem === WebGPUCoordinateSystem;
    camera.coordinateSystem = gpu ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
    camera.position.copy(this.sunDirection).multiplyScalar(6);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    // 깊이 그림은 행이 위부터라 y를 뒤집는다. 깊이는 WebGPU면 0~1 그대로다
    const [z, w] = gpu ? [1, 0] : [0.5, 0.5];
    this.shadowMatrix.set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, z, w, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    const swapped: [Mesh, Material | Material[]][] = [];
    const hidden: Object3D[] = [];
    this.object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if ((o.material as Material).transparent) {
        hidden.push(o);
        return;
      }
      swapped.push([o, o.material]);
      o.material = this.depthOnly;
    });
    for (const o of hidden) o.visible = false;
    try {
      renderer.setRenderTarget(this.shadowTarget);
      renderer.clear();
      renderer.render(this.object as never, camera);
    } finally {
      for (const [mesh, material] of swapped) mesh.material = material;
      for (const o of hidden) o.visible = true;
    }
  }

  // ---------- 재질과 메시 ----------

  private material(options: PbrOptions): Material {
    const material = createPbrNodeMaterial({ ...options, lights: this.lights });
    this.disposables.add(material);
    return material;
  }

  private mesh(geometry: BufferGeometry, material: Material): Mesh {
    this.disposables.add(geometry);
    return new Mesh(geometry, material);
  }

  private leaves(shape: keyof OvergrownLayer['leafShapes'], leaves: readonly Leaf[], palette: readonly number[]): Mesh {
    const mesh = leafInstances(this.leafShapes[shape], this.foliage, leaves, palette);
    this.disposables.add(mesh);
    return mesh;
  }

  // ---------- 큰 오브제 ----------

  private kinds(): Kinds {
    const place = (group: Group, [x, y, turn, scale, height]: Spot) => {
      group.position.set(x, groundHeight(x, -y) + height, -y);
      group.rotation.y = turn;
      group.scale.setScalar(scale);
    };
    const kind = <P>(spec: KindSpec<P>, build: (params: P) => Group): KindDef<P, Group> => ({
      ...spec,
      build({ params }, spot) {
        const group = build(params);
        place(group, spot);
        return group;
      },
      place,
      bounds(group) {
        group.updateWorldMatrix(true, true);
        const box = new Box3();
        const toGroup = group.matrixWorld.clone().invert();
        const part = new Box3();
        group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.geometry.computeBoundingBox();
          // 인스턴스(잎)는 상자에서 뺀다: 큰 오브제의 몸만 둘러싼다
          if ((o as { isInstancedMesh?: boolean }).isInstancedMesh) return;
          box.union(part.copy(o.geometry.boundingBox!).applyMatrix4(new Matrix4().multiplyMatrices(toGroup, o.matrixWorld)));
        });
        if (box.isEmpty()) box.set(new Vector3(-0.25, 0, -0.25), new Vector3(0.25, 0.4, 0.25));
        return { min: box.min.toArray(), max: box.max.toArray(), matrix: group.matrixWorld.elements };
      },
    });
    const stone = this.material({ baseColor: linear(0x6f7391), surface: SURFACE_KINDS.plaster });
    const bark = this.material({ baseColor: linear(0x8f4b2c), roughness: 0.85 });
    const wood = this.material({ baseColor: linear(0xd39a5e), roughness: 0.8 });
    return {
      handheld: kind(KIND_SPECS.handheld, () => this.createDevice()),
      rock: kind<RockShape>(KIND_SPECS.rock, (params) => new Group().add(this.mesh(rockGeometry(params), stone), this.rockMoss(params))),
      log: kind<LogShape>(KIND_SPECS.log, (params) => {
        const shape = logGeometry(params);
        const body = new Group().add(this.mesh(shape.bark, bark), this.mesh(shape.wood, wood), this.logMoss(params));
        // 아래쪽 3분의 1이 땅에 잠긴다
        body.position.y = params.radius * 0.35;
        return new Group().add(body);
      }),
      sprout: kind<SproutShape>(KIND_SPECS.sprout, (params) => this.createSprout(params)),
    };
  }

  private createIsland(): Group {
    const { top, soil } = islandGeometry();
    const random = createRandom(42);
    const [deviceX, deviceY] = TUNED.objects.handheld as Spot;
    const tufts: Leaf[] = [];
    while (tufts.length < GRASS_TUFTS) {
      const x = (random() * 2 - 1) * 1.35;
      const z = (random() * 2 - 1) * 1.35;
      if (!onIsland(x, z, -0.02)) continue;
      // 게임기 밑동 속은 비우고, 둘레는 기대어 조금 높이 자란다
      const near = Math.hypot(Math.max(0, Math.abs(x - deviceX) - DEVICE_HALF_WIDTH), Math.max(0, Math.abs(z + deviceY) - DEVICE_HALF_DEPTH));
      if (near < 0.012) continue;
      const height = (0.06 + random() * 0.06) * (1 + 1.1 * Math.exp(-near * 12));
      // 가장자리 풀은 밖으로 넘친다
      const outward = onIsland(x, z, 0.1) ? 0.12 : 0.5 + random() * 0.6;
      const r = Math.hypot(x, z) || 1;
      const up = new Vector3((x / r) * outward + (random() - 0.5) * 0.3, 1, (z / r) * outward + (random() - 0.5) * 0.3).normalize();
      tufts.push({ position: new Vector3(x, groundHeight(x, z) - 0.008, z), up, spin: random() * 6.3, scale: [height * 1.1, height, height * 1.1], tint: 0.42 + 0.3 * Math.sin(x * 5.1 + 1) * Math.cos(z * 4.3) + (random() - 0.5) * 0.6 });
    }
    return new Group().add(
      this.mesh(top, this.material({ baseColor: linear(0x3c6a2f), surface: SURFACE_KINDS.foliage })),
      this.mesh(soil, this.material({ baseColor: linear(0x5b3a2a), surface: SURFACE_KINDS.clay })),
      this.leaves('tuft', tufts, GREENS.grass),
    );
  }

  private createSprout({ seed, leaves, length, tone }: SproutShape): Group {
    const random = createRandom(seed);
    const spots = Array.from({ length: leaves }, (_, i): Leaf => {
      const a = (i / leaves) * Math.PI * 2 + random() * 0.5;
      // 안쪽 잎일수록 곧게 선다
      const rise = 0.45 + (i % 3) * 0.38 + random() * 0.15;
      const forward = new Vector3(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise));
      const size = length * (0.75 + random() * 0.3);
      return { position: new Vector3(Math.cos(a) * 0.02, -0.01, Math.sin(a) * 0.02), up: new Vector3(0, 1, 0), forward, scale: [size, size, size], tint: random() };
    });
    return new Group().add(this.leaves(tone === 'deep' ? 'broad' : 'blade', spots, GREENS[tone]));
  }

  /** 돌 윗면 한쪽의 이끼 */
  private rockMoss({ seed, size }: RockShape): Mesh {
    const random = createRandom(seed + 100);
    const cx = (random() - 0.5) * size[0] * 0.3;
    const cz = (random() - 0.5) * size[2] * 0.3;
    const spots = Array.from({ length: 46 }, (): Leaf => {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 0.24;
      const position = new Vector3(cx + Math.cos(a) * r * size[0], size[1] * 0.69, cz + Math.sin(a) * r * size[2]);
      return { position, up: new Vector3(0, 1, 0), spin: random() * 6.3, scale: [0.045, 0.03, 0.045], tint: random() };
    });
    return this.leaves('tuft', spots, GREENS.moss);
  }

  /** 통나무 등의 이끼 */
  private logMoss({ length, radius }: LogShape): Mesh {
    const random = createRandom(77);
    const spots = Array.from({ length: 170 }, (): Leaf => {
      const x = (random() - 0.5) * length * 0.92;
      const a = (random() - 0.5) * 1.5 - 0.35 + Math.sin(x * 7) * 0.35;
      const up = new Vector3(0, Math.cos(a), Math.sin(a));
      return { position: up.clone().multiplyScalar(radius).setX(x), up, spin: random() * 6.3, scale: [0.045, 0.032, 0.045], tint: random() };
    });
    return this.leaves('tuft', spots, GREENS.moss);
  }

  /** 묻힌 게임기와 붙어 자란 것. 밑동 가운데가 원점이다 */
  private createDevice(): Group {
    const skin: HandheldSkin = {
      plastic: ({ color, finish = 'flat', roughness = 0.5, glow }) =>
        this.material({
          baseColor: linear(color),
          roughness,
          ...(glow ? { emissive: linear(glow.color).map((v) => v * glow.strength) as [number, number, number] } : {}),
          surface: { rough: SURFACE_KINDS.plastic, glossy: SURFACE_KINDS.glossyPlastic, lens: SURFACE_KINDS.glass, flat: -1 }[finish],
          metersPerUnit: DEVICE_METERS,
          opacity: finish === 'lens' ? 0.14 : 1,
        }),
      picture: (canvas, transparent) => {
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
        const material = new MeshBasicMaterial({ map: texture, toneMapped: false, ...(transparent ? { transparent: true, depthWrite: false } : {}) });
        this.disposables.add(texture).add(material);
        return { material, texture };
      },
    };
    const model = createHandheldModel(skin, {
      lcdCanvas: createLcdCanvas(),
      titleCanvas: createRansomCanvas('Slop Blog', { letterSize: 72 }),
      depth: DEVICE.depth,
    });
    model.root.traverse((o) => {
      if (o instanceof Mesh) this.disposables.add(o.geometry);
    });
    model.root.position.set(0, (BODY.height * MODEL_SCALE) / 2 - DEVICE.buried, DEVICE_HALF_DEPTH);
    this.model = model;
    const growth = createGrowth({
      bark: this.material({ baseColor: linear(0x70452f), roughness: 0.85 }),
      red: this.material({ baseColor: linear(0xd5342b), roughness: 0.32 }),
      cream: this.material({ baseColor: linear(0xf0dfc0), roughness: 0.7 }),
      orange: this.material({ baseColor: linear(0xb9541d), roughness: 0.6 }),
      pale: this.material({ baseColor: linear(0xe0a45c), roughness: 0.7 }),
      mesh: (geometry, material) => this.mesh(geometry, material),
      leaves: (shape, leaves, palette) => this.leaves(shape, leaves, palette),
    });
    const body = new Group().add(model.root, ...growth);
    body.rotation.set(-DEVICE.leanBack, 0, DEVICE.leanSide);
    return new Group().add(body);
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    for (const item of this.disposables) item.dispose();
    this.depthOnly.dispose();
    this.shadowTarget.depthTexture?.dispose();
    this.shadowTarget.dispose();
  }
}
