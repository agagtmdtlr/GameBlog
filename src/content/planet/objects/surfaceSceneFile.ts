import { MOON } from './moon';

/**
 * 행성 표면 객체의 장면 파일(`scenes/surface.json`) 꼴, 검사, 편집기 자리 값과 오가기 (docs/analysis/planet.md "표면 객체").
 * 튜닝(`tuning.ts`)이 이 파일을 읽어 오브젝트 배치 페이지를 만들고, 편집기가 저장할 때 이 파일 내용을 만든다 (결정 C8).
 * 그래서 튜닝을 읽는 `surfaceScene.ts`를 가져오지 않는다 (서로 가져오지 않게). GPU·DOM 없음.
 */

/** 표면 객체의 모양 */
export type SurfaceShape = 'box' | 'rocket' | 'tv';
const SURFACE_SHAPES: readonly SurfaceShape[] = ['box', 'rocket', 'tv'];

/** 표면 위의 자리. 위도·경도(도)로 적거나, 하늘의 천체 바로 아래로 정한다. */
export type SurfacePlacement = { latitude: number; longitude: number } | { under: 'moon' };

type Vec3 = [number, number, number];

/** 장면 파일의 객체 한 개 */
export interface SurfaceObjectData {
  /** 장면 안에서 유일한 이름 */
  id: string;
  /** `box`는 상자, `rocket`은 로켓 모형(`shapes/rocketShape.ts`), `tv`는 아날로그 텔레비전 모형(`common/tv/tvShape.ts`)이다. 모두 `size` 상자 안에 들어가고, 충돌은 그 상자로 한다. */
  shape: SurfaceShape;
  placement: SurfacePlacement;
  /** 표면 법선 둘레로 돌린 방향(도, 위에서 보아 시계 반대). 0이면 정면이 시작 지점(위도 90) 쪽이다. 없으면 0 */
  heading?: number;
  /** 폭, 높이, 깊이 */
  size: Vec3;
  /** 행성이 둥글어 바닥 모서리가 뜨지 않도록 표면 아래로 묻는 깊이 */
  sink: number;
  /** 선형 RGB */
  color: Vec3;
  roughness: number;
  /** 캐릭터가 통과할 수 없으면 true */
  collides: boolean;
  /** `tv`의 화면에서 반복 재생할 YouTube 영상 id (11자). 없으면 화면이 꺼져 있다. */
  youtube?: string;
}

export interface SurfaceSceneData {
  objects: SurfaceObjectData[];
}

/** 자리를 위도·경도(도)로 바꾼다. 위성 아래 자리는 `MOON.direction`에서 계산하므로 위성을 옮기면 따라간다. */
export function placementLatLon(placement: SurfacePlacement): { latitude: number; longitude: number } {
  if ('under' in placement) {
    const [x, y, z] = MOON.direction;
    return { latitude: (Math.asin(y) * 180) / Math.PI, longitude: (Math.atan2(x, z) * 180) / Math.PI };
  }
  return { latitude: placement.latitude, longitude: placement.longitude };
}

/** 편집기 목록에 보일 이름 (없으면 id) */
export const SURFACE_LABELS: Readonly<Record<string, string>> = { tv: '텔레비전', rocket: '로켓' };

/** YouTube 영상 id. 주소 `watch?v=` 뒤의 11자다. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNumber);

function validatePlacement(p: unknown, where: string): SurfacePlacement {
  if (typeof p === 'object' && p !== null) {
    const o = p as Record<string, unknown>;
    if ('under' in o) {
      if (o.under === 'moon') return { under: 'moon' };
      throw new Error(`${where}.placement.under: "moon"만 쓸 수 있다`);
    }
    if (isNumber(o.latitude) && isNumber(o.longitude) && Math.abs(o.latitude) <= 90) {
      return { latitude: o.latitude, longitude: o.longitude };
    }
  }
  throw new Error(`${where}.placement: { latitude, longitude } 또는 { under: "moon" }이어야 한다`);
}

/** 장면 파일의 내용을 검사한다. 잘못된 값이 있으면 어느 객체의 어느 값인지 적어 예외를 던진다. */
export function validateSurfaceScene(data: unknown): SurfaceSceneData {
  const objects = (data as { objects?: unknown } | null)?.objects;
  if (!Array.isArray(objects)) throw new Error('장면 파일에 objects 배열이 없다');
  const ids = new Set<string>();
  return {
    objects: objects.map((raw, i): SurfaceObjectData => {
      const o = (raw ?? {}) as Record<string, unknown>;
      const where = `objects[${i}]`;
      if (typeof o.id !== 'string' || o.id === '') throw new Error(`${where}.id: 빈 문자열이 아닌 이름이어야 한다`);
      if (ids.has(o.id)) throw new Error(`${where}.id: "${o.id}"가 겹친다`);
      ids.add(o.id);
      const at = `${where}(${o.id})`;
      if (!SURFACE_SHAPES.includes(o.shape as SurfaceShape)) {
        throw new Error(`${at}.shape: ${SURFACE_SHAPES.map((v) => `"${v}"`).join(', ')} 중 하나여야 한다`);
      }
      if (o.heading !== undefined && (!isNumber(o.heading) || Math.abs(o.heading) > 360)) throw new Error(`${at}.heading: -360~360(도)이어야 한다`);
      if (!isVec3(o.size) || o.size.some((v) => v <= 0)) throw new Error(`${at}.size: 양수 세 개여야 한다`);
      if (!isNumber(o.sink) || o.sink < 0) throw new Error(`${at}.sink: 0 이상이어야 한다`);
      if (!isVec3(o.color) || o.color.some((v) => v < 0)) throw new Error(`${at}.color: 0 이상인 선형 RGB 세 개여야 한다`);
      if (!isNumber(o.roughness) || o.roughness < 0 || o.roughness > 1) throw new Error(`${at}.roughness: 0~1이어야 한다`);
      if (typeof o.collides !== 'boolean') throw new Error(`${at}.collides: true 또는 false여야 한다`);
      if (o.youtube !== undefined) {
        if (o.shape !== 'tv') throw new Error(`${at}.youtube: shape가 "tv"인 객체에만 쓸 수 있다`);
        if (typeof o.youtube !== 'string' || !YOUTUBE_ID.test(o.youtube)) {
          throw new Error(`${at}.youtube: 11자 YouTube 영상 id여야 한다`);
        }
      }
      return {
        id: o.id,
        shape: o.shape as SurfaceShape,
        placement: validatePlacement(o.placement, at),
        ...(o.heading !== undefined ? { heading: o.heading as number } : {}),
        size: o.size,
        sink: o.sink,
        color: o.color,
        roughness: o.roughness,
        collides: o.collides,
        ...(o.youtube !== undefined ? { youtube: o.youtube as string } : {}),
      };
    }),
  };
}

/** 편집기의 기준 자리 값 `[위도°, 경도°, 방향 rad, 크기]` (튜닝 `transform`, 구 표면). 크기는 늘 1이다 (`size`가 정한다) */
export type SurfaceSpotValue = [latitude: number, longitude: number, heading: number, scale: number];

const DEG = Math.PI / 180;

/** 객체의 기준 자리 값 */
export function surfaceSpotValue(o: SurfaceObjectData): SurfaceSpotValue {
  const { latitude, longitude } = placementLatLon(o.placement);
  return [latitude, longitude, (o.heading ?? 0) * DEG, 1];
}

/** 파일에서 앞에 두는 키 (나머지는 그 뒤에 원래 차례대로) */
const PLACED_KEYS = ['id', 'shape', 'placement', 'heading'];

/** 위성 아래 자리를 그대로 둘 만큼 가까운지 (도) */
const SAME_SPOT = 1e-3;

/**
 * 기준 자리 값(id → 값)을 넣은 장면 파일 내용. 다른 값과 키 차례는 `scene` 그대로이고, 자리와 방향만 바꾼다.
 * 위성 아래(`under: "moon"`)였던 것은 자리가 그대로면 그대로 두고, 옮겼으면 위도·경도로 적는다. 방향 0은 적지 않는다.
 * 결과를 검사해 잘못되면 예외를 던진다.
 */
export function writeSurfaceScene(scene: SurfaceSceneData, values: Readonly<Record<string, unknown>>): SurfaceSceneData {
  const out: SurfaceSceneData = {
    objects: scene.objects.map((o) => {
      const value = values[o.id];
      if (!Array.isArray(value) || value.length !== 4 || !value.every(isNumber)) return o;
      const [latitude, longitude, heading] = value as number[];
      const was = placementLatLon(o.placement);
      const kept = 'under' in o.placement && Math.abs(was.latitude - latitude) < SAME_SPOT && Math.abs(was.longitude - longitude) < SAME_SPOT;
      const degrees = Math.round((heading / DEG) * 100) / 100 || 0;
      const rest = Object.fromEntries(Object.entries(o).filter(([key]) => !PLACED_KEYS.includes(key)));
      return {
        id: o.id,
        shape: o.shape,
        placement: kept ? o.placement : { latitude, longitude },
        ...(degrees !== 0 ? { heading: degrees } : {}),
        ...rest,
      } as SurfaceObjectData;
    }),
  };
  return validateSurfaceScene(out);
}
