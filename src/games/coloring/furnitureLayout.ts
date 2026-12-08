import { noParams, planeSpace, readLayout, type KindSpec } from '../../lib/sceneObjects';
import LAYOUT_DATA from './layout.json';

/**
 * 색칠 놀이 방 안 가구의 종류 명세와 놓이는 곳 (배치 파일 `layout.json`, 공용 구조 `lib/sceneObjects`, docs/analysis/coloring.md).
 * 튜닝(`tuning.ts`)이 이것으로 가구 배치 페이지를 만들고, 집 조각(`house.ts`)이 가구의 지금 자리를 읽고,
 * 보기(`graphics/houseView.ts`)가 옮기기를 붙인다. 그래서 튜닝·three.js를 가져오지 않는다. GPU·DOM 없음.
 *
 * 가구의 조각(칠할 영역)은 `house.ts`가 만든다: 영역 번호가 조각 목록 차례라 배치 파일이 조각을 더하거나 빼지 않는다.
 * 배치 파일은 이미 있는 가구의 자리와 이름만 바꾼다.
 */

/** 가구 id (배치 파일의 id = 튜닝 `objects` 키 = 편집 대상 id). 집 조각이 이 이름으로 가구에 붙는다 */
export type FurnitureKey = 'rug' | 'table' | 'chairLeft' | 'chairRight' | 'sofa' | 'shelf' | 'stand' | 'plant';

type FurnitureKind = 'rug' | 'table' | 'chair' | 'sofa' | 'shelf' | 'stand' | 'plant';

const kind = (label: string, help?: string): KindSpec<Record<string, never>> => ({ label, ...(help ? { help } : {}), params: noParams });

/** 가구 종류 명세. 모양은 `house.ts`의 조각이 정해 모양 값이 없다 */
export const FURNITURE_KIND_SPECS: Readonly<Record<FurnitureKind, KindSpec<Record<string, never>>>> = {
  rug: kind('깔개'),
  table: kind('탁자'),
  chair: kind('의자'),
  sofa: kind('소파'),
  shelf: kind('책장'),
  stand: kind('스탠드', '달린 등(빛)이 따라간다'),
  plant: kind('화분'),
};

/**
 * 가구가 놓이는 바닥 판 → 월드 (열 우선 16개). 판 좌표 x = 월드 x, y = 월드 -z, z = 월드 y라 판 법선 둘레로 돌린 각이
 * three.js `rotation.y`와 같다.
 */
export const FLOOR_FRAME: readonly number[] = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];

/** 바닥 판: `[x, y, 돌린 각, 크기]`. 방 안쪽(±5). 크기는 바꾸지 않는다 */
export const FURNITURE_SPACES = { floor: planeSpace({ frame: () => FLOOR_FRAME, extent: 5, axes: ['x', 'y', 'turn'] }) };

/** 종류 명세·놓이는 곳 묶음 (`readLayout`·`writeLayout`·`layoutPage`에 넘긴다) */
export const FURNITURE_REGISTRY = { kinds: FURNITURE_KIND_SPECS, spaces: FURNITURE_SPACES };

/** 배치 파일 */
export const FURNITURE_LAYOUT_FILE = 'src/games/coloring/layout.json';

/** 읽은 배치 파일 (자리는 파일 값. 지금 자리는 튜닝 `objects` 값) */
export const FURNITURE_LAYOUT = readLayout(LAYOUT_DATA, FURNITURE_REGISTRY);

/** 배치 파일의 가구 id (파일 차례) */
export const FURNITURE_KEYS = FURNITURE_LAYOUT.objects.map((o) => o.id) as FurnitureKey[];
