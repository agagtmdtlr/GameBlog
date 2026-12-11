/**
 * WebGL2 GPU 시간 측정 확장(`EXT_disjoint_timer_query_webgl2`)에서 쓰는 상수.
 * Chromium 데스크톱은 대개 내주고, Firefox(웹 페이지에는 막힘)·Safari·많은 모바일 브라우저는 내주지 않는다.
 */
interface TimerQueryExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

const EXTENSION = 'EXT_disjoint_timer_query_webgl2';

/**
 * 결과를 기다리는 쿼리의 최대 수. GPU 결과는 몇 프레임 늦게 나오므로 몇 개를 겹쳐 둔다.
 * 다 차면(결과가 너무 늦으면) 그 프레임은 재지 않는다 (쿼리가 끝없이 쌓이지 않게).
 */
const MAX_PENDING = 4;

/** GPU 측정 상태: 재는 중, 브라우저가 확장을 주지 않음, 컨텍스트를 잃음 */
export type GpuTimerState = 'measuring' | 'unsupported' | 'lost';

/** 이 측정기가 쓰는 WebGL2 함수만 (테스트가 가짜를 넣는다) */
export type TimerQueryContext = Pick<
  WebGL2RenderingContext,
  | 'getExtension'
  | 'isContextLost'
  | 'createQuery'
  | 'deleteQuery'
  | 'beginQuery'
  | 'endQuery'
  | 'getQueryParameter'
  | 'getParameter'
  | 'QUERY_RESULT'
  | 'QUERY_RESULT_AVAILABLE'
>;

/**
 * 한 프레임의 그리기 명령이 GPU에서 걸린 시간을 잰다 (docs/analysis/profiler.md "무엇을 재나, 얼마나 믿을 수 있나").
 * `begin()`·`end()` 사이에 보낸 명령을 GPU가 처리한 시간을 쿼리로 받아, 몇 프레임 뒤 결과가 나오면 `onResult(ms)`로 넘긴다.
 * 그 사이 GPU가 다른 일로 끊겼다고(disjoint) 알리면 그 결과는 버린다. 다른 곳이 같은 쿼리(TIME_ELAPSED)를 동시에 쓰면 안 된다.
 */
export class GpuTimer {
  private extension: TimerQueryExtension | null = null;
  /** 확장을 물어본 결과. `undefined`면 아직 묻지 않았다 */
  private supported: boolean | undefined;
  private lost = false;
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  constructor(
    private readonly gl: TimerQueryContext,
    private readonly onResult: (ms: number) => void,
  ) {}

  get state(): GpuTimerState {
    if (this.lost) return 'lost';
    return this.supported === false ? 'unsupported' : 'measuring';
  }

  /** 그리기 직전에 부른다. 측정할 수 없으면 아무 일도 하지 않는다. */
  begin(): void {
    if (this.active) return;
    const gl = this.gl;
    if (gl.isContextLost()) {
      // 잃은 컨텍스트의 쿼리는 쓸 수 없다. 복구되면 확장을 다시 켜야 한다.
      this.pending.length = 0;
      this.extension = null;
      this.lost = true;
      return;
    }
    if (this.lost) {
      this.lost = false;
      this.supported = undefined;
    }
    if (!this.extension) {
      if (this.supported === false) return;
      this.extension = gl.getExtension(EXTENSION) as TimerQueryExtension | null;
      this.supported = this.extension !== null;
      if (!this.extension) return;
    }
    this.poll();
    if (this.pending.length >= MAX_PENDING) return;
    const query = gl.createQuery();
    if (!query) return;
    gl.beginQuery(this.extension.TIME_ELAPSED_EXT, query);
    this.active = query;
  }

  /** 그리기를 마친 뒤 부른다. */
  end(): void {
    const query = this.active;
    this.active = null;
    if (!query || !this.extension) return;
    this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    this.pending.push(query);
  }

  /** 결과가 나온 쿼리를 앞에서부터 꺼낸다. 결과는 빨라도 다음 프레임에 나온다. */
  private poll(): void {
    const gl = this.gl;
    const extension = this.extension;
    if (!extension || this.pending.length === 0) return;
    // 끊김 표시는 읽으면 지워진다. 끊겼으면 지금 기다리는 결과 모두를 믿을 수 없다.
    const disjoint = Boolean(gl.getParameter(extension.GPU_DISJOINT_EXT));
    while (this.pending.length > 0) {
      const query = this.pending[0];
      const available = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
      if (available === null) {
        // 잃었다 되살아난 컨텍스트 앞의 쿼리: 결과가 오지 않는다.
        this.pending.shift();
        continue;
      }
      if (!available) break;
      this.pending.shift();
      const nanoseconds = Number(gl.getQueryParameter(query, gl.QUERY_RESULT));
      gl.deleteQuery(query);
      if (!disjoint && Number.isFinite(nanoseconds)) this.onResult(nanoseconds / 1e6);
    }
  }

  dispose(): void {
    if (this.active && this.extension) this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    if (this.active) this.pending.push(this.active);
    this.active = null;
    for (const query of this.pending) this.gl.deleteQuery(query);
    this.pending.length = 0;
  }
}
