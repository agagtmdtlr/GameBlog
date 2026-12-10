/** 콘텐츠가 고정 간격을 정하지 않을 때 쓰는 간격 (120Hz) */
export const DEFAULT_FIXED_STEP_SECONDS = 1 / 120;
/** 한 프레임에 계산하는 시간의 상한. 탭 복귀처럼 간격이 크게 벌어져도 이만큼만 진행한다. */
export const MAX_FRAME_SECONDS = 0.1;

/**
 * 렌더링 주기와 무관하게 일정한 간격으로 물리를 계산한다.
 * 탭 복귀처럼 프레임 간격이 크게 벌어지면 흘러간 시간을 버려 한꺼번에 계산하지 않는다.
 * 간격은 콘텐츠가 정할 수 있다 (`setStep`, 실행 틀의 `RuntimeContext.clock`).
 */
export class FixedStepper {
  private accumulator = 0;
  private step: number;

  constructor(
    stepSeconds: number = DEFAULT_FIXED_STEP_SECONDS,
    private readonly maxFrameSeconds: number = MAX_FRAME_SECONDS,
  ) {
    this.step = checkStep(stepSeconds);
  }

  get stepSeconds(): number {
    return this.step;
  }

  /** 간격을 바꾼다. 쌓인 시간은 그대로 두고 다음 `advance`부터 새 간격으로 센다. */
  setStep(seconds: number): void {
    this.step = checkStep(seconds);
  }

  /** @returns 렌더링 보간에 쓸 0~1 비율 */
  advance(frameSeconds: number, step: (dt: number) => void): number {
    this.accumulator += Math.min(Math.max(frameSeconds, 0), this.maxFrameSeconds);
    while (this.accumulator >= this.step) {
      step(this.step);
      this.accumulator -= this.step;
    }
    return this.accumulator / this.step;
  }
}

function checkStep(seconds: number): number {
  if (!(seconds > 0) || !Number.isFinite(seconds)) throw new Error(`고정 간격은 0보다 큰 초여야 합니다: ${seconds}`);
  return seconds;
}
