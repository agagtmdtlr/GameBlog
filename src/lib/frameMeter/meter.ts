/** 한 번 모아 낸 프레임 수치 */
export interface FrameStats {
  /** 초당 프레임 수 */
  readonly fps: number;
  /** 평균 프레임 시간 (ms) */
  readonly averageMs: number;
  /** 가장 긴 프레임 시간 (ms) */
  readonly worstMs: number;
}

/** 수치를 내는 간격 (초). 매 프레임 내면 숫자가 떨려 읽기 어렵다. */
export const FRAME_WINDOW_SECONDS = 0.25;

/**
 * 이보다 긴 프레임 사이 (초)는 버린다. 탭을 가렸다 돌아오면 requestAnimationFrame이 멈췄다 이어져
 * 한 번에 몇 초가 들어오는데, 그것을 넣으면 FPS가 한 번 바닥으로 떨어진다.
 */
const MAX_GAP_SECONDS = 1;

/**
 * 프레임 시각을 받아 간격마다 FPS·평균·최대 프레임 시간을 내는 측정기 (DOM·타이머 없음).
 * 공용 프레임 표시(`frameCounter.ts`)가 하나를 쓰고, 다른 곳은 `latestFrameStats`로 그 값을 읽는다.
 */
export class FrameMeter {
  private last: number | undefined;
  private elapsed = 0;
  private frames = 0;
  private worst = 0;

  constructor(private readonly windowSeconds = FRAME_WINDOW_SECONDS) {}

  /** 프레임마다 지금 시각(ms, `performance.now()`·rAF 시각)을 넣는다. 간격이 찼으면 수치를 돌려준다. */
  tick(nowMs: number): FrameStats | null {
    const gap = this.last === undefined ? 0 : (nowMs - this.last) / 1000;
    this.last = nowMs;
    if (gap <= 0) return null;
    if (gap > MAX_GAP_SECONDS) {
      this.reset();
      return null;
    }
    this.elapsed += gap;
    this.frames++;
    this.worst = Math.max(this.worst, gap);
    if (this.elapsed < this.windowSeconds) return null;
    const stats: FrameStats = {
      fps: this.frames / this.elapsed,
      averageMs: (this.elapsed / this.frames) * 1000,
      worstMs: this.worst * 1000,
    };
    this.reset();
    return stats;
  }

  private reset(): void {
    this.elapsed = 0;
    this.frames = 0;
    this.worst = 0;
  }
}

/** 표시에 쓸 짧은 글: `60 FPS  16.7 ms` */
export function formatFrameStats(stats: FrameStats): string {
  return `${Math.round(stats.fps)} FPS  ${stats.averageMs.toFixed(1)} ms`;
}
