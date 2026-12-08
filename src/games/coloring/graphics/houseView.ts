import {
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DepthTexture,
  DoubleSide,
  GLSL3,
  Group,
  IcosahedronGeometry,
  Matrix4,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { createOutlineMaterial, resolveShading, SURFACE_KINDS } from '../../../lib/shading';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import paintVert from '../shaders/paint.vert?raw';
import paintFrag from '../shaders/paint.frag?raw';
import skyVert from '../shaders/sky.vert?raw';
import skyFrag from '../shaders/sky.frag?raw';
import beamVert from '../shaders/beam.vert?raw';
import beamFrag from '../shaders/beam.frag?raw';
import {
  DOOR,
  doorOpenness,
  type Feature,
  LAMP_LIGHTS,
  lampPosition,
  lampFlicker,
  type MoverPose,
  type PaintPart,
  type PartGeometry,
  SKY_RADIUS,
  type Solid,
  SUN_DIRECTION,
  SUN_DISTANCE,
  walkerPose,
  WALKERS,
} from '../house';
import type { FreeCamera } from '../freeCamera';
import type { Rgb } from '../palette';
import { COLORING_TUNING, TUNED } from '../tuning';
import { FURNITURE_KIND_SPECS, FURNITURE_LAYOUT, FURNITURE_SPACES, type FurnitureKey } from '../furnitureLayout';
import { editableObjects, followTuning, spawnLayout, type KindDef, type Kinds, type KindSpec } from '../../../lib/sceneObjects';
import { defineEditScene, type Bounds, type CameraPose as EditorPose, type Vec3 } from '../../../lib/editable';

/** 방 안 가구 하나: 그 가구의 칠할 조각 메시들 */
interface Furniture {
  readonly key: FurnitureKey;
  readonly meshes: readonly Mesh[];
}

/** 칠하기 셰이더. 툰 음영은 공용 조각(`lib/shading`의 `toonShade`)을 쓴다. */
const PAINT_FRAGMENT_SHADER = resolveShading(paintFrag);

const CONFETTI_COUNT = 180;
/** 세로 시야 (도). 세로로 긴 화면에서는 가로 시야가 MIN_HORIZONTAL_FOV가 되도록 MAX_VERTICAL_FOV까지 넓힌다. */
const VERTICAL_FOV = 55;
const MIN_HORIZONTAL_FOV = 62;
const MAX_VERTICAL_FOV = 95;
const CONFETTI_SECONDS = 4.5;
/**
 * 칠하지 않은 종이색과 선 색, 해를 칠하기 전 해 질 녘 빛과 하늘의 해 쪽 노을빛 (sRGB).
 * 튜닝 값(`tuning.ts`의 environment) 배열 그 자체다. 선 굵기와 셰이더 세기도 튜닝이다.
 */
const PAPER: Rgb = TUNED.environment.paper;
const INK: Rgb = TUNED.environment.ink;
const DUSK_LIGHT: Rgb = TUNED.environment.duskLight;
const SUN_GLOW: Rgb = TUNED.environment.sunGlow;

/** 그림자 지도 크기 (px)와 그림자를 그리는 범위 (빛 쪽에서 본 반 너비, m) */
const SHADOW_SIZE = 2048;
const SHADOW_HALF = 17;
/** 해를 다 칠한 뒤 그림자가 짙어지는 시간 (초) */
const SHADOW_FADE_SECONDS = 1.6;
/** 눈이 튀어나오는 시간, 눈 깜빡임 간격과 길이 (초) */
const EYES_POP_SECONDS = 0.5;
const BLINK_EVERY = 3.4;
const BLINK_SECONDS = 0.14;

const srgb = (rgb: Rgb) => new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);

interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  flutter: number;
  size: number;
}

/** 칠한 조각 하나의 그리기 상태 */
interface PaintMesh {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly part: PaintPart;
  /** 메시 자체 좌표의 경계 상자 (번질 거리 계산) */
  readonly bounds: Box3;
  color: Rgb;
  painted: boolean;
}

// ─── 지오메트리 ──────────────────────────────────────────────

/** 기본 도형 하나의 지오메트리 (주인 자리 기준) */
function solidGeometry(solid: Solid): BufferGeometry {
  let geometry: BufferGeometry;
  if ('box' in solid) geometry = new BoxGeometry(...solid.box);
  else if ('cylinder' in solid) geometry = new CylinderGeometry(...solid.cylinder, 18);
  else if ('sphere' in solid) geometry = new SphereGeometry(solid.sphere, 18, 12);
  else if ('blob' in solid) geometry = new IcosahedronGeometry(solid.blob, 1);
  else geometry = new CapsuleGeometry(...solid.capsule, 4, 12);
  if ('rotation' in solid && solid.rotation) geometry.rotateX(solid.rotation[0]).rotateY(solid.rotation[1]).rotateZ(solid.rotation[2]);
  geometry.translate(...solid.at);
  // 합치려면 모두 인덱스가 없어야 한다 (다면체는 인덱스가 없다).
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

/** 조각 모양마다의 지오메트리 */
function partGeometry(geometry: PartGeometry): BufferGeometry {
  switch (geometry.kind) {
    case 'sky':
      return new SphereGeometry(SKY_RADIUS, 48, 24);
    case 'sun': {
      const [x, y, z] = SUN_DIRECTION;
      return new SphereGeometry(18, 32, 16).translate(x * SUN_DISTANCE, y * SUN_DISTANCE, z * SUN_DISTANCE);
    }
    case 'disc':
      return new CircleGeometry(geometry.radius, 64).rotateX(-Math.PI / 2).translate(0, geometry.y, 0);
    case 'solids': {
      const list = geometry.solids.map(solidGeometry);
      return list.length === 1 ? list[0] : mergeGeometries(list);
    }
  }
}

/** 테두리 껍데기: 꼭짓점을 합쳐 부드러운 법선을 만든다. */
function hullGeometry(geometry: BufferGeometry): BufferGeometry {
  const plain = new BufferGeometry();
  plain.setAttribute('position', geometry.getAttribute('position'));
  if (geometry.index) plain.setIndex(geometry.index);
  const merged = mergeVertices(plain, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

// ─── 보기 ────────────────────────────────────────────────

/**
 * 색칠 놀이의 3D 장면을 three.js로 그린다. 조각마다 메시 하나와 셰이더 재질 하나를 두고, 칠하면 그 재질의 uniform만 바꾼다.
 * 누르기는 화면 좌표에서 광선을 쏘아 가장 가까운 조각을 찾는다. 다 칠하면 화면 위에 색종이를 뿌린다.
 */
export class HouseView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(VERTICAL_FOV, 1, 0.3, 1200);
  private readonly overlay = new Scene();
  private readonly overlayCamera = new OrthographicCamera(0, 1, 1, 0, -10, 10);
  private readonly paints: PaintMesh[] = [];
  private readonly pickables: Mesh[] = [];
  private readonly raycaster = new Raycaster();
  private readonly people: Group[] = [];
  /** 문 경첩. 문을 칠하면 돌아 열린다. */
  private readonly hinge = new Group();
  /** 문을 칠한 시각 (`time` 기준 초), 아직이면 `null`. 일시 정지해도 문은 열린다. */
  private doorPaintedAt: number | null = null;
  private readonly confetti: InstancedMesh;
  private readonly pieces: Confetti[] = [];
  private readonly dummy = new Object3D();
  private readonly start = performance.now();
  private readonly resolution = new Vector2(1, 1);
  private width = 1;
  private height = 1;
  private celebratedAt = -Infinity;
  private elapsed = 0;

  // ── 다 칠하면 살아나는 물체 ──
  /** 해를 다 칠한 시각, 아직이면 `null` */
  private shadowAt: number | null = null;
  private readonly shadowTarget: WebGLRenderTarget;
  private readonly shadowCamera = new OrthographicCamera(-SHADOW_HALF, SHADOW_HALF, SHADOW_HALF, -SHADOW_HALF, 1, 100);
  private readonly shadowMaterial = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
  /** 그림자 지도에 그리지 않는 메시 (하늘·해·땅·방 안·빛줄기) */
  private readonly shadowHidden: Object3D[] = [];
  /** 조명마다 켠 시각, 아직이면 `null` */
  private readonly lampAt: (number | null)[] = LAMP_LIGHTS.map(() => null);
  private readonly beams: (Mesh<BufferGeometry, ShaderMaterial> | null)[] = [];
  /** 사람마다 눈이 생긴 시각, 말이 끝나는 시각 */
  private readonly eyesAt: (number | null)[] = WALKERS.map(() => null);
  private readonly talkUntil: number[] = WALKERS.map(() => -Infinity);
  /** 편집기 연결을 뗀다 (치울 때) */
  private readonly stopEditing: (() => void)[] = [];
  /** 편집기 자유 카메라 자리 (docs/analysis/tuningEditor.md "카메라 바꾸기"). 있으면 걷는 카메라 대신 이 자리로 그린다 */
  private editorPose: EditorPose | null = null;
  /** 마지막으로 그린 걷는 카메라 자리 (자유 카메라를 처음 켤 때 여기서 시작한다) */
  private playerPose: { position: Vec3; forward: Vec3 } | null = null;
  private readonly eyes: Group[] = [];

  /** 하늘의 해 쪽 노을빛. 해를 칠하면 그 색이 섞인다. */
  private readonly skySunColor = new Vector3(...SUN_GLOW);
  /** 해에 칠한 색, 아직이면 `null`. 빛과 노을빛을 프레임마다 튜닝 값과 섞어 만든다. */
  private sunPaint: Rgb | null = null;
  /** 모든 칠하기 재질이 함께 쓰는 uniform */
  private readonly shared = {
    uTime: { value: 0 },
    uHint: { value: 0 },
    // 툰 음영의 빛은 해(뒤쪽)가 아니라 처음 시점의 왼쪽 위 앞에서 온다. 역광이면 칠한 색이 어둡게 묻혀서다.
    uLightDir: { value: new Vector3().fromArray(TUNED.environment.lightDir).normalize() },
    uLightColor: { value: new Vector3(...DUSK_LIGHT) },
    uHintColor: { value: TUNED.environment.hintColor },
    // 칠하기 셰이더의 세기 (튜닝 paint)
    uExposure: COLORING_TUNING.uniform('paint', 'exposure'),
    uSunLight: COLORING_TUNING.uniform('paint', 'sunLight'),
    uSkyAmbient: { value: TUNED.paint.skyAmbient },
    uGroundAmbient: { value: TUNED.paint.groundAmbient },
    uRoomSky: { value: TUNED.paint.roomSky },
    uRoomGround: { value: TUNED.paint.roomGround },
    uAmbient: COLORING_TUNING.uniform('paint', 'ambient'),
    uRoomSun: COLORING_TUNING.uniform('paint', 'roomSun'),
    uBump: COLORING_TUNING.uniform('paint', 'bump'),
    uPaperDetail: COLORING_TUNING.uniform('paint', 'paperDetail'),
    uLampStrength: COLORING_TUNING.uniform('paint', 'lampStrength'),
    uLightTint: COLORING_TUNING.uniform('paint', 'lightTint'),
    uGlowBoost: COLORING_TUNING.uniform('paint', 'glow'),
    uSpreadSeconds: COLORING_TUNING.uniform('paint', 'spreadSeconds'),
    uSpreadRim: COLORING_TUNING.uniform('paint', 'spreadRim'),
    uShadowDark: COLORING_TUNING.uniform('paint', 'shadowDark'),
    uShadowTint: { value: TUNED.paint.shadowTint },
    uHintAmount: COLORING_TUNING.uniform('paint', 'hint'),
    uShadowMap: { value: null as DepthTexture | null },
    uShadowMatrix: { value: new Matrix4() },
    uShadow: { value: 0 },
    uShadowTexel: { value: new Vector2(1 / SHADOW_SIZE, 1 / SHADOW_SIZE) },
    uLampPos: { value: LAMP_LIGHTS.map((lamp) => new Vector3(...lampPosition(lamp))) },
    uLampColor: { value: LAMP_LIGHTS.map(() => new Vector3(1, 1, 1)) },
    uLampOn: { value: LAMP_LIGHTS.map(() => 0) },
    uLampCone: { value: LAMP_LIGHTS.map((lamp) => lamp.cone) },
    uLampRange: { value: LAMP_LIGHTS.map((lamp) => lamp.range) },
    uLampInside: { value: LAMP_LIGHTS.map((lamp) => (lamp.inside ? 1 : 0)) },
  };

  constructor(
    canvas: HTMLCanvasElement,
    parts: readonly PaintPart[],
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(srgb(PAPER));
    this.renderer.autoClear = false;
    this.camera.rotation.order = 'YXZ';

    const outlineMaterial = createOutlineMaterial({ thickness: COLORING_TUNING.uniform('outline', 'thickness'), resolution: this.resolution, ink: { value: INK } });
    const ink = new MeshBasicMaterial({ color: srgb(INK) });
    const eyeGeometry = new SphereGeometry(0.05, 12, 8);
    const shineGeometry = new SphereGeometry(0.016, 8, 6);
    const shineMaterial = new MeshBasicMaterial({ color: 0xffffff });
    this.people = WALKERS.map((walker) => {
      const group = new Group();
      group.scale.setScalar(walker.height);
      this.scene.add(group);
      // 눈: 머리 앞(나아가는 쪽 +x)에 둘. 다 칠하기 전에는 크기 0
      const eyes = new Group();
      eyes.position.set(0.215, 1.66, 0);
      for (const side of [-1, 1]) {
        const eye = new Mesh(eyeGeometry, ink);
        eye.position.set(0, 0, side * 0.095);
        eye.scale.set(0.7, 1.15, 1);
        // 반짝이는 점
        const shine = new Mesh(shineGeometry, shineMaterial);
        shine.position.set(0.035, 0.022, -0.012);
        eye.add(shine);
        eyes.add(eye);
      }
      eyes.scale.setScalar(0);
      group.add(eyes);
      this.eyes.push(eyes);
      return group;
    });

    // 그림자 지도: 빛 쪽에서 본 깊이만 그린다.
    const depth = new DepthTexture(SHADOW_SIZE, SHADOW_SIZE);
    this.shadowTarget = new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthTexture: depth, depthBuffer: true });
    this.shared.uShadowMap.value = depth;
    this.shadowCamera.position.copy(this.shared.uLightDir.value).multiplyScalar(45);
    this.shadowCamera.lookAt(0, 0, 0);
    this.shadowCamera.updateMatrixWorld();
    this.shared.uShadowMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(this.shadowCamera.projectionMatrix)
      .multiply(this.shadowCamera.matrixWorldInverse);

    // 바깥 조명의 빛줄기 (방 안 스탠드는 빛만 비춘다)
    LAMP_LIGHTS.forEach((lamp) => {
      if (lamp.inside) {
        this.beams.push(null);
        return;
      }
      const height = lamp.position[1];
      const beam = new Mesh(
        new CylinderGeometry(0.22, 2.9, height, 28, 1, true),
        new ShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: beamVert,
          fragmentShader: beamFrag,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          side: DoubleSide,
          uniforms: {
            uColor: { value: new Vector3(1, 1, 1) },
            uOn: { value: 0 },
            uStrength: COLORING_TUNING.uniform('beam', 'strength'),
            uFalloff: COLORING_TUNING.uniform('beam', 'falloff'),
          },
        }),
      );
      beam.position.set(lamp.position[0], height / 2, lamp.position[2]);
      beam.visible = false;
      this.scene.add(beam);
      this.beams.push(beam);
      this.shadowHidden.push(beam);
    });
    this.hinge.position.set(...DOOR.hinge);
    this.scene.add(this.hinge);

    parts.forEach((part, i) => {
      const geometry = partGeometry(part.geometry);
      geometry.computeBoundingBox();
      const material = this.paintMaterial(part, geometry);
      const mesh = new Mesh(geometry, material);
      mesh.userData.region = i + 1;
      const owner = part.owner;
      if (owner.kind === 'static') {
        mesh.position.set(...owner.position);
        mesh.rotation.y = owner.rotationY;
        this.scene.add(mesh);
      } else if (owner.kind === 'walker') {
        this.people[owner.index].add(mesh);
      } else {
        this.hinge.add(mesh);
      }
      if (!part.noOutline) mesh.add(new Mesh(hullGeometry(geometry), outlineMaterial));
      if (part.geometry.kind === 'sky') {
        mesh.renderOrder = -1;
        mesh.frustumCulled = false;
      }
      const kind = part.geometry.kind;
      if (part.inside || kind === 'sky' || kind === 'sun' || kind === 'disc') this.shadowHidden.push(mesh);
      this.paints.push({ mesh, part, bounds: geometry.boundingBox ?? new Box3(), color: PAPER, painted: false });
      this.pickables.push(mesh);
    });

    this.confetti = new InstancedMesh(new PlaneGeometry(1, 0.6), new MeshBasicMaterial({ side: DoubleSide }), CONFETTI_COUNT);
    this.confetti.visible = false;
    this.confetti.frustumCulled = false;
    this.overlay.add(this.confetti);
    this.update(0);
    this.attachEditor(canvas);
  }

  /**
   * 편집기 오브젝트 모드 (docs/analysis/tuningEditor.md): 방 안 가구를 고르고 바닥 위에서 옮기고 돌린다.
   * 자리는 배치 파일 `layout.json`(튜닝 `objects`, 바닥 판 `[x, y, 돌린 각, 크기]`, 공용 구조 `lib/sceneObjects`)이고,
   * 바뀌면 그 가구의 메시와 달린 등을 옮긴다. 가구의 메시는 집 조각으로 이미 만들어져 있어 종류의 `build`는 모으기만 한다.
   */
  private attachEditor(canvas: HTMLCanvasElement): void {
    const meshesOf = (key: string) =>
      this.paints.filter(({ part }) => part.owner.kind === 'static' && part.owner.furniture === key).map(({ mesh }) => mesh);
    const vp = new Matrix4();
    const own = new Matrix4();
    const inverse = new Matrix4();
    const box = new Box3();
    const part = new Box3();
    const relative = new Matrix4();
    const furniture: Omit<KindDef<Record<string, never>, Furniture>, keyof KindSpec> = {
      build: ({ id }) => ({ key: id as FurnitureKey, meshes: meshesOf(id) }),
      place: ({ key, meshes }, [x, y, turn]) => {
        for (const mesh of meshes) {
          mesh.position.set(x, mesh.position.y, -y);
          mesh.rotation.y = turn;
        }
        LAMP_LIGHTS.forEach((lamp, i) => {
          if (lamp.furniture === key) this.shared.uLampPos.value[i].set(...lampPosition(lamp));
        });
      },
      // 가구의 경계: 같은 가구 조각은 자리·돌림이 같으므로 첫 메시의 좌표로 모든 조각 상자를 모은다
      bounds: ({ meshes }): Bounds | null => {
        if (meshes.length === 0) return null;
        meshes[0].updateWorldMatrix(true, false);
        own.copy(meshes[0].matrixWorld);
        inverse.copy(own).invert();
        box.makeEmpty();
        for (const mesh of meshes) {
          mesh.updateWorldMatrix(true, false);
          const geometry = mesh.geometry;
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          part.copy(geometry.boundingBox!).applyMatrix4(relative.multiplyMatrices(inverse, mesh.matrixWorld));
          box.union(part);
        }
        return { min: box.min.toArray(), max: box.max.toArray(), matrix: own.toArray() };
      },
    };
    const kinds: Kinds = Object.fromEntries(Object.entries(FURNITURE_KIND_SPECS).map(([name, spec]) => [name, { ...spec, ...furniture }]));
    const spawned = spawnLayout<Furniture>(FURNITURE_LAYOUT, kinds, TUNED.objects);
    this.stopEditing.push(followTuning(COLORING_TUNING, 'objects', spawned, kinds));
    const objects = editableObjects(spawned, { kinds, spaces: FURNITURE_SPACES, page: 'objects', group: '방 안 가구' });
    this.stopEditing.push(
      defineEditScene({
        content: 'coloring',
        canvas: () => (canvas.isConnected ? canvas : null),
        viewProjection: () => vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements,
        objects: () => objects,
        camera: {
          current: () => (this.playerPose ? { position: [...this.playerPose.position], forward: [...this.playerPose.forward] } : null),
          override: (pose) => (this.editorPose = pose),
          fovY: () => (this.camera.fov * Math.PI) / 180,
        },
      }),
    );
  }

  /** 화면이 켜진 뒤 흐른 시간 (초). 셰이더의 시각과 같다. */
  get time(): number {
    return (performance.now() - this.start) / 1000;
  }

  /** 모든 조각을 칠하지 않은 종이로 되돌린다. */
  resetPaint(): void {
    for (const paint of this.paints) {
      const u = paint.mesh.material.uniforms;
      u.uNew.value.set(...PAPER);
      u.uPrev.value.set(...PAPER);
      u.uStart.value = -1000;
      u.uUnfilled.value = 1;
      if (u.uPainted) u.uPainted.value = 0;
      if (u.uPrevPainted) u.uPrevPainted.value = 0;
      if (u.uGlow) u.uGlow.value = 0;
      paint.color = PAPER;
      paint.painted = false;
    }
    this.sunPaint = null;
    this.applyLight();
    this.shadowAt = null;
    this.lampAt.fill(null);
    this.eyesAt.fill(null);
    this.talkUntil.fill(-Infinity);
  }

  /**
   * 다 칠한 물체를 살린다. 해는 그림자, 조명은 빛(색은 `color`), 사람은 눈.
   * 이미 살아 있으면 색만 바꾼다. `instant`면 연출 없이 곧바로 (이어 하기).
   */
  activate(feature: Feature, color: Rgb, instant = false): void {
    const at = instant ? -Infinity : this.time;
    if (feature.kind === 'sun') {
      this.shadowAt ??= at;
    } else if (feature.kind === 'lamp') {
      this.lampAt[feature.index] ??= at;
      // 칠한 색에 흰빛을 섞어 비추는 빛이 너무 짙지 않게 한다.
      const light = mixRgb(color, [1, 1, 1], 0.35);
      this.shared.uLampColor.value[feature.index].set(...light);
      this.beams[feature.index]?.material.uniforms.uColor.value.set(...light);
    } else {
      this.eyesAt[feature.index] ??= at;
    }
  }

  /** 사람이 `seconds`초 동안 말하며 깡충거린다. */
  talk(index: number, seconds: number): void {
    this.talkUntil[index] = this.time + seconds;
  }

  /** 사람의 지금 자리 (세계 좌표) */
  personPosition(index: number): Vector3 {
    return this.people[index].position.clone();
  }

  /** 화면 좌표(CSS px, 캔버스 기준)에 있는 조각의 영역 번호와 맞은 자리(세계 좌표). 없으면 `null` */
  pick(x: number, y: number): { region: number; point: Vector3 } | null {
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    if (!hit) return null;
    return { region: hit.object.userData.region as number, point: hit.point.clone() };
  }

  /** 조각을 칠한다. `point`(세계 좌표, 없으면 조각 가운데)에서 색이 번져 나간다. */
  paintRegion(region: number, color: Rgb, point?: Vector3): void {
    const paint = this.paints[region - 1];
    if (!paint) return;
    const { mesh, bounds } = paint;
    const u = mesh.material.uniforms;
    mesh.updateWorldMatrix(true, false);
    // 누른 자리가 없으면 가운데에서 번진다. 하늘 구의 가운데는 방향이 없으므로 해 쪽에서 번지게 한다.
    const origin = point
      ? mesh.worldToLocal(point.clone())
      : paint.part.geometry.kind === 'sky'
        ? new Vector3(...SUN_DIRECTION)
        : bounds.getCenter(new Vector3());
    let reach = 0;
    for (const corner of boxCorners(bounds)) reach = Math.max(reach, corner.distanceTo(origin));
    u.uPrev.value.set(...paint.color);
    u.uNew.value.set(...color);
    u.uOrigin.value.copy(origin);
    u.uStart.value = this.time;
    u.uReach.value = reach * 1.02 + 0.05;
    u.uUnfilled.value = 0;
    if (u.uPainted) {
      u.uPrevPainted.value = paint.painted ? 1 : 0;
      u.uPainted.value = 1;
    }
    if (u.uGlow) u.uGlow.value = paint.part.glow ? 1 : 0;
    paint.color = color;
    paint.painted = true;
    if (paint.part.geometry.kind === 'sun') {
      this.sunPaint = color;
      this.applyLight();
    }
  }

  /** 안 칠한 조각 반짝임의 세기 0~1 */
  setHint(amount: number): void {
    this.shared.uHint.value = amount;
  }

  /** 화면 크기 (CSS px) */
  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.resolution.set(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    // 세로로 긴 화면(휴대폰)에서도 옆이 너무 좁아지지 않게, 가로 시야를 최소 MIN_HORIZONTAL_FOV로 맞춘다.
    const horizontal = (MIN_HORIZONTAL_FOV * Math.PI) / 180;
    const vertical = (2 * Math.atan(Math.tan(horizontal / 2) / this.camera.aspect) * 180) / Math.PI;
    this.camera.fov = Math.min(MAX_VERTICAL_FOV, Math.max(VERTICAL_FOV, vertical));
    this.camera.updateProjectionMatrix();
    this.overlayCamera.right = this.width;
    this.overlayCamera.top = this.height;
    this.overlayCamera.updateProjectionMatrix();
  }

  /** 다 칠했을 때: 화면 아래 양쪽 모서리에서 색종이가 터져 오른다. */
  celebrate(colors: readonly Rgb[]): void {
    this.celebratedAt = this.time;
    this.pieces.length = 0;
    const power = Math.sqrt(this.height) * 34;
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      // 화면 양쪽 아래 모서리에서 안쪽 위로 부채꼴로 쏜다.
      const angle = Math.PI / 2 + side * (0.25 + Math.random() * 0.45);
      const speed = power * (0.6 + Math.random() * 0.5);
      this.pieces.push({
        x: side < 0 ? 0 : this.width,
        y: 0,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 8,
        flutter: Math.random() * Math.PI * 2,
        size: 8 + Math.random() * 10,
      });
      this.confetti.setColorAt(i, srgb(colors[i % colors.length]));
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
    this.confetti.visible = true;
  }

  /** 축하를 멈춘다 (새 판). */
  calm(): void {
    this.celebratedAt = -Infinity;
    this.confetti.visible = false;
  }

  /** 문 열림 정도 0~1 */
  get doorOpenness(): number {
    return doorOpenness(this.doorPaintedAt, this.time);
  }

  /** 문을 연다. `instant`면 곧바로 다 열린다 (이어 하기). 이미 열리고 있으면 그대로 둔다. */
  openDoor(instant = false): void {
    if (this.doorPaintedAt !== null) return;
    this.doorPaintedAt = instant ? -Infinity : this.time;
  }

  /** 문을 닫는다 (새 판). */
  closeDoor(): void {
    this.doorPaintedAt = null;
  }

  /** 사람을 `seconds`만큼 움직인다. */
  update(seconds: number): void {
    this.elapsed += seconds;
    this.placePeople();
  }

  render(view: FreeCamera, frameSeconds: number): void {
    const now = this.time;
    // 편집기에서 바꾼 빛 방향·빛 색을 옮긴다.
    this.shared.uLightDir.value.fromArray(TUNED.environment.lightDir).normalize();
    this.applyLight();
    this.shared.uTime.value = now;
    this.playerPose = { position: [...view.position], forward: view.forward };
    const pose = this.editorPose;
    if (pose) {
      this.camera.position.set(...pose.position);
      this.camera.quaternion.set(...pose.orientation);
    } else {
      this.camera.position.set(...view.position);
      this.camera.rotation.set(view.pitch, view.yaw, 0);
    }
    this.hinge.rotation.y = DOOR.openAngle * this.doorOpenness;
    this.placePeople();
    this.animateFeatures(now);
    if (this.confetti.visible) this.updateConfetti(frameSeconds, now - this.celebratedAt);
    if (this.shared.uShadow.value > 0) this.renderShadowMap();
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.overlay, this.overlayCamera);
  }

  dispose(): void {
    for (const stop of this.stopEditing.splice(0)) stop();
    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        (object.material as ShaderMaterial).dispose();
      }
    });
    this.confetti.geometry.dispose();
    this.shadowTarget.dispose();
    this.shadowMaterial.dispose();
    this.renderer.dispose();
  }

  /** 해를 칠했으면 해 질 녘 빛·노을빛에 칠한 색을 반씩 섞는다. */
  private applyLight(): void {
    const sun = this.sunPaint;
    this.shared.uLightColor.value.set(...(sun ? mixRgb(DUSK_LIGHT, sun, 0.5) : DUSK_LIGHT));
    this.skySunColor.set(...(sun ? mixRgb(SUN_GLOW, sun, 0.5) : SUN_GLOW));
  }

  /** 사람을 자리에 놓는다. 말하는 동안은 깡충거린다 (일시 정지해도). */
  private placePeople(): void {
    const now = this.time;
    this.people.forEach((group, i) => {
      place(group, walkerPose(WALKERS[i], this.elapsed));
      if (now < this.talkUntil[i]) group.position.y += Math.abs(Math.sin(now * 16)) * 0.14;
    });
  }

  /** 그림자 짙기, 조명 깜빡임, 눈 튀어나오기·깜빡이기 */
  private animateFeatures(now: number): void {
    const shadow = this.shadowAt === null ? 0 : Math.min(1, (now - this.shadowAt) / SHADOW_FADE_SECONDS);
    this.shared.uShadow.value = shadow * shadow * (3 - 2 * shadow);
    this.lampAt.forEach((at, i) => {
      const on = at === null ? 0 : lampFlicker(now - at);
      this.shared.uLampOn.value[i] = on;
      const beam = this.beams[i];
      if (beam) {
        beam.visible = on > 0;
        beam.material.uniforms.uOn.value = on;
      }
    });
    this.eyesAt.forEach((at, i) => {
      const eyes = this.eyes[i];
      if (at === null) {
        eyes.scale.setScalar(0);
        return;
      }
      // 살짝 넘쳤다 돌아오는 튀어나오기
      const t = Math.min(1, (now - at) / EYES_POP_SECONDS);
      const pop = t >= 1 ? 1 : 1 + Math.sin(t * Math.PI * 1.5) * (1 - t) * 0.6 - Math.pow(1 - t, 3);
      const phase = (now + i * 1.3) % BLINK_EVERY;
      const blink = phase < BLINK_SECONDS ? 0.12 : 1;
      eyes.scale.set(pop, pop * blink, pop);
    });
  }

  private renderShadowMap(): void {
    for (const object of this.shadowHidden) object.userData.wasVisible = object.visible;
    for (const object of this.shadowHidden) object.visible = false;
    for (const eyes of this.eyes) eyes.visible = false;
    this.scene.overrideMaterial = this.shadowMaterial;
    this.renderer.setRenderTarget(this.shadowTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.shadowCamera);
    this.renderer.setRenderTarget(null);
    this.scene.overrideMaterial = null;
    for (const object of this.shadowHidden) object.visible = object.userData.wasVisible as boolean;
    for (const eyes of this.eyes) eyes.visible = true;
  }

  private paintMaterial(part: PaintPart, geometry: BufferGeometry): ShaderMaterial {
    const own = {
      uNew: { value: new Vector3(...PAPER) },
      uPrev: { value: new Vector3(...PAPER) },
      uOrigin: { value: new Vector3() },
      uStart: { value: -1000 },
      uReach: { value: 1 },
      uUnfilled: { value: 1 },
    };
    if (part.geometry.kind === 'sky') {
      return new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: BackSide,
        depthWrite: false,
        uniforms: {
          ...own,
          uPainted: { value: 0 },
          uPrevPainted: { value: 0 },
          uTime: this.shared.uTime,
          uHint: this.shared.uHint,
          uHintColor: this.shared.uHintColor,
          uSunDir: { value: new Vector3(...SUN_DIRECTION) },
          uSunColor: { value: this.skySunColor },
          uPaper: { value: new Vector3(...PAPER) },
          // 하늘 셰이더의 세기 (튜닝 sky)
          uPaperTop: { value: TUNED.sky.paperTop },
          uHorizonWarm: { value: TUNED.sky.horizonWarm },
          uHorizonMix: COLORING_TUNING.uniform('sky', 'horizonMix'),
          uHorizonBoost: COLORING_TUNING.uniform('sky', 'horizonBoost'),
          uZenithScale: COLORING_TUNING.uniform('sky', 'zenithScale'),
          uZenithAdd: { value: TUNED.sky.zenithAdd },
          uSunSharpness: COLORING_TUNING.uniform('sky', 'sunSharpness'),
          uSunAmount: COLORING_TUNING.uniform('sky', 'sunAmount'),
          uSpreadSeconds: COLORING_TUNING.uniform('sky', 'spreadSeconds'),
          uHintAmount: COLORING_TUNING.uniform('sky', 'hint'),
        },
      });
    }
    return new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: paintVert,
      fragmentShader: PAINT_FRAGMENT_SHADER,
      side: DoubleSide,
      uniforms: {
        ...own,
        uGlow: { value: 0 },
        uInside: { value: part.inside ? 1 : 0 },
        // 재질과 결 방향(경계 상자의 가장 긴 축), 칠해져 있는지 (칠하면 재질 무늬가 온전히 드러난다)
        uSurface: { value: SURFACE_KINDS[part.surface ?? 'plain'] },
        uGrainAxis: { value: longestAxis(geometry) },
        uPainted: { value: 0 },
        uPrevPainted: { value: 0 },
        ...this.shared,
      },
    });
  }

  private updateConfetti(dt: number, since: number): void {
    if (since > CONFETTI_SECONDS) {
      this.confetti.visible = false;
      return;
    }
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i];
      piece.vy = Math.max(piece.vy - 900 * dt, -160);
      piece.vx *= Math.exp(-1.6 * dt);
      piece.flutter += dt * 6;
      piece.x += (piece.vx + Math.sin(piece.flutter) * 40) * dt;
      piece.y += piece.vy * dt;
      piece.angle += piece.spin * dt;
      this.dummy.position.set(piece.x, piece.y, 0);
      this.dummy.rotation.set(0, 0, piece.angle);
      this.dummy.scale.set(piece.size * Math.cos(piece.flutter), piece.size, 1);
      this.dummy.updateMatrix();
      this.confetti.setMatrixAt(i, this.dummy.matrix);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
  }
}

/** 걷는 사람을 자리에 놓는다. */
function place(group: Group, pose: MoverPose): void {
  group.position.set(pose.x, pose.bob, pose.z);
  group.rotation.y = pose.heading;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function boxCorners(box: Box3): Vector3[] {
  const corners: Vector3[] = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new Vector3(x, y, z));
  return corners;
}

/** 지오메트리 경계 상자의 가장 긴 축 (나무결·솔질 방향) */
function longestAxis(geometry: BufferGeometry): Vector3 {
  geometry.computeBoundingBox();
  const size = geometry.boundingBox?.getSize(new Vector3()) ?? new Vector3(1, 0, 0);
  if (size.x >= size.y && size.x >= size.z) return new Vector3(1, 0, 0);
  return size.y >= size.z ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
}
