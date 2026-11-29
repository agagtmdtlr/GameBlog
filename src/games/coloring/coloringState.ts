import type { Random } from './palette';

/**
 * 색칠 놀이 한 판의 상태. 다음에 칠할 색(`nextColor`)을 미리 뽑아 두고, 안 칠한 영역을 누르면 그 색이 칠해진다.
 * 칠한 영역은 다시 칠할 수 없다 (2026-11-29 사용자 요청). 모든 영역을 칠하면 완성이다.
 */
export class ColoringState {
  /** 영역 n의 색 번호 (`colors[n - 1]`). 칠하지 않았으면 -1 */
  private readonly colors: Int16Array;
  private filled = 0;
  private next: number;

  constructor(
    /** 영역 수 */
    regionCount: number,
    /** 색 묶음의 색 수 */
    private readonly paletteSize: number,
    private readonly random: Random,
  ) {
    if (paletteSize < 2) throw new Error('색이 두 가지 이상이어야 합니다');
    this.colors = new Int16Array(regionCount).fill(-1);
    this.next = Math.floor(this.random() * paletteSize);
  }

  get regionCount(): number {
    return this.colors.length;
  }

  get filledCount(): number {
    return this.filled;
  }

  get isComplete(): boolean {
    return this.filled === this.colors.length;
  }

  /** 다음에 칠할 색 번호 */
  get nextColor(): number {
    return this.next;
  }

  /** 영역 n의 색 번호. 칠하지 않았으면 -1 */
  colorOf(region: number): number {
    return this.colors[region - 1] ?? -1;
  }

  /** 영역을 칠할 수 있는지 (있는 영역이고 아직 안 칠했는지) */
  canPaint(region: number): boolean {
    return region >= 1 && region <= this.colors.length && this.colors[region - 1] < 0;
  }

  /**
   * 안 칠한 영역을 다음 색으로 칠하고 그 색 번호를 돌려준다. 다음 색은 방금 칠한 색과 다른 색으로 새로 뽑는다.
   * 이미 칠한 영역이면 아무것도 바꾸지 않고 -1
   */
  paint(region: number): number {
    if (region < 1 || region > this.colors.length) throw new Error(`없는 영역: ${region}`);
    if (!this.canPaint(region)) return -1;
    const color = this.next;
    this.colors[region - 1] = color;
    this.filled++;
    const other = Math.floor(this.random() * (this.paletteSize - 1));
    this.next = other >= color ? other + 1 : other;
    return color;
  }

  /** 영역마다의 색 번호 (`[n - 1]`, 칠하지 않았으면 -1). 저장용 */
  snapshot(): number[] {
    return Array.from(this.colors);
  }

  /**
   * 저장해 둔 색 번호로 되돌린다. 영역 수가 다르거나 색 번호가 묶음 밖이면 아무것도 바꾸지 않고 `false`
   */
  restore(colors: readonly number[]): boolean {
    if (colors.length !== this.colors.length) return false;
    if (!colors.every((color) => Number.isInteger(color) && color >= -1 && color < this.paletteSize)) return false;
    this.colors.set(colors);
    this.filled = colors.filter((color) => color >= 0).length;
    return true;
  }

  /** 칠하지 않은 영역 번호 */
  unfilledRegions(): number[] {
    const regions: number[] = [];
    this.colors.forEach((color, i) => color < 0 && regions.push(i + 1));
    return regions;
  }
}
