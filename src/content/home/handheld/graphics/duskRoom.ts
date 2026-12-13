import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
} from 'three';

/**
 * 저녁 어두운 방 (2026-12-10 사용자 요청: 시간대와 빛을 저녁 어두운 때로). 전에는 해 질 녘 노을빛이 왼쪽 창으로 들었다 (2026-11-30~12-06).
 * 해는 졌고 왼쪽 창 틈새로 바깥 가로등·달의 차고 옅은 빛만 줄무늬로 든다 (이름은 그대로 `sun*`). 방은 짙은 남색이고,
 * 가장 밝은 것은 CRT 모니터 화면이다 (화면 빛이 앞 책상에 번지는 것은 `deskMonitor.ts`의 `glow`).
 * 직사광(창빛)과 환경 큐브 맵(방)의 색·밝기를 여기에 모은다. 밝기는 선형 값이다.
 */
export const DUSK = {
  /** 해가 비추는 방향 (월드, 왼쪽 창에서 낮게 들어온다). 그림자를 만드는 빛도 이 방향이다. */
  sunDirection: new Vector3(-0.78, 0.42, 0.46).normalize(),
  /**
   * 창빛의 색과 세기 (밤: 차고 옅은 가로등·달빛. 해 질 녘에는 [2.1, 0.78, 0.3], 2026-12-12까지 [0.34, 0.42, 0.62]).
   * 2026-12-13 사용자 요청으로 윤곽만 겨우 보일 만큼 줄였다. 주인공 빛은 모니터 화면 빛(`screenLight.ts`)이다.
   */
  sunColor: [0.068, 0.084, 0.124] as [number, number, number],
  /** 환경 맵을 넣기 전의 하늘·땅 반구 앰비언트 (어두운 남색 밤빛) */
  skyColor: [0.03, 0.045, 0.11] as [number, number, number],
  groundColor: [0.01, 0.014, 0.035] as [number, number, number],
  /** 조명을 받지 않는 액정·제목 그림에 곱하는 방 빛 (선형. 어두운 방이라 스스로 빛나는 화면이 도드라진다) */
  unlitTint: new Color(0.82, 0.88, 1.0),
} as const;

/** 환경 맵 방의 밝기 (선형). 환경 세기 1로 그대로 쓴다. */
const ROOM = {
  wall: [0.012, 0.022, 0.06],
  ceiling: [0.01, 0.018, 0.05],
  floor: [0.006, 0.01, 0.03],
  /** 창 밝기 (밤하늘 그림에 곱한다) */
  window: 1.1,
  /** 창 맞은편 벽에 든 가로등 빛 자국 */
  sunPatch: [0.1, 0.12, 0.18],
  /** 방 안쪽 천장의 전등 (꺼 둠: 아주 옅은 자국만) */
  lamp: [0.02, 0.018, 0.015],
};

/** 화면 렌즈의 사선 반사띠 (창빛이 비친 자국, 선형 밝기) */
export const REFLECTION_STRIP = { length: 16, width: 3, angle: 0.6, color: [0.35, 0.5, 0.9] } as const;

const panel = (width: number, height: number, color: readonly number[], map?: CanvasTexture): Mesh => {
  const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false, map: map ?? null });
  material.color.setRGB(color[0], color[1], color[2]);
  return new Mesh(new PlaneGeometry(width, height), material);
};

/** 창밖 밤하늘: 위는 거의 검은 남색, 지평선 쪽만 도시 불빛에 옅게 밝고, 그 아래는 어두운 건물 띠 */
function sunsetSky(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#05081a');
  sky.addColorStop(0.45, '#0c1636');
  sky.addColorStop(0.68, '#1d2c5c');
  sky.addColorStop(0.73, '#3a3a66');
  sky.addColorStop(0.76, '#080a14');
  sky.addColorStop(1, '#05060c');
  g.fillStyle = sky;
  g.fillRect(0, 0, 4, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 원점을 감싼 노을 지는 방 (환경 맵용). 다 쓰면 `disposeRoom`으로 정리한다. */
export function createDuskRoom(extras: readonly Object3D[] = []): Scene {
  const scene = new Scene();
  // 벽 상자 면 순서: +x, -x, +y(천장), -y(바닥), +z, -z
  const faces = [ROOM.wall, ROOM.wall, ROOM.ceiling, ROOM.floor, ROOM.wall, ROOM.wall].map((c) => {
    const material = new MeshBasicMaterial({ side: BackSide, toneMapped: false });
    material.color.setRGB(c[0], c[1], c[2]);
    return material;
  });
  const walls = new Mesh(new BoxGeometry(12, 7, 12), faces);
  walls.position.y = 1;
  scene.add(walls);

  // 왼쪽 벽의 큰 창: 해가 들어오는 쪽
  const pane = panel(5.5, 3.2, [ROOM.window, ROOM.window, ROOM.window], sunsetSky());
  pane.position.set(-5.95, 0.9, 1.2);
  pane.rotation.y = Math.PI / 2;
  scene.add(pane);

  // 맞은편 벽에 비스듬히 든 햇빛 자국
  const patch = panel(3.4, 1.6, ROOM.sunPatch);
  patch.position.set(5.95, -0.2, -1.2);
  patch.rotation.set(0, -Math.PI / 2, 0.22);
  scene.add(patch);

  // 방 안쪽 천장의 작은 전등
  const lamp = panel(0.9, 0.9, ROOM.lamp);
  lamp.position.set(2.5, 4.45, -3);
  lamp.rotation.x = Math.PI / 2;
  scene.add(lamp);

  scene.add(...extras);
  return scene;
}

export function disposeRoom(scene: Scene): void {
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as MeshBasicMaterial[]) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

/** 환경 맵 안 반사띠 판까지의 거리 (환경 맵은 방향만 쓰므로 방 벽 안쪽이면 된다. 천장이 4.5 위에 있다) */
const DISTANCE = 3;

export interface ReflectionStripOptions {
  /** 화면 가운데에서 본 반사 방향 (월드, 정규화) */
  readonly direction: Vector3;
  /** 판의 긴 변·짧은 변 (거리 8 기준) */
  readonly length: number;
  readonly width: number;
  /** 판 가장자리가 화면을 가로지르는 각 (라디안, 0이면 가로) */
  readonly angle: number;
  /** 판 밝기 (선형) */
  readonly color: readonly number[];
}

/**
 * 화면 렌즈에 사선 반사띠를 만드는 밝은 판. 판의 한 가장자리가 화면 가운데의 반사 방향을 사선으로 지나게 놓아,
 * 렌즈의 한쪽은 밝게 비치고 다른 쪽은 액정이 그대로 보인다. 환경 맵 방에 더한다 (`createDuskRoom`의 `extras`).
 */
export function createReflectionStrip(options: ReflectionStripOptions): Object3D {
  const d = options.direction.clone().normalize();
  // 반사 방향에 수직인 두 축: 하나는 수평에 가깝게, 하나는 그에 수직
  const e1 = new Vector3(0, 1, 0).cross(d);
  if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
  e1.normalize();
  const e2 = d.clone().cross(e1).normalize();
  const edge = e1.clone().multiplyScalar(Math.cos(options.angle)).addScaledVector(e2, Math.sin(options.angle));
  const across = e1.clone().multiplyScalar(-Math.sin(options.angle)).addScaledVector(e2, Math.cos(options.angle));

  const scale = DISTANCE / 8;
  const strip = panel(options.length * scale, options.width * scale, options.color);
  // 판 가운데를 가장자리에서 짧은 변 절반만큼 옆으로 옮겨, 가장자리가 반사 방향을 지나게 한다.
  const center = d.clone().multiplyScalar(DISTANCE).addScaledVector(across, (options.width * scale) / 2);
  strip.matrixAutoUpdate = false;
  strip.matrix.copy(new Matrix4().makeBasis(edge, across, d.clone().negate()).setPosition(center));
  strip.name = 'reflection-strip';
  return strip;
}
