import type { ContentInstance } from './content';
import { FixedStepper, MAX_FRAME_SECONDS } from './physics/fixedStepper';
import type { PlaySession } from './session';

/**
 * 한 프레임의 진행 (DOM·GPU 없음). 실행 틀(`app.ts`)이 rAF마다 흐른 시간을 넘긴다.
 * 플레이 중이면 `beforeStep` → 고정 간격 `fixedStep` 여러 번, 그다음 늘 `update`. 그리기는 실행 틀이 `render`로 한다.
 */
export class ContentLoop {
  content: ContentInstance | null = null;
  /** 지난 고정 걸음과 다음 걸음 사이의 보간 비율 (멈춘 동안은 마지막 값) */
  alpha = 1;

  constructor(
    private readonly session: PlaySession,
    readonly stepper: FixedStepper,
  ) {}

  /** `elapsedSeconds`(지난 프레임부터 흐른 초)만큼 진행한다. 0.1초를 넘으면 0.1초로 자른다. @returns 이번 프레임의 초 */
  advance(elapsedSeconds: number): number {
    const seconds = Math.min(elapsedSeconds, MAX_FRAME_SECONDS);
    const content = this.content;
    if (!content) return seconds;
    if (this.session.playing) {
      content.beforeStep?.(seconds);
      this.alpha = this.stepper.advance(seconds, (dt) => content.fixedStep?.(dt));
    }
    content.update(seconds, this.alpha);
    return seconds;
  }
}
