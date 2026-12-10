/**
 * 원시 입력: 키보드·포인터·터치의 상태를 모은다 (docs/analysis/input.md). 조작 방식은 모른다.
 * 누른 키는 여기서 바로 묻고(`isDown`), 포인터 이동과 터치는 조작 모듈(`controls/`)이 `listen`으로 받아 제 방식으로 읽는다.
 * `Input`은 DOM 없이 만들 수 있고(테스트), 브라우저 이벤트는 `bindDomInput`이 이어 준다.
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

/** 손가락 하나 (CSS px, 뷰포트 기준) */
export interface TouchPoint extends Point {
  /** `Touch.identifier` */
  id: number;
}

/** 입력을 받는 화면 (캔버스). 터치를 화면 기준으로 나눌 때 쓴다 */
export interface InputSurface {
  /** 뷰포트 기준 자리와 크기 (`getBoundingClientRect`) */
  rect(): { left: number; top: number; width: number; height: number };
  isPointerLocked(): boolean;
}

/** 조작 모듈이 받는 입력. 필요한 것만 둔다 */
export interface InputListener {
  pointerMove?(move: PointerMove): void;
  /** 손가락이 닿았다. 한 이벤트에 닿은 손가락은 차례로 온다 */
  touchStart?(touch: TouchPoint, surface: ReturnType<InputSurface['rect']>): void;
  touchMove?(touch: TouchPoint): void;
  touchEnd?(id: number): void;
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

  /** 포인터·터치·지우기를 받는다. 돌려준 함수로 끊는다 */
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

  touchStart(touches: readonly TouchPoint[]): void {
    const rect = this.surface.rect();
    for (const touch of touches) for (const listener of this.listeners) listener.touchStart?.(touch, rect);
  }

  touchMove(touches: readonly TouchPoint[]): void {
    for (const touch of touches) for (const listener of this.listeners) listener.touchMove?.(touch);
  }

  touchEnd(ids: readonly number[]): void {
    for (const id of ids) for (const listener of this.listeners) listener.touchEnd?.(id);
  }

  /** 키, 그리고 조작 모듈이 쌓은 시점·터치를 모두 지운다. 실행 틀이 시작·멈춤과 창 포커스를 잃을 때 부른다 */
  clear(): void {
    this.keys.clear();
    for (const listener of this.listeners) listener.clear?.();
  }
}

const touchPoints = (event: TouchEvent): TouchPoint[] =>
  Array.from(event.changedTouches, (touch) => ({ id: touch.identifier, x: touch.clientX, y: touch.clientY }));

/** 캔버스의 원시 입력을 만들고 브라우저 이벤트를 잇는다 */
export function createDomInput(canvas: HTMLCanvasElement): Input {
  const input = new Input({
    rect: () => canvas.getBoundingClientRect(),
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

  // 휴대폰 브라우저마다 Pointer Events의 캡처·잠금 동작이 달라 터치는 Touch Events로 받는다.
  // 터치 대상은 처음 누른 요소로 고정되므로 손가락이 캔버스 밖으로 나가도 계속 받는다.
  const touchOptions: AddEventListenerOptions = { passive: false };
  canvas.addEventListener(
    'touchstart',
    (event) => {
      // 스크롤, 확대, 호환용 마우스 이벤트를 막는다.
      event.preventDefault();
      input.touchStart(touchPoints(event));
    },
    touchOptions,
  );
  canvas.addEventListener(
    'touchmove',
    (event) => {
      event.preventDefault();
      input.touchMove(touchPoints(event));
    },
    touchOptions,
  );
  const end = (event: TouchEvent) => input.touchEnd(Array.from(event.changedTouches, (touch) => touch.identifier));
  canvas.addEventListener('touchend', end, touchOptions);
  canvas.addEventListener('touchcancel', end, touchOptions);
  return input;
}
