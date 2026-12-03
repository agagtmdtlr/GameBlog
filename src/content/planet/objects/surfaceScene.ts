import { add, cross, dot, mat4FromBasis, normalize, scale, sub, type Mat4, type Vec3 } from '../../../engine/math';
import { TV_SHAPE, tvScreenDepths } from '../../common/tv/tvShape';
import type { OrientedBox } from '../../../engine/physics/collision';
import SURFACE_SCENE_DATA from '../scenes/surface.json';
import { PLANET, surfaceDirection } from '../planet';
import { PLANET_TUNING } from '../tuning';
import { placementLatLon, validateSurfaceScene, type SurfaceShape, type SurfaceSpotValue } from './surfaceSceneFile';

export {
  placementLatLon,
  surfaceSpotValue,
  validateSurfaceScene,
  writeSurfaceScene,
  type SurfacePlacement,
  type SurfaceObjectData,
  type SurfaceSceneData,
  type SurfaceShape,
  type SurfaceSpotValue,
} from './surfaceSceneFile';

/**
 * 행성 표면에 놓는 객체들의 장면 파일(`scenes/surface.json`)을 읽는다.
 * 파일은 위치, 크기, 색만 적고, 상자의 축과 모델 행렬은 여기서 계산한다.
 * 자리와 방향은 튜닝의 오브젝트 배치 페이지(`objects`, 값은 장면 파일에 저장, 결정 C8)를 읽어, 편집기에서 바꾸면 따라 옮긴다.
 */

/** 장면 파일을 읽어 월드에 놓을 수 있게 계산한 객체 */
export interface SurfaceObject {
  id: string;
  shape: SurfaceShape;
  /** 바닥 중심의 위치 (도) */
  latitude: number;
  longitude: number;
  /** 표면 법선 둘레로 돌린 방향 (rad, 위에서 보아 시계 반대) */
  heading: number;
  size: Vec3;
  sink: number;
  color: Vec3;
  roughness: number;
  collides: boolean;
  /** 화면에서 재생할 YouTube 영상 id. `tv`에만 있다. */
  youtube: string | null;
  /** 그리기와 충돌에 같은 값을 쓴다. 옮기면 같은 객체를 고쳐 쓴다 (충돌 목록이 쥐고 있다) */
  box: OrientedBox;
  model: Mat4;
}

/** 표면에 세우는 상자의 위치와 크기 */
export interface SurfaceSpot {
  latitude: number;
  longitude: number;
  size: Vec3;
  sink: number;
  /** 표면 법선 둘레로 돌린 방향 (rad). 없으면 0 */
  heading?: number;
}

/**
 * 표면에 세운 상자. 축은 [오른쪽, 위, 정면]이다. 정면은 시작 지점(+Y) 쪽 표면 접선을 위 축 둘레로 `heading`만큼
 * 오른손 방향(위에서 보아 시계 반대)으로 돌린 것이다 (편집기 `lib/editable`의 `surfaceAxes`와 같다).
 */
export function surfaceBox({ latitude, longitude, size, sink, heading = 0 }: SurfaceSpot): OrientedBox {
  const up = surfaceDirection(latitude, longitude);
  const [width, height, depth] = size;
  const toSpawn: Vec3 = [0, 1, 0];
  const north = normalize(sub(toSpawn, scale(up, dot(toSpawn, up))));
  const front = normalize(add(scale(north, Math.cos(heading)), scale(cross(up, north), Math.sin(heading))));
  const right = cross(up, front);
  return {
    center: scale(up, PLANET.radius + height / 2 - sink),
    axes: [right, up, front],
    halfExtents: [width / 2, height / 2, depth / 2],
  };
}

/** 상자의 모델 행렬. 단위 정육면체(한 변 1)를 상자 크기만큼 늘린다. */
export function boxModel({ center, axes, halfExtents }: OrientedBox): Mat4 {
  const [x, y, z] = axes.map((axis, i) => scale(axis, halfExtents[i] * 2));
  return mat4FromBasis(center, x, y, z);
}

/** 장면 파일을 검사하고 객체마다 상자와 모델 행렬을 계산한다. `spots`(id → 기준 자리 값)가 있으면 파일의 자리 대신 쓴다. */
export function loadSurfaceScene(data: unknown, spots: Readonly<Record<string, SurfaceSpotValue>> = {}): SurfaceObject[] {
  return validateSurfaceScene(data).objects.map((o) => {
    const file = placementLatLon(o.placement);
    const [latitude, longitude, heading] = spots[o.id] ?? [file.latitude, file.longitude, ((o.heading ?? 0) * Math.PI) / 180];
    const box = surfaceBox({ latitude, longitude, size: o.size, sink: o.sink, heading });
    return {
      id: o.id,
      shape: o.shape,
      latitude,
      longitude,
      heading,
      size: o.size,
      sink: o.sink,
      color: o.color,
      roughness: o.roughness,
      collides: o.collides,
      youtube: o.youtube ?? null,
      box,
      model: boxModel(box),
    };
  });
}

/** 객체를 새 기준 자리로 옮긴다. 상자 객체는 그대로 두고 값만 바꿔, 충돌 목록이 따라온다 */
export function placeSurfaceObject(o: SurfaceObject, [latitude, longitude, heading]: readonly number[]): void {
  const box = surfaceBox({ latitude, longitude, size: o.size, sink: o.sink, heading });
  Object.assign(o, { latitude, longitude, heading, model: boxModel(box) });
  Object.assign(o.box, box);
}

/** `scenes/surface.json`에 적힌 표면 객체들. 자리는 튜닝 값(처음에는 장면 파일 값)이다 */
export const SURFACE_OBJECTS: readonly SurfaceObject[] = loadSurfaceScene(
  SURFACE_SCENE_DATA,
  PLANET_TUNING.values.objects as Readonly<Record<string, SurfaceSpotValue>>,
);

const movedListeners = new Set<(o: SurfaceObject) => void>();

/** 편집기에서 표면 객체를 옮겼을 때 (옮긴 뒤에) 부른다. 떼는 함수를 돌려준다 */
export function onSurfaceObjectMoved(listener: (o: SurfaceObject) => void): () => void {
  movedListeners.add(listener);
  return () => movedListeners.delete(listener);
}

PLANET_TUNING.onChange(({ key, value }) => {
  const o = SURFACE_OBJECTS.find((object) => object.id === key);
  if (!o || !Array.isArray(value)) return;
  placeSurfaceObject(o, value as number[]);
  for (const listener of movedListeners) listener(o);
}, 'objects');

/**
 * 텔레비전 화면에 영상을 띄울 자리. 화면 유리 판의 중심, 축, 월드 크기와 텔레비전의 모델 행렬이다.
 * 렌더러는 모델 행렬로 유리 자리에 캔버스 구멍을 내고, 그 뒤에 같은 크기의 영상을 놓는다.
 */
export interface VideoScreen {
  youtube: string;
  /** 텔레비전 모델 행렬 (`tvScreen` 메시를 놓는 행렬) */
  model: Mat4;
  center: Vec3;
  right: Vec3;
  up: Vec3;
  /** 화면이 보는 방향 */
  normal: Vec3;
  width: number;
  height: number;
}

/** 영상이 있는 텔레비전의 화면 자리. 영상이 없거나 텔레비전이 아니면 null이다. */
export function tvVideoScreen(o: SurfaceObject): VideoScreen | null {
  if (o.shape !== 'tv' || o.youtube === null) return null;
  const { x, y, width, height } = TV_SHAPE.screen;
  const local: Vec3 = [x, y, tvScreenDepths().glass];
  const [right, up, normal] = o.box.axes;
  const center = o.box.axes.reduce((p, axis, i) => add(p, scale(axis, local[i] * o.size[i])), o.box.center);
  return { youtube: o.youtube, model: o.model, center, right, up, normal, width: width * o.size[0], height: height * o.size[1] };
}

/** 영상 소리가 가장 큰 거리와 들리지 않게 되는 거리 (화면 중심에서) */
export const VIDEO_SOUND = { fullDistance: 10, silentDistance: 32 };

/** 화면 중심에서 `distance`만큼 떨어졌을 때의 소리 크기(0~1). 멀어질수록 부드럽게 줄어든다. */
export function videoVolume(distance: number): number {
  const { fullDistance, silentDistance } = VIDEO_SOUND;
  const t = Math.min(1, Math.max(0, (silentDistance - distance) / (silentDistance - fullDistance)));
  return t * t * (3 - 2 * t);
}
