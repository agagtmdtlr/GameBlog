/**
 * 원시 입력: 키보드·마우스의 상태를 모은다 (docs/engine/input.md). 조작 방식은 모른다. PC 전용이라 터치는 받지 않는다 (2026-12-12).
 * 누른 키는 여기서 바로 묻고(`isDown`), 포인터 이동은 조작 모듈(`controls/`)이 `listen`으로 받아 제 방식으로 읽는다.
 * `Input`은 DOM 없이 만들 수 있고(테스트), 브라우저 이벤트는 `createDomInput`이 이어 준다.
 */

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export interface Point {
  x: number;
  y: number;
}

/** 포인터 이동 한 번 (`mousemove`의 이동량과 눌린 단추) */
export interface PointerMove {
  dx: number;
  dy: number;
  /** `MouseEvent.buttons` (1: 왼쪽) */
  buttons: number;
}

/** 입력을 받는 화면 (캔버스) */
export interface InputSurface {
  isPointerLocked(): boolean;
}

/** 조작 모듈이 받는 입력. 필요한 것만 둔다 */
export interface InputListener {
  pointerMove?(move: PointerMove): void;
  /** 입력을 모두 잊는다 (멈춤, 창 포커스 잃음) */
  clear?(): void;
}

export class Input {
  private readonly keys = new Set<string>();
  private readonly listeners = new Set<InputListener>();

  constructor(private readonly surface: InputSurface) {}

  get isPointerLocked(): boolean {
    return this.surface.isPointerLocked();
  }

  isDown(...codes: string[]): boolean {
    return codes.some((code) => this.keys.has(code));
  }

  /** 포인터·지우기를 받는다. 돌려준 함수로 끊는다 */
  listen(listener: InputListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  keyDown(code: string): void {
    this.keys.add(code);
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  pointerMove(move: PointerMove): void {
    for (const listener of this.listeners) listener.pointerMove?.(move);
  }

  /** 키, 그리고 조작 모듈이 쌓은 시점을 모두 지운다. 실행 틀이 시작·멈춤과 창 포커스를 잃을 때 부른다 */
  clear(): void {
    this.keys.clear();
    for (const listener of this.listeners) listener.clear?.();
  }
}

/** 캔버스의 원시 입력을 만들고 브라우저 이벤트를 잇는다 */
export function createDomInput(canvas: HTMLCanvasElement): Input {
  const input = new Input({
    isPointerLocked: () => document.pointerLockElement === canvas,
  });
  window.addEventListener('keydown', (event) => {
    // 방향키로 페이지가 스크롤되지 않게 한다.
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
    input.keyDown(event.code);
  });
  window.addEventListener('keyup', (event) => input.keyUp(event.code));
  window.addEventListener('blur', () => input.clear());
  document.addEventListener('mousemove', (event) => input.pointerMove({ dx: event.movementX, dy: event.movementY, buttons: event.buttons }));
  return input;
}
