/**
 * WebGL 함수 하나가 이만큼(ms) 넘게 걸리면 메인 스레드가 GPU(브라우저의 GPU 프로세스)를 기다린 것으로 본다.
 * 보통 WebGL 호출은 명령을 버퍼에 넣기만 해서 몇 마이크로초다. 명령 버퍼가 차거나 결과를 받아야 하는 호출(읽기·상태 묻기)이면
 * GPU가 앞선 일을 처리할 때까지 멈춘다. 브라우저 시계가 0.1 ms 안팎으로 거칠어 그보다 작은 대기는 가려낼 수 없다.
 */
export const WAIT_THRESHOLD_MS = 0.5;

type Fn = (...args: unknown[]) => unknown;
type Patchable = Record<string, unknown>;

/**
 * 컨텍스트의 모든 WebGL 함수를 감싸, 문턱(`WAIT_THRESHOLD_MS`)을 넘은 호출의 시간을 GPU 대기로 더한다
 * (docs/lib/profiler.md "CPU 나누기"). 대기는 `reset()`부터 더한 값이 `waitMs`에 있다.
 * GPU 어림 표본처럼 일부러 기다리는 동안은 `suspend()`로 세지 않는다.
 */
export class GlWaitMeter {
  /** `reset()` 뒤로 더한 대기 (ms) */
  waitMs = 0;
  /** `reset()` 뒤로 WebGL 호출 안에서 보낸 시간 모두 (짧은 호출 포함, ms). 시계가 거칠어 짧은 호출은 0이나 한 눈금으로 잡히지만 많이 모이면 평균은 맞는다 */
  glMs = 0;
  private suspended = 0;
  private readonly patched = new WeakSet<object>();

  constructor(
    private readonly clock: () => number,
    private readonly thresholdMs = WAIT_THRESHOLD_MS,
  ) {}

  reset(): void {
    this.waitMs = 0;
    this.glMs = 0;
  }

  /** `run` 동안 대기를 세지 않는다 (일부러 GPU를 기다리는 측정). */
  suspend<T>(run: () => T): T {
    this.suspended++;
    try {
      return run();
    } finally {
      this.suspended--;
    }
  }

  /**
   * 컨텍스트 객체와 그 프로토타입들에 있는 함수를 모두 컨텍스트 자신의 속성으로 감싼다 (이미 감싼 것 위에 겹쳐도 된다).
   * 값이 아닌 접근자(`canvas`, `drawingBufferWidth`)는 건드리지 않는다. 돌려준 함수를 부르면 원래대로 돌린다.
   */
  install(gl: object): () => void {
    if (this.patched.has(gl)) return () => {};
    this.patched.add(gl);
    const target = gl as Patchable;
    const names = new Set<string>();
    for (let o: object | null = gl; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
      for (const name of Object.getOwnPropertyNames(o)) {
        if (name === 'constructor') continue;
        const desc = Object.getOwnPropertyDescriptor(o, name);
        if (desc && 'value' in desc && typeof desc.value === 'function') names.add(name);
      }
    }
    const restores: (() => void)[] = [];
    const clock = this.clock;
    const threshold = this.thresholdMs;
    for (const name of names) {
      const original = target[name] as Fn;
      const had = Object.prototype.hasOwnProperty.call(target, name);
      target[name] = (...args: unknown[]) => {
        const start = clock();
        try {
          return original.apply(target, args);
        } finally {
          const ms = clock() - start;
          if (this.suspended === 0) {
            this.glMs += ms;
            if (ms >= threshold) this.waitMs += ms;
          }
        }
      };
      restores.push(() => {
        if (had) target[name] = original;
        else delete target[name];
      });
    }
    return () => {
      for (const restore of restores.reverse()) restore();
      this.patched.delete(gl);
    };
  }
}
