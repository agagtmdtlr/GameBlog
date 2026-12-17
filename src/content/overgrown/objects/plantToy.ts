import { clamp } from '../../../lib/math/math';

/**
 * 게임기 액정의 화분 놀이 (docs/content/overgrown.md "버튼"). GPU와 DOM에 의존하지 않는다.
 * A로 자라고 B로 줄어들고, 십자 버튼으로 기울고, SELECT로 밤낮이 바뀌고, START로 씨앗부터 다시 한다.
 */
export const COLUMNS = 20;
export const ROWS = 18;
/** 씨앗 0, 싹 1, 잎 두 장 2, 봉오리 3, 꽃 4 */
export const LAST_STAGE = 4;

export type ToyButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'select' | 'start' | 'screen';

export class PlantToy {
  stage = 2;
  /** 기운 칸 수 (-2 왼쪽 ~ 2 오른쪽) */
  lean = 0;
  night = false;

  /** 버튼 하나를 누른다. 그림이 달라지면 true */
  press(button: ToyButton): boolean {
    const before = `${this.stage}|${this.lean}|${this.night}`;
    switch (button) {
      case 'a':
      case 'up':
      case 'screen':
        this.stage = Math.min(LAST_STAGE, this.stage + 1);
        break;
      case 'b':
      case 'down':
        this.stage = Math.max(0, this.stage - 1);
        break;
      case 'left':
        this.lean = clamp(this.lean - 1, -2, 2);
        break;
      case 'right':
        this.lean = clamp(this.lean + 1, -2, 2);
        break;
      case 'select':
        this.night = !this.night;
        break;
      case 'start':
        this.stage = 0;
        this.lean = 0;
        break;
    }
    return before !== `${this.stage}|${this.lean}|${this.night}`;
  }

  /** 액정 칸마다의 밝기 단계 (0 밝음 ~ 3 어두움), 행 먼저 */
  cells(): number[] {
    const cells = new Array<number>(COLUMNS * ROWS).fill(0);
    const set = (x: number, y: number, tone: number) => {
      if (x >= 0 && x < COLUMNS && y >= 0 && y < ROWS) cells[y * COLUMNS + x] = tone;
    };
    const stamp = (rows: readonly string[], x: number, y: number) =>
      rows.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && set(x + i, y + j, Number(c))));

    stamp(POT, 1, 14);
    if (this.night) stamp(MOON, 15, 1);
    if (this.stage === 0) {
      stamp(['33'], 9, 13);
      return cells;
    }
    // 줄기는 위로 갈수록 기운 쪽으로 밀린다
    const top = [13, 11, 8, 5, 5][this.stage];
    const shift = (y: number) => Math.round((this.lean * (13 - y)) / (13 - 4));
    for (let y = 13; y >= top; y--) stamp(['33'], 9 + shift(y), y);
    if (this.stage === 1) stamp(SPROUT, 7 + shift(top), top - 1);
    else {
      const y = this.stage === 2 ? 2 : 6;
      stamp(LEAVES, 3 + shift(y + 4), y);
    }
    if (this.stage === 3) stamp(BUD, 8 + shift(4), 2);
    if (this.stage === 4) stamp(FLOWER, 6 + shift(3), 0);
    return cells;
  }
}

const POT = ['33333333333333333', '32222222222222223', '.322122221222223.', '..3333333333333..'] as const;
const MOON = ['.33.', '3...', '3...', '.33.'] as const;
const SPROUT = ['33..33', '.3333.'] as const;
const LEAVES = [
  '..33......33..',
  '.3223....3223.',
  '322223..322223',
  '322113..311223',
  '.32213..31223.',
  '..3323..3233..',
  '....333333....',
] as const;
const BUD = ['.33.', '3223', '3113', '.33.'] as const;
const FLOWER = ['..3333..', '.322223.', '32311323', '32111123', '32311323', '.322223.', '..3333..'] as const;
