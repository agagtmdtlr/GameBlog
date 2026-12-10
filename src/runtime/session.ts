/**
 * 놀이 상태 기계 (docs/analysis/architecture.md "놀이 상태"). 실행 틀이 콘텐츠마다 하나 두고, 콘텐츠와 모듈이 같이 본다.
 *
 * ```
 * ready ──start──▶ playing ──finish──▶ over ──reset──▶ ready
 *                   │   ▲
 *              pause│   │resume
 *                   ▼   │
 *                  paused
 * ```
 *
 * 화면(시작·멈춤 안내)은 모른다. 화면은 콘텐츠가 고르는 모듈이 상태 바뀜을 받아 그린다 (결정 R4).
 * DOM·시계에 기대지 않아 테스트에서 그대로 쓴다.
 */
export type PlayPhase = 'ready' | 'playing' | 'paused' | 'over';

export type PhaseListener = (phase: PlayPhase, previous: PlayPhase) => void;

const TRANSITIONS: Readonly<Record<'start' | 'pause' | 'resume' | 'finish' | 'reset', readonly [PlayPhase, PlayPhase]>> = {
  start: ['ready', 'playing'],
  pause: ['playing', 'paused'],
  resume: ['paused', 'playing'],
  finish: ['playing', 'over'],
  reset: ['over', 'ready'],
};

export class PlaySession {
  private current: PlayPhase = 'ready';
  private readonly listeners = new Set<PhaseListener>();

  get phase(): PlayPhase {
    return this.current;
  }

  get playing(): boolean {
    return this.current === 'playing';
  }

  /** 처음 시작한다 (`ready` → `playing`). 바뀌었으면 `true` */
  start(): boolean {
    return this.go('start');
  }

  /** 멈춘다 (`playing` → `paused`). 탭 가림·Esc·포인터 잠금 풀림이 부른다. 플레이 중이 아니면 그대로 */
  pause(): boolean {
    return this.go('pause');
  }

  /** 이어서 한다 (`paused` → `playing`) */
  resume(): boolean {
    return this.go('resume');
  }

  /** 판이 끝났다 (`playing` → `over`). 콘텐츠가 부른다 */
  finish(): boolean {
    return this.go('finish');
  }

  /** 새 판을 준비한다 (`over` → `ready`) */
  reset(): boolean {
    return this.go('reset');
  }

  /** 지금 상태에서 플레이로 간다: `ready`면 시작, `paused`면 이어 하기, `over`면 새 판을 준비해 시작. 시작 화면 단추가 쓴다 */
  play(): boolean {
    if (this.current === 'over') this.reset();
    return this.start() || this.resume();
  }

  /** 상태가 바뀔 때마다 부른다. 등록한 순서대로 부른다. 돌려준 함수로 끊는다 */
  subscribe(listener: PhaseListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private go(transition: keyof typeof TRANSITIONS): boolean {
    const [from, to] = TRANSITIONS[transition];
    if (this.current !== from) return false;
    this.current = to;
    for (const listener of [...this.listeners]) listener(to, from);
    return true;
  }
}
