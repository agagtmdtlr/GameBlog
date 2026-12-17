import { noParams, planeSpace, readLayout, type KindSpec, type SpaceDef } from '../../lib/sceneObjects';
import LAYOUT_DATA from './layout.json';

/**
 * 섬에 놓는 큰 오브제의 종류와 놓이는 곳 (배치 파일 `layout.json`, docs/lib/sceneObjects.md). GPU와 DOM에 의존하지 않는다.
 * 판 좌표는 x 오른쪽, y 뒤쪽(월드 -z), 높이 위쪽이다. 높이는 그 자리 땅에서 잰다.
 */

export interface RockShape {
  /** 모양을 정하는 씨앗 */
  readonly seed: number;
  /** 가로·높이·세로 */
  readonly size: readonly [number, number, number];
}
export interface LogShape {
  readonly length: number;
  readonly radius: number;
}
export interface SproutShape {
  readonly seed: number;
  readonly leaves: number;
  readonly length: number;
  /** 잎 색: 짙은 초록, 연두 */
  readonly tone: 'deep' | 'lime';
}

const positive = (raw: Record<string, unknown>, key: string, where: string): number => {
  const value = raw[key];
  if (typeof value !== 'number' || !(value > 0)) throw new Error(`${where}.${key}: 양수여야 한다`);
  return value;
};

const rock: KindSpec<RockShape> = {
  label: '돌',
  params(raw, where) {
    const size = raw.size;
    if (!Array.isArray(size) || size.length !== 3 || !size.every((v) => typeof v === 'number' && v > 0)) throw new Error(`${where}.size: 양수 셋이어야 한다`);
    return { seed: positive(raw, 'seed', where), size: [size[0], size[1], size[2]] };
  },
};
const log: KindSpec<LogShape> = {
  label: '통나무',
  params: (raw, where) => ({ length: positive(raw, 'length', where), radius: positive(raw, 'radius', where) }),
};
const sprout: KindSpec<SproutShape> = {
  label: '풀포기',
  params(raw, where) {
    if (raw.tone !== 'deep' && raw.tone !== 'lime') throw new Error(`${where}.tone: "deep"이나 "lime"이어야 한다`);
    return { seed: positive(raw, 'seed', where), leaves: positive(raw, 'leaves', where), length: positive(raw, 'length', where), tone: raw.tone };
  },
};
const handheld: KindSpec<Record<string, never>> = {
  label: '게임기',
  help: '옮기면 붙어 자란 덩굴·버섯·덤불이 함께 움직인다',
  params: noParams,
};

export const KIND_SPECS = { handheld, rock, log, sprout } as const;

/** 판 좌표 → 월드 (열 우선): x → +x, y → -z, 높이 → +y */
const FRAME = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1] as const;

export const SPACES: Readonly<Record<'ground', SpaceDef>> = {
  ground: planeSpace({ frame: () => FRAME, extent: 1.6, scale: [0.3, 3] }),
};

export const LAYOUT_FILE = 'src/content/overgrown/layout.json';
export const LAYOUT = readLayout(LAYOUT_DATA, { kinds: KIND_SPECS, spaces: SPACES });
