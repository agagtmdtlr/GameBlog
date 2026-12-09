/**
 * 미니 게임(`games/`)이 함께 쓰는 화면 뼈대: 프레임 고리, 크기 따라가기, 화면을 떠날 때 알림, 시작 실패 안내.
 * 엔진(`engine/`)은 걸어 다니는 3D 씬의 실행 틀이고, 미니 게임은 그 틀 대신 이 뼈대와 다른 `lib/`을 쓴다
 * (docs/analysis/architecture.md "미니 게임 계층"). three.js 렌더러 만들기는 `graphics/renderer.ts`에 있다.
 */

/** 한 프레임의 시간 상한(초). 탭을 오래 가렸다 돌아와도 게임이 한 번에 많이 나아가지 않는다. */
export const MAX_FRAME_SECONDS = 0.1;

/** WebGL2를 쓸 수 없는 브라우저에서 3D 게임을 시작하면 던진다. */
export class WebGLUnavailableError extends Error {
  constructor() {
    super('WebGL2를 사용할 수 없습니다');
    this.name = 'WebGLUnavailableError';
  }
}

/** 이 브라우저가 WebGL2를 쓸 수 있는지 */
export function webgl2Available(): boolean {
  try {
    return typeof WebGL2RenderingContext !== 'undefined' && document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

type Schedule = (callback: (now: number) => void) => number;

/**
 * 프레임마다 `frame(seconds, now)`를 부른다. `seconds`는 지난 프레임부터 흐른 시간(초)이고 `maxSeconds`를 넘지 않는다.
 * 돌려받은 함수를 부르면 멈춘다.
 */
export function runFrames(
  frame: (seconds: number, now: number) => void,
  { maxSeconds = MAX_FRAME_SECONDS, schedule = requestAnimationFrame as Schedule, start = performance.now() } = {},
): () => void {
  let last = start;
  let running = true;
  const tick = (now: number) => {
    if (!running) return;
    const seconds = Math.min(maxSeconds, Math.max(0, (now - last) / 1000));
    last = now;
    frame(seconds, now);
    schedule(tick);
  };
  schedule(tick);
  return () => {
    running = false;
  };
}

/** `element`의 크기를 바로 한 번, 그 뒤로는 바뀔 때마다 `onResize(width, height)`로 알린다. */
export function watchSize(element: HTMLElement, onResize: (width: number, height: number) => void): () => void {
  const notify = () => onResize(element.clientWidth, element.clientHeight);
  notify();
  const observer = new ResizeObserver(notify);
  observer.observe(element);
  return () => observer.disconnect();
}

/** 다른 탭이나 창으로 가면(탭 가림, 창 포커스 잃음) `onLeave`를 부른다. 놀던 판을 멈출 때 쓴다. */
export function whenLeaving(onLeave: () => void): () => void {
  const onVisibility = () => {
    if (document.hidden) onLeave();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onLeave);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', onLeave);
  };
}

/** 게임을 시작하지 못했을 때 `root`에 보이는 안내. 씬의 안내(`engine/ui/overlay.ts`)와 같은 말을 쓴다. */
export function showStartError(root: HTMLElement, error: unknown): void {
  console.error(error);
  root.textContent =
    error instanceof WebGLUnavailableError
      ? 'WebGL2를 사용할 수 없습니다. 최신 브라우저에서 하드웨어 가속을 켠 뒤 다시 접속해 주세요.'
      : '그래픽을 초기화하지 못했습니다. 브라우저를 새로 고쳐 주세요.';
}
