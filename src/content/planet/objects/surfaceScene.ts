import { add, scale, type Mat4, type Vec3 } from '../../../engine/math';
import { followTuning, readLayout, spawnLayout, type SpawnedObject } from '../../../lib/sceneObjects';
import { TV_SHAPE, tvScreenDepths } from '../../common/tv/tvShape';
import LAYOUT_DATA from '../layout.json';
import { PLANET_TUNING } from '../tuning';
import { SURFACE_KINDS, SURFACE_REGISTRY, type SurfaceObject } from './surfaceLayout';

export {
  boxModel,
  placeSurfaceObject,
  surfaceBox,
  underMoon,
  SURFACE_KINDS,
  SURFACE_REGISTRY,
  SURFACE_SPACES,
  type SurfaceObject,
  type SurfaceParams,
  type SurfaceShape,
  type SurfaceSpot,
} from './surfaceLayout';

/**
 * 행성 표면에 놓는 객체들. 배치 파일(`layout.json`)을 공용 구조(`lib/sceneObjects`)로 읽어 종류(`surfaceLayout.ts`)대로 만든다.
 * 자리와 방향은 튜닝의 오브젝트 배치 페이지(`objects`, 값은 배치 파일에 저장)를 읽어, 편집기에서 바꾸면 따라 옮긴다.
 */

/** 배치 파일 내용을 검사하고 객체를 만든다. `spots`(id → 기준 자리 값)가 있으면 파일의 자리 대신 쓴다 */
export function loadSurfaceLayout(data: unknown, spots: Readonly<Record<string, unknown>> = {}): SpawnedObject<SurfaceObject>[] {
  return spawnLayout<SurfaceObject>(readLayout(data, SURFACE_REGISTRY), SURFACE_KINDS, spots);
}

/** `layout.json`의 표면 객체 (편집 대상 목록이 쓴다). 자리는 튜닝 값(처음에는 배치 파일 값)이다 */
export const SURFACE_SPAWNED: readonly SpawnedObject<SurfaceObject>[] = loadSurfaceLayout(LAYOUT_DATA, PLANET_TUNING.values.objects);

/** 표면 객체들 (그리기·충돌·땅 고르기가 읽는다) */
export const SURFACE_OBJECTS: readonly SurfaceObject[] = SURFACE_SPAWNED.map((o) => o.instance);

const movedListeners = new Set<(o: SurfaceObject) => void>();

/** 편집기에서 표면 객체를 옮겼을 때 (옮긴 뒤에) 부른다. 떼는 함수를 돌려준다 */
export function onSurfaceObjectMoved(listener: (o: SurfaceObject) => void): () => void {
  movedListeners.add(listener);
  return () => movedListeners.delete(listener);
}

followTuning(PLANET_TUNING, 'objects', SURFACE_SPAWNED, SURFACE_KINDS, ({ instance }) => {
  for (const listener of movedListeners) listener(instance);
});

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
