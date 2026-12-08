import { planeSpace, readLayout, type KindSpec, type SpaceDef } from '../../lib/sceneObjects';
import LAYOUT_DATA from './layout.json';

/**
 * 메인 페이지 책상 소품의 종류 명세와 놓이는 곳 (배치 파일 `layout.json`, 공용 구조 `lib/sceneObjects`, docs/analysis/home.md).
 * 튜닝(`tuning.ts`)이 이것으로 오브젝트 배치 페이지를 만들고, 보기(`graphics/deskObjects.ts`)가 만들기·옮기기를 붙여 소품을 만든다.
 * 그래서 튜닝·three.js를 가져오지 않는다. GPU·DOM 없음.
 *
 * 게임기·책상은 화면 구도와 빛의 기준이라, 탁상 시계는 화면 크기마다 자리를 고르므로 배치 파일에 넣지 않는다 (편집기에서 고르기만 된다).
 */

/** 책상 소품 종류 이름 */
export type DeskKind = 'magazine' | 'keyboard' | 'discs' | 'earphones';

/** 모양 값이 없는 종류: `params`를 비워 둔다 */
function deskKind(spec: Omit<KindSpec<Record<string, never>>, 'params'>): KindSpec<Record<string, never>> {
  return {
    ...spec,
    params: (raw, where) => {
      const extra = Object.keys(raw);
      if (extra.length > 0) throw new Error(`${where}: 이 종류는 모양 값이 없다 (${extra.join(', ')})`);
      return {};
    },
  };
}

/** 책상 소품의 종류 명세. 재질 슬롯 키는 튜닝 `materials` 페이지의 키다 */
export const DESK_KIND_SPECS: Readonly<Record<DeskKind, KindSpec<Record<string, never>>>> = {
  magazine: deskKind({
    label: '잡지',
    help: '게임기 오른쪽 위에 놓인 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다',
    materials: [
      { key: 'magazineCover', label: '표지' },
      { key: 'magazinePages', label: '종이 옆면' },
    ],
  }),
  keyboard: deskKind({
    label: '옛 키보드',
    help: '게임기 왼쪽 위에 놓인 옛 키보드. 화면 가장자리에 걸쳐 일부만 보인다',
    materials: [
      { key: 'keyboardCase', label: '몸통' },
      { key: 'keyboardKeys', label: '키캡' },
    ],
  }),
  discs: deskKind({
    label: '게임 디스크 무더기',
    help: '무더기 가운데. 옮기거나 돌리면 잡지·게임기 위로 다시 떨어뜨려 쌓는다 (크기는 바꾸지 않는다)',
    axes: ['x', 'y', 'turn'],
  }),
  earphones: deskKind({
    label: '유선 이어폰',
    help: '게임기 곁 책상에 풀어 놓은 유선 이어폰 (외부 모델, 저작권 표시는 src/home/credits.ts)',
    materials: [{ key: 'earphonesBody', label: '몸체·줄' }],
  }),
};

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;

/**
 * 책상 판: 게임기 가운데 기준 눕힌 책상 판의 x·y(판 좌표 z = 0이 책상 윗면), 돌린 각, 크기. 책상(16 × 16) 안쪽.
 * `frame`(판 좌표 → 월드)은 보기가 준다. 튜닝 페이지에는 쓰이지 않아 기본값은 단위 행렬이다.
 */
export const deskSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 7, scale: [0.5, 2] });

/** 책상 소품이 놓이는 곳 */
export const DESK_SPACES = { desk: deskSpace() };

/** 종류 명세·놓이는 곳 묶음 (`readLayout`·`writeLayout`·`layoutPage`에 넘긴다) */
export const DESK_REGISTRY = { kinds: DESK_KIND_SPECS, spaces: DESK_SPACES };

/** 배치 파일 */
export const DESK_LAYOUT_FILE = 'src/home/handheld/layout.json';

/** 읽은 배치 파일 (자리는 파일 값. 지금 자리는 튜닝 `objects` 값) */
export const DESK_LAYOUT = readLayout(LAYOUT_DATA, DESK_REGISTRY);
