import { describe, expect, it } from 'vitest';
import { GpuTimer, type TimerQueryContext } from './gpuTimer';

const TIME_ELAPSED = 0x88bf;
const DISJOINT = 0x8fbb;
const RESULT = 0x8866;
const AVAILABLE = 0x8867;

/** 쿼리 결과를 손으로 내주는 가짜 WebGL2 */
function fakeGl(options: { supported?: boolean } = {}) {
  let nextId = 1;
  const results = new Map<number, number | undefined>();
  const state = { lost: false, disjoint: false, active: null as number | null, deleted: [] as number[], stale: new Set<number>() };
  const gl = {
    QUERY_RESULT: RESULT,
    QUERY_RESULT_AVAILABLE: AVAILABLE,
    getExtension: (name: string) =>
      options.supported === false || name !== 'EXT_disjoint_timer_query_webgl2' ? null : { TIME_ELAPSED_EXT: TIME_ELAPSED, GPU_DISJOINT_EXT: DISJOINT },
    isContextLost: () => state.lost,
    createQuery: () => {
      const id = nextId++;
      results.set(id, undefined);
      return id as unknown as WebGLQuery;
    },
    deleteQuery: (q: WebGLQuery | null) => {
      state.deleted.push(q as unknown as number);
    },
    beginQuery: (target: number, q: WebGLQuery) => {
      expect(target).toBe(TIME_ELAPSED);
      expect(state.active).toBeNull();
      state.active = q as unknown as number;
    },
    endQuery: (target: number) => {
      expect(target).toBe(TIME_ELAPSED);
      state.active = null;
    },
    getParameter: (name: number) => {
      expect(name).toBe(DISJOINT);
      const value = state.disjoint;
      state.disjoint = false;
      return value;
    },
    getQueryParameter: (q: WebGLQuery, name: number) => {
      const id = q as unknown as number;
      if (state.stale.has(id)) return null;
      const value = results.get(id);
      if (name === AVAILABLE) return value !== undefined;
      return value;
    },
  } as unknown as TimerQueryContext;
  return { gl, state, finish: (id: number, ns: number) => results.set(id, ns) };
}

describe('GpuTimer', () => {
  it('결과가 나오면 다음 프레임에 ms로 넘긴다', () => {
    const { gl, finish } = fakeGl();
    const out: number[] = [];
    const timer = new GpuTimer(gl, (ms) => out.push(ms));
    timer.begin();
    timer.end();
    expect(out).toEqual([]);
    finish(1, 2_500_000);
    timer.begin();
    timer.end();
    expect(out).toEqual([2.5]);
    expect(timer.state).toBe('measuring');
  });

  it('끊김(disjoint)이 오면 기다리던 결과를 버린다', () => {
    const { gl, state, finish } = fakeGl();
    const out: number[] = [];
    const timer = new GpuTimer(gl, (ms) => out.push(ms));
    timer.begin();
    timer.end();
    finish(1, 1_000_000);
    state.disjoint = true;
    timer.begin();
    timer.end();
    expect(out).toEqual([]);
    expect(state.deleted).toContain(1);
  });

  it('결과가 늦으면 쿼리를 쌓지 않고 그 프레임은 건너뛴다', () => {
    const { gl } = fakeGl();
    const timer = new GpuTimer(gl, () => {});
    let created = 0;
    const create = gl.createQuery.bind(gl);
    (gl as { createQuery: () => WebGLQuery | null }).createQuery = () => {
      created++;
      return create();
    };
    for (let i = 0; i < 10; i++) {
      timer.begin();
      timer.end();
    }
    expect(created).toBe(4);
  });

  it('확장이 없으면 재지 않고 상태를 알린다', () => {
    const { gl, state } = fakeGl({ supported: false });
    const timer = new GpuTimer(gl, () => {});
    timer.begin();
    expect(state.active).toBeNull();
    timer.end();
    expect(timer.state).toBe('unsupported');
  });

  it('컨텍스트를 잃었다 되찾으면 옛 쿼리를 버리고 다시 잰다', () => {
    const { gl, state, finish } = fakeGl();
    const out: number[] = [];
    const timer = new GpuTimer(gl, (ms) => out.push(ms));
    timer.begin();
    timer.end();
    state.lost = true;
    timer.begin();
    expect(timer.state).toBe('lost');
    timer.end();
    state.lost = false;
    state.stale.add(1);
    timer.begin();
    timer.end();
    expect(timer.state).toBe('measuring');
    finish(2, 3_000_000);
    timer.begin();
    timer.end();
    expect(out).toEqual([3]);
  });
});
