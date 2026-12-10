/**
 * 느린 박자 (예: 뱀이 0.15초마다 한 칸). 고정 간격 진행(`fixedStep(dt)`)에서 받은 시간을 세어 박자가 몇 번 찼는지 알려 준다.
 * 프레임 시간이 아니라 고정 걸음을 세므로 멈춘 동안에는 박자도 멈추고, 같은 걸음 수에 같은 박자 수가 나온다.
 */
export class Ticker {
  private elapsed = 0;
  private interval: number;

  constructor(intervalSeconds: number) {
    this.interval = checkInterval(intervalSeconds);
  }

  get intervalSeconds(): number {
    return this.interval;
  }

  /** 박자 간격을 바꾼다 (빨라지기). 쌓인 시간은 그대로 두고 새 간격으로 센다. */
  setInterval(seconds: number): void {
    this.interval = checkInterval(seconds);
  }

  /** `dt`초를 더하고, 이번에 찬 박자 수를 돌려준다. */
  advance(dt: number): number {
    this.elapsed += Math.max(dt, 0);
    let ticks = 0;
    // 고정 걸음을 더한 값의 부동소수 오차로 박자가 한 걸음 늦어지지 않게 아주 작은 여유를 둔다 (1/120초 × 15 = 0.125초).
    while (this.elapsed >= this.interval * (1 - 1e-9)) {
      this.elapsed -= this.interval;
      ticks++;
    }
    return ticks;
  }

  /** 다음 박자까지 간 비율 (0~1). 박자 사이를 보간해 그릴 때 쓴다. */
  get progress(): number {
    return Math.min(Math.max(this.elapsed / this.interval, 0), 1);
  }

  /** 쌓인 시간을 버린다 (새 판). */
  reset(): void {
    this.elapsed = 0;
  }
}

function checkInterval(seconds: number): number {
  if (!(seconds > 0) || !Number.isFinite(seconds)) throw new Error(`박자 간격은 0보다 큰 초여야 합니다: ${seconds}`);
  return seconds;
}
