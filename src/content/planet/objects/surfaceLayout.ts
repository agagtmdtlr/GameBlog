import { add, cross, dot, mat4FromBasis, normalize, scale, sub, type Mat4, type Vec3 } from '../../../engine/math';
import type { OrientedBox } from '../../../engine/physics/collision';
import { sphereSpace, type KindDef, type Spot } from '../../../lib/sceneObjects';
import { PLANET, surfaceDirection } from '../planet';
import { MOON } from './moon';

/**
 * 행성 표면 객체의 종류와 놓이는 곳 (배치 파일 `layout.json`, 공용 구조 `lib/sceneObjects`, docs/analysis/planet.md "표면 객체").
 * 튜닝(`tuning.ts`)이 이것으로 오브젝트 배치 페이지를 만들고, `surfaceScene.ts`가 이것으로 객체를 만든다.
 * 그래서 튜닝을 읽는 `surfaceScene.ts`를 가져오지 않는다 (서로 가져오지 않게). GPU·DOM 없음.
 */

/** 표면 객체의 모양 (종류 이름) */
export type SurfaceShape = 'box' | 'rocket' | 'tv';

/** 종류마다 같은 모양 값 (`params`) */
export interface SurfaceParams {
  /** 폭, 높이, 깊이. 모양은 모두 이 상자 안에 들어가고, 충돌은 그 상자로 한다 */
  size: Vec3;
  /** 행성이 둥글어 바닥 모서리가 뜨지 않도록 표면 아래로 묻는 깊이 */
  sink: number;
  /** 선형 RGB */
  color: Vec3;
  roughness: number;
  /** 캐릭터가 통과할 수 없으면 true */
  collides: boolean;
  /** `tv`의 화면에서 반복 재생할 YouTube 영상 id (11자). 없으면 화면이 꺼져 있다 */
  youtube?: string;
}

/** 표면에 놓은 객체 (종류가 만드는 것) */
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
  /** 화면에서 재생할 YouTube 영상 id. `tv`에만 있다 */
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

/** YouTube 영상 id. 주소 `watch?v=` 뒤의 11자다. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNumber);

function readParams(shape: SurfaceShape, p: Record<string, unknown>, at: string): SurfaceParams {
  if (!isVec3(p.size) || p.size.some((v) => v <= 0)) throw new Error(`${at}.size: 양수 세 개여야 한다`);
  if (!isNumber(p.sink) || p.sink < 0) throw new Error(`${at}.sink: 0 이상이어야 한다`);
  if (!isVec3(p.color) || p.color.some((v) => v < 0)) throw new Error(`${at}.color: 0 이상인 선형 RGB 세 개여야 한다`);
  if (!isNumber(p.roughness) || p.roughness < 0 || p.roughness > 1) throw new Error(`${at}.roughness: 0~1이어야 한다`);
  if (typeof p.collides !== 'boolean') throw new Error(`${at}.collides: true 또는 false여야 한다`);
  if (p.youtube !== undefined) {
    if (shape !== 'tv') throw new Error(`${at}.youtube: kind가 "tv"인 객체에만 쓸 수 있다`);
    if (typeof p.youtube !== 'string' || !YOUTUBE_ID.test(p.youtube)) throw new Error(`${at}.youtube: 11자 YouTube 영상 id여야 한다`);
  }
  return {
    size: p.size,
    sink: p.sink,
    color: p.color,
    roughness: p.roughness,
    collides: p.collides,
    ...(p.youtube !== undefined ? { youtube: p.youtube as string } : {}),
  };
}

/** 객체를 새 기준 자리로 옮긴다. 상자 객체는 그대로 두고 값만 바꿔, 충돌 목록이 따라온다 */
export function placeSurfaceObject(o: SurfaceObject, [latitude, longitude, heading]: readonly number[]): void {
  const box = surfaceBox({ latitude, longitude, size: o.size, sink: o.sink, heading });
  Object.assign(o, { latitude, longitude, heading, model: boxModel(box) });
  Object.assign(o.box, box);
}

/** 종류 하나. 셋 다 상자 안에 서는 모양이라 만드는 법이 같고 모양 이름과 영상만 다르다 */
function surfaceKind(shape: SurfaceShape, label?: string): KindDef<SurfaceParams, SurfaceObject> {
  return {
    ...(label ? { label } : {}),
    params: (raw, where) => readParams(shape, raw, where),
    build: ({ id, params }, [latitude, longitude, heading]: Spot) => {
      const box = surfaceBox({ latitude, longitude, size: params.size, sink: params.sink, heading });
      return {
        id,
        shape,
        latitude,
        longitude,
        heading,
        size: params.size,
        sink: params.sink,
        color: params.color,
        roughness: params.roughness,
        collides: params.collides,
        youtube: params.youtube ?? null,
        box,
        model: boxModel(box),
      };
    },
    place: placeSurfaceObject,
    // 편집기 고르기 상자는 충돌 상자 (제 좌표 상자 + 축 행렬)
    bounds: ({ box: { center, axes, halfExtents } }) => ({
      min: [-halfExtents[0], -halfExtents[1], -halfExtents[2]],
      max: [...halfExtents],
      matrix: [...axes[0], 0, ...axes[1], 0, ...axes[2], 0, ...center, 1],
    }),
  };
}

/** 표면 객체의 종류: `box` 상자, `rocket` 로켓 모형(`shapes/rocketShape.ts`), `tv` 아날로그 텔레비전 모형(`common/tv/tvShape.ts`) */
export const SURFACE_KINDS = {
  box: surfaceKind('box'),
  rocket: surfaceKind('rocket', '로켓'),
  tv: surfaceKind('tv', '텔레비전'),
};

/** 위성 바로 아래 위도·경도. `MOON.direction`에서 계산하므로 위성을 옮기면 따라간다 */
export function underMoon(): { latitude: number; longitude: number } {
  const [x, y, z] = MOON.direction;
  return { latitude: (Math.asin(y) * 180) / Math.PI, longitude: (Math.atan2(x, z) * 180) / Math.PI };
}

/** 표면 객체가 놓이는 곳: 행성 표면 (`{ latitude, longitude, heading? }` 또는 `{ under: "moon" }`) */
export const SURFACE_SPACES = {
  surface: sphereSpace({ sphere: () => PLANET, anchors: { moon: underMoon } }),
};

/** 종류·놓이는 곳 묶음 (`readLayout`·`writeLayout`에 넘긴다) */
export const SURFACE_REGISTRY = { kinds: SURFACE_KINDS, spaces: SURFACE_SPACES };
