/** 한 간격 동안 모은 작업 시간 (CPU·GPU 한쪽) */
export interface WorkStats {
  /** 한 프레임의 평균 작업 시간 (ms) */
  readonly averageMs: number;
  /** 가장 긴 한 프레임의 작업 시간 (ms) */
  readonly worstMs: number;
  /** 간격 동안 더한 작업 시간 (ms) */
  readonly totalMs: number;
  /** 잰 프레임 수 */
  readonly samples: number;
}

/** 프레임마다 작업 시간(ms)을 더하고, 꺼낼 때 평균·최대를 내고 비운다 (DOM·타이머 없음). */
export class WorkWindow {
  private total = 0;
  private worst = 0;
  private count = 0;

  add(ms: number): void {
    if (!(ms >= 0) || !Number.isFinite(ms)) return;
    this.total += ms;
    this.worst = Math.max(this.worst, ms);
    this.count++;
  }

  /** 모은 것을 꺼내고 비운다. 잰 프레임이 없으면 `null`. */
  take(): WorkStats | null {
    if (this.count === 0) return null;
    const stats: WorkStats = { averageMs: this.total / this.count, worstMs: this.worst, totalMs: this.total, samples: this.count };
    this.clear();
    return stats;
  }

  clear(): void {
    this.total = 0;
    this.worst = 0;
    this.count = 0;
  }
}
