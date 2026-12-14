/**
 * 오브젝트 배치 데이터와 스폰 구조 (docs/lib/sceneObjects.md, 결정 docs/tools/layoutApp.md).
 *
 * 콘텐츠마다 배치 파일(`layout.json`) 하나에 정적인 오브젝트의 종류(`kind`)·놓이는 곳(`space`)·자리(`transform`)·모양 값(`params`)을 두고,
 * 콘텐츠가 종류와 놓이는 곳을 등록하면 이 모듈이 파일을 읽어 검사하고, 오브젝트를 만들고(종류의 `build`), 자리를 바꾸면 옮기고(`place`),
 * 편집기에 올릴 튜닝 배치 페이지와 편집 대상 목록을 만든다.
 *
 * 그리기 방식(three.js 객체, 엔진 그리기 항목)은 모른다: 종류가 만든 것(`instance`)을 콘텐츠가 그린다. three.js·DOM·엔진에 의존하지 않는다.
 *
 * ```ts
 * const LAYOUT = readLayout(layoutData, { kinds: KINDS, spaces: SPACES });
 * const page = layoutPage({ file: 'src/content/home/handheld/layout.json', data: layoutData, layout: LAYOUT, spaces: SPACES, label: '책상 소품 배치' });
 * const objects = spawnLayout(LAYOUT, KINDS, TUNING.values.objects);
 * followTuning(TUNING, 'objects', objects, (o) => …);
 * ```
 */
import type { Bounds, EditableObject, EditablePlacement, Sphere } from '../editable';
import type { ShaderPage, TransformAxis, TransformParam } from '../tuning';

/** 배치 파일 형식 버전. 꼴을 바꾸면 올리고 읽을 때 옮긴다 */
export const LAYOUT_VERSION = 1;

/** 편집기·튜닝의 기준 자리 값 `[a, b, 돌림 rad, 크기, 높이]` (판: x·y와 판에서 들어 올린 높이, 구 표면: 위도°·경도°, 높이는 늘 0) */
export type Spot = [number, number, number, number, number];

/** 수 넷(높이 전) 또는 다섯을 기준 자리로 읽는다. 아니면 `null` */
export function toSpot(v: unknown): Spot | null {
  if (!Array.isArray(v) || (v.length !== 4 && v.length !== 5) || !v.every(isNumber)) return null;
  return [v[0], v[1], v[2], v[3], v[4] ?? 0];
}

/** 배치 파일의 오브젝트 한 개 (적힌 그대로) */
export interface LayoutObjectData {
  /** 콘텐츠 안에서 유일. 튜닝·편집기의 키라 바꾸지 않는다 */
  id: string;
  /** 편집기 목록에 보일 이름 (없으면 종류 이름). 같은 종류가 여럿일 때 가른다 */
  label?: string;
  /** 무엇을 만들지 (콘텐츠가 등록한 종류 이름) */
  kind: string;
  /** 놓이는 곳 (콘텐츠가 등록한 이름) */
  space: string;
  /** 놓이는 곳 좌표의 자리. 꼴은 놓이는 곳이 정한다 */
  transform: unknown;
  /** 종류별 모양 값. 꼴은 종류가 정한다 */
  params?: Record<string, unknown>;
}

/** 배치 파일 전체. 다른 맨 위 값(메인 페이지 카메라 `camera` 같은 것)은 콘텐츠 몫이고 쓰기가 그대로 둔다 */
export interface LayoutData {
  version: number;
  objects: LayoutObjectData[];
  [section: string]: unknown;
}

/**
 * 놓이는 곳. 파일의 `transform`과 기준 자리 값(`Spot`)을 오가고, 편집기에 놓이는 공간을 준다.
 * 판(`planeSpace`)과 구 표면(`sphereSpace`)이 있다.
 */
export interface SpaceDef {
  readonly type: 'plane' | 'sphere';
  /** 파일의 자리를 기준 자리 값으로. 잘못되면 `where`를 적어 예외 */
  read(transform: unknown, where: string): Spot;
  /** 기준 자리 값을 파일에 적을 꼴로. `previous`는 지금 파일에 적힌 자리 */
  write(spot: Spot, previous: unknown): unknown;
  /** 편집기 손잡이가 놓이는 공간 */
  edit(): { frame(): readonly number[] } | { sphere(): Sphere };
  /** 튜닝 `transform` 값의 꼴 (바꿀 수 있는 축, 판 위 거리, 크기 범위) */
  readonly param: Pick<TransformParam, 'axes' | 'extent' | 'scale'>;
}

/**
 * 종류의 명세. 이름·도움말·바꿀 축·재질 슬롯과 모양 값 검사. 그리기 없이 읽기·튜닝 페이지(`readLayout`·`writeLayout`·`layoutPage`)에 쓴다.
 * GPU를 쓰는 콘텐츠는 이것을 튜닝 쪽 파일에 두고, 보기 코드에서 만들기·옮기기를 붙여 `KindDef`로 쓴다.
 */
export interface KindSpec<P = unknown> {
  /** 편집기 목록에 보일 이름 (없으면 id) */
  readonly label?: string;
  /** 편집기 자리 칸 도움말 */
  readonly help?: string;
  /** 바꿀 수 있는 축. 없으면 놓이는 곳이 정한 축 */
  readonly axes?: readonly TransformAxis[];
  /** 재질 슬롯 (튜닝의 `material` 값 키와 패널 이름). 편집 대상에 붙는다 (`editableObjects`의 `materialsPage`) */
  readonly materials?: readonly { readonly key: string; readonly label: string }[];
  /** 모양 값 검사. 잘못되면 `where`를 적어 예외 */
  params(raw: Record<string, unknown>, where: string): P;
}

/** 종류. 명세에 만들기·옮기기·고르기 상자를 더한 것. `I`는 콘텐츠가 그리는 것 */
export interface KindDef<P = unknown, I = unknown> extends KindSpec<P> {
  /** 오브젝트를 만든다 */
  build(object: { id: string; params: P }, spot: Spot): I;
  /** 자리를 바꾼다. 같은 객체를 고쳐 쓴다 (충돌 목록 같은 것이 쥐고 있어도 따라오게) */
  place(instance: I, spot: Spot): void;
  /** 편집기 고르기 상자 (제 좌표 상자 + 월드 행렬). 없으면 편집 대상에 넣지 않는다 */
  bounds?(instance: I): Bounds | null;
}

export type KindSpecs = Readonly<Record<string, KindSpec<any>>>;
export type Kinds = Readonly<Record<string, KindDef<any, any>>>;
export type Spaces = Readonly<Record<string, SpaceDef>>;

/** 모양 값이 없는 종류의 `params`: 아무것도 적지 않아야 한다 */
export function noParams(raw: Record<string, unknown>, where: string): Record<string, never> {
  const extra = Object.keys(raw);
  if (extra.length > 0) throw new Error(`${where}: 이 종류는 모양 값이 없다 (${extra.join(', ')})`);
  return {};
}

/** 읽은 오브젝트 하나 */
export interface LayoutObject<P = unknown> {
  readonly id: string;
  /** 오브젝트 이름 (파일의 `label`) */
  readonly label?: string;
  readonly kind: string;
  readonly space: string;
  /** 파일에 적힌 자리 */
  readonly spot: Spot;
  readonly params: P;
}

/** 읽은 배치 파일 */
export interface Layout {
  readonly data: LayoutData;
  readonly objects: readonly LayoutObject[];
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ID = /^[A-Za-z][A-Za-z0-9_-]*$/;
const DEG = Math.PI / 180;

/** 배치 파일을 읽어 검사한다. 잘못된 값이 있으면 어느 오브젝트의 어느 값인지 적어 예외를 던진다 */
export function readLayout(data: unknown, { kinds, spaces }: { kinds: KindSpecs; spaces: Spaces }): Layout {
  if (!isRecord(data)) throw new Error('배치 파일이 객체가 아니다');
  if (data.version !== LAYOUT_VERSION) throw new Error(`배치 파일 version: ${LAYOUT_VERSION}이어야 한다`);
  if (!Array.isArray(data.objects)) throw new Error('배치 파일에 objects 배열이 없다');
  const ids = new Set<string>();
  const objects = data.objects.map((raw: unknown, i): LayoutObject => {
    const where = `objects[${i}]`;
    if (!isRecord(raw)) throw new Error(`${where}: 객체여야 한다`);
    const { id, label, kind, space, transform, params = {} } = raw;
    if (typeof id !== 'string' || !ID.test(id)) throw new Error(`${where}.id: 영문자로 시작하는 이름이어야 한다`);
    if (ids.has(id)) throw new Error(`${where}.id: "${id}"가 겹친다`);
    ids.add(id);
    const at = `${where}(${id})`;
    const kindDef = typeof kind === 'string' ? kinds[kind] : undefined;
    if (!kindDef) throw new Error(`${at}.kind: ${Object.keys(kinds).map((k) => `"${k}"`).join(', ')} 중 하나여야 한다`);
    const spaceDef = typeof space === 'string' ? spaces[space] : undefined;
    if (!spaceDef) throw new Error(`${at}.space: ${Object.keys(spaces).map((k) => `"${k}"`).join(', ')} 중 하나여야 한다`);
    if (!isRecord(params)) throw new Error(`${at}.params: 객체여야 한다`);
    if (label !== undefined && (typeof label !== 'string' || label.trim() === '')) throw new Error(`${at}.label: 빈 글자가 아닌 글자여야 한다`);
    return {
      id,
      ...(label !== undefined ? { label: label as string } : {}),
      kind: kind as string,
      space: space as string,
      spot: spaceDef.read(transform, `${at}.transform`),
      params: kindDef.params(params, `${at}.params`),
    };
  });
  return { data: data as unknown as LayoutData, objects };
}

/**
 * 기준 자리 값(id → 값)을 넣은 배치 파일 내용. 자리(`transform`)만 바꾸고 다른 값과 키 차례는 그대로 둔다.
 * 값이 없거나 꼴이 틀린 오브젝트는 그대로 둔다. 결과를 다시 읽어 검사한다.
 */
export function writeLayout(
  data: LayoutData,
  values: Readonly<Record<string, unknown>>,
  registry: { kinds: KindSpecs; spaces: Spaces },
): LayoutData {
  const out: LayoutData = {
    ...data,
    objects: data.objects.map((o) => {
      const value = values[o.id];
      const spot = toSpot(value);
      if (!spot) return o;
      const transform = registry.spaces[o.space].write(spot, o.transform);
      return Object.fromEntries(Object.entries(o).map(([key, v]) => [key, key === 'transform' ? transform : v])) as unknown as LayoutObjectData;
    }),
  };
  readLayout(out, registry);
  return out;
}

/**
 * 배치 앱(`npm run edit -- --layout`, `src/layout/contents.ts`)에 올라간 콘텐츠 id. 이 콘텐츠들의 배치는 앱에서만 고치고,
 * 실제 화면 편집기(`?edit`)는 재질만 바꾼다 (결정 L8, docs/tools/layoutApp.md). 앱에 콘텐츠를 올리면 여기에도 더한다.
 */
export const LAYOUT_APP_CONTENTS = ['home'] as const;
export type LayoutAppContent = (typeof LAYOUT_APP_CONTENTS)[number];

/** 이 콘텐츠의 배치를 배치 앱에서 고치는지 */
export const placedInLayoutApp = (contentId: string | null): boolean => (LAYOUT_APP_CONTENTS as readonly (string | null)[]).includes(contentId);

/**
 * 편집기에 올릴 튜닝 배치 페이지 (`kind: 'objects'`, 값은 배치 파일에 저장). 오브젝트마다 기준 자리 값이고,
 * 기본값(⌂)은 페이지를 열 때 파일의 자리다.
 */
export function layoutPage({
  file,
  layout,
  kinds,
  spaces,
  label,
  help,
}: {
  /** 저장소 기준 배치 파일 경로 (예: `src/content/home/handheld/layout.json`) */
  file: string;
  layout: Layout;
  kinds: KindSpecs;
  spaces: Spaces;
  /** 패널에 보일 페이지 이름 */
  label: string;
  /** 자리 칸 도움말 (종류에 `help`가 없을 때) */
  help?: string;
}): ShaderPage {
  return {
    label,
    kind: 'objects',
    placement: true,
    store: {
      file,
      saved: Object.fromEntries(layout.objects.map((o) => [o.id, o.spot])),
      // 같은 파일을 쓰는 다른 페이지(카메라 같은 것)가 앞에서 만든 내용이 있으면 그 위에 쓴다
      write: (values, base) => writeLayout((base as LayoutData | undefined) ?? layout.data, values, { kinds, spaces }),
    },
    params: Object.fromEntries(
      layout.objects.map((o): [string, TransformParam] => {
        const space = spaces[o.space];
        const kind = kinds[o.kind];
        const text = kind.help ?? help;
        return [
          o.id,
          {
            type: 'transform',
            space: space.type,
            default: o.spot,
            ...space.param,
            ...(kind.axes ? { axes: kind.axes } : {}),
            label: o.label ?? kind.label ?? o.id,
            ...(text ? { help: text } : {}),
          },
        ];
      }),
    ),
  };
}

/** 만든 오브젝트 하나 */
export interface SpawnedObject<I = unknown> {
  readonly id: string;
  readonly label?: string;
  readonly kind: string;
  readonly space: string;
  readonly instance: I;
  /** 지금 자리 */
  spot: Spot;
}


/** 배치를 읽은 대로 만든다. `spots`(id → 기준 자리 값, 튜닝 값)가 있으면 파일의 자리 대신 쓴다 */
export function spawnLayout<I = unknown>(layout: Layout, kinds: Kinds, spots: Readonly<Record<string, unknown>> = {}): SpawnedObject<I>[] {
  return layout.objects.map((o) => {
    const given = spots[o.id];
    const spot: Spot = toSpot(given) ?? [...o.spot];
    return { id: o.id, ...(o.label ? { label: o.label } : {}), kind: o.kind, space: o.space, instance: kinds[o.kind].build({ id: o.id, params: o.params }, spot) as I, spot };
  });
}

/** 만든 오브젝트를 새 자리로 옮긴다 */
export function placeSpawned<I>(object: SpawnedObject<I>, kinds: Kinds, spot: Spot): void {
  object.spot = [...spot];
  kinds[object.kind].place(object.instance, object.spot);
}

/**
 * 튜닝 배치 페이지의 값이 바뀌면(편집기) 오브젝트를 옮기고 `moved`를 부른다. 떼는 함수를 돌려준다.
 * `tuning`은 `lib/tuning`의 `Tuning`(onChange만 쓴다).
 */
export function followTuning<I>(
  tuning: { onChange(listener: (change: { key: string; value: unknown }) => void, page?: string): () => void },
  page: string,
  objects: readonly SpawnedObject<I>[],
  kinds: Kinds,
  moved: (object: SpawnedObject<I>) => void = () => {},
): () => void {
  return tuning.onChange(({ key, value }) => {
    const object = objects.find((o) => o.id === key);
    const spot = toSpot(value);
    if (!object || !spot) return;
    placeSpawned(object, kinds, spot);
    moved(object);
  }, page);
}

/**
 * 편집기에 올릴 편집 대상 목록. 종류에 `bounds`가 없는 것은 뺀다. 자리는 튜닝 `page`의 그 id 값이고,
 * `materialsPage`가 있으면 종류의 재질 슬롯을 그 페이지의 값으로 붙인다.
 */
export function editableObjects<I>(
  objects: readonly SpawnedObject<I>[],
  { kinds, spaces, page, group, materialsPage }: { kinds: Kinds; spaces: Spaces; page: string; group?: string; materialsPage?: string },
): EditableObject[] {
  return objects.flatMap((o) => {
    const kind = kinds[o.kind] as KindDef<unknown, I>;
    if (!kind.bounds) return [];
    const placement = { page, key: o.id, ...spaces[o.space].edit() } as EditablePlacement;
    const materials = materialsPage && kind.materials?.length ? kind.materials.map(({ key, label }) => ({ page: materialsPage, key, label })) : null;
    return [
      { id: o.id, label: o.label ?? kind.label ?? o.id, ...(group ? { group } : {}), bounds: () => kind.bounds!(o.instance), placement, ...(materials ? { materials } : {}) },
    ];
  });
}

// ---------- 놓이는 곳 ----------

/** 판 위. 파일의 자리는 기준 자리 값 그대로 `[x, y, 돌림 rad, 크기]`, 들어 올렸으면 `[…, 높이]`이다 */
export function planeSpace({
  frame,
  extent,
  axes,
  scale,
}: {
  /** 판 좌표 → 월드 행렬 (열 우선 16개, 판 좌표 z = 0이 놓이는 면) */
  frame: () => readonly number[];
  /** 판 가운데에서 x·y가 갈 수 있는 거리 (±) */
  extent: number;
  axes?: readonly TransformAxis[];
  scale?: readonly [number, number];
}): SpaceDef {
  return {
    type: 'plane',
    read(transform, where) {
      const spot = toSpot(transform);
      if (!spot) throw new Error(`${where}: [x, y, 돌림 rad, 크기] 또는 [x, y, 돌림 rad, 크기, 높이] 수여야 한다`);
      if (spot[3] <= 0) throw new Error(`${where}: 크기는 양수여야 한다`);
      return spot;
    },
    // 높이 0은 적지 않는다 (높이를 더하기 전 파일과 같은 꼴)
    write: (spot) => (spot[4] === 0 ? spot.slice(0, 4) : [...spot]),
    edit: () => ({ frame }),
    param: { extent, ...(axes ? { axes } : {}), ...(scale ? { scale } : {}) },
  };
}

/** 위도·경도(도) */
export interface LatLon {
  latitude: number;
  longitude: number;
}

/** 위도·경도가 같은 자리로 볼 만큼 가까운지 (도) */
const SAME_SPOT = 1e-3;

/**
 * 구 표면. 파일의 자리는 `{ latitude, longitude, heading? }`(도) 또는 `{ under: <기준 이름>, heading? }`(그 기준 바로 아래, 기준이 움직이면 따라간다)이다.
 * 기준 아래였던 것은 자리를 옮기지 않으면 그대로 두고, 옮기면 위도·경도로 적는다. 방향 0은 적지 않는다. 크기는 늘 1이다.
 */
export function sphereSpace({
  sphere,
  anchors = {},
}: {
  /** 놓이는 구 (가운데·반지름) */
  sphere: () => Sphere;
  /** `under`로 가리킬 수 있는 기준 (이름 → 지금 그 바로 아래 위도·경도) */
  anchors?: Readonly<Record<string, () => LatLon>>;
}): SpaceDef {
  const anchorNames = Object.keys(anchors);
  const latLonOf = (o: Record<string, unknown>): LatLon => (typeof o.under === 'string' ? anchors[o.under]() : { latitude: o.latitude as number, longitude: o.longitude as number });
  return {
    type: 'sphere',
    read(transform, where) {
      if (!isRecord(transform)) throw new Error(`${where}: { latitude, longitude } 또는 { under }여야 한다`);
      if ('under' in transform) {
        if (typeof transform.under !== 'string' || !anchors[transform.under]) {
          throw new Error(`${where}.under: ${anchorNames.length ? anchorNames.map((k) => `"${k}"`).join(', ') : '(기준 없음)'} 중 하나여야 한다`);
        }
      } else if (!isNumber(transform.latitude) || !isNumber(transform.longitude) || Math.abs(transform.latitude) > 90) {
        throw new Error(`${where}: { latitude(-90~90), longitude } 또는 { under }여야 한다`);
      }
      const heading = transform.heading ?? 0;
      if (!isNumber(heading) || Math.abs(heading) > 360) throw new Error(`${where}.heading: -360~360(도)이어야 한다`);
      const { latitude, longitude } = latLonOf(transform);
      return [latitude, longitude, heading * DEG, 1, 0];
    },
    write([latitude, longitude, heading], previous) {
      const was = isRecord(previous) ? previous : {};
      const anchored = typeof was.under === 'string' && anchors[was.under];
      const before = anchored ? latLonOf(was) : null;
      const kept = before && Math.abs(before.latitude - latitude) < SAME_SPOT && Math.abs(before.longitude - longitude) < SAME_SPOT;
      const degrees = Math.round((heading / DEG) * 100) / 100 || 0;
      return { ...(kept ? { under: was.under } : { latitude, longitude }), ...(degrees !== 0 ? { heading: degrees } : {}) };
    },
    edit: () => ({ sphere }),
    param: { axes: ['x', 'y', 'turn'] },
  };
}
