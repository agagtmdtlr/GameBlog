import type { PlayPhase, PlaySession } from '../session';
import { ScreenCard, type ControlHint } from './screenCard';

/** 놀이 상태마다 카드에 띄울 제목·안내·단추 글 */
export type PlayScreenText = Readonly<Record<Exclude<PlayPhase, 'playing'>, readonly [title: string, message: string, action: string]>>;

/** 씬 넷이 쓰는 글 (`ready`·`paused`는 2026-12-10 전과 같다. 씬은 `over`로 가지 않는다) */
export const WALK_SCREEN_TEXT: PlayScreenText = {
  ready: ['걸어 보세요', '자유롭게 둘러보세요.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 플레이합니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};

/**
 * 시작·멈춤 화면 모듈 (결정 R4: 실행 틀은 상태만 갖고 화면은 콘텐츠가 고른다).
 * 놀이 상태를 받아 가운데 카드(`#screen`: 안내, 조작 안내, 단추, "메인으로")를 바꾼다.
 * 카드 단추는 지금 상태에서 플레이로 가고(`session.play()`), Esc는 멈춘다.
 * 포인터 잠금 중의 Esc는 브라우저가 잠금을 풀며 처리하고, 조작 모듈이 잠금 풀림으로 멈춘다.
 */
export class PlayScreen {
  private readonly card = new ScreenCard();
  private readonly stops: (() => void)[] = [];

  constructor(
    session: PlaySession,
    private readonly text: PlayScreenText = WALK_SCREEN_TEXT,
    /** 걷기가 아닌 조작의 안내. 없으면 index.html의 걷기 안내를 그대로 쓴다 */
    controls?: readonly ControlHint[],
  ) {
    if (controls) this.card.setControls(controls);
    const onAction = () => session.play();
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Escape') session.pause();
    };
    this.card.action.addEventListener('click', onAction);
    window.addEventListener('keydown', onKey);
    this.stops.push(
      () => this.card.action.removeEventListener('click', onAction),
      () => window.removeEventListener('keydown', onKey),
      session.subscribe((phase) => this.show(phase)),
    );
    this.show(session.phase);
  }

  dispose(): void {
    for (const stop of this.stops.splice(0)) stop();
  }

  private show(phase: PlayPhase): void {
    const playing = phase === 'playing';
    if (playing) {
      this.card.hide();
      return;
    }
    const [title, message, action] = this.text[phase];
    this.card.show(title, message, action);
  }
}
