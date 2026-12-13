/**
 * 햇빛 그림자 깊이 그림을 다시 쓰는 판단 (2026-12-14 사용자 요청: GPU 시간을 줄이려 그림자를 매 프레임 다시 그리지 않는다).
 * 그림자를 드리우는 것(caster)을 프레임마다 받아, 멈춘 것은 미리 그려 둔 정적 깊이 그림에 넣고 움직이는 것만 매 프레임 그 위에 그리게 나눈다.
 * 자리(월드 행렬)나 모양(지오메트리·정점 버전)이 지난 프레임과 다르면 움직인 것이고, `settleFrames` 프레임 동안 그대로면 멈춘 것으로 본다.
 * 정적 그림에 든 것이 움직이기 시작하거나, 움직이던 것이 멈추거나, 그리는 것이 생기거나 빠지면 정적 그림을 다시 그린다(`bake`).
 * three.js를 모른다: 자리와 모양은 `read`가 준다 (테스트가 가짜를 넣는다). 쓰는 곳은 `sunShadow.ts`.
 */
export interface CasterSnapshot {
  /** 월드 행렬 16개 값 */
  readonly matrix: ArrayLike<number>;
  /** 모양이 바뀌면 달라지는 값 (지오메트리 id와 정점 버전을 이은 것) */
  readonly shape: string;
}

export interface CasterPlan<T> {
  /** 정적 깊이 그림을 다시 그려야 하는지 */
  readonly bake: boolean;
  /** 정적 그림에 드는 것 (`bake`일 때 그린다) */
  readonly still: readonly T[];
  /** 매 프레임 정적 그림 위에 그리는 것 */
  readonly moving: readonly T[];
}

interface CasterState {
  readonly matrix: Float64Array;
  shape: string;
  /** 자리·모양이 그대로인 프레임 수 */
  stillFrames: number;
  /** 지금 정적 그림에 들어 있는지 */
  baked: boolean;
}

/** 움직임이 그친 뒤 정적 그림에 다시 넣기까지 기다리는 프레임 수 (키캡이 튕겨 돌아오는 동안 정적 그림을 거듭 다시 그리지 않게) */
export const SETTLE_FRAMES = 30;

export class ShadowCasterTracker<T extends object> {
  private readonly states = new Map<T, CasterState>();
  private readonly seen = new Set<T>();

  constructor(private readonly settleFrames = SETTLE_FRAMES) {}

  /**
   * 이번 프레임의 그리는 것으로 계획을 낸다. `force`면 무조건 정적 그림을 다시 그린다 (그림 범위가 바뀌었을 때).
   * 처음 보는 것은 멈춘 것으로 넣는다 (움직이면 다음 프레임에 옮긴다).
   */
  update(casters: readonly T[], read: (caster: T) => CasterSnapshot, force = false): CasterPlan<T> {
    let bake = force;
    this.seen.clear();
    for (const caster of casters) {
      this.seen.add(caster);
      const { matrix, shape } = read(caster);
      let state = this.states.get(caster);
      if (!state) {
        state = { matrix: Float64Array.from(matrix as ArrayLike<number>), shape, stillFrames: this.settleFrames, baked: false };
        this.states.set(caster, state);
        bake = true;
        continue;
      }
      let moved = state.shape !== shape;
      for (let i = 0; i < 16; i++) {
        if (state.matrix[i] !== matrix[i]) {
          moved = true;
          state.matrix[i] = matrix[i];
        }
      }
      state.shape = shape;
      state.stillFrames = moved ? 0 : Math.min(state.stillFrames + 1, this.settleFrames);
      if (state.baked !== state.stillFrames >= this.settleFrames) bake = true;
    }
    for (const caster of this.states.keys()) {
      if (this.seen.has(caster)) continue;
      this.states.delete(caster);
      bake = true;
    }
    const still: T[] = [];
    const moving: T[] = [];
    for (const caster of casters) {
      const state = this.states.get(caster)!;
      if (bake) state.baked = state.stillFrames >= this.settleFrames;
      (state.baked ? still : moving).push(caster);
    }
    return { bake, still, moving };
  }

  /** 기억을 비운다 (다음 `update`는 모두 처음 보는 것이다) */
  reset(): void {
    this.states.clear();
  }
}
