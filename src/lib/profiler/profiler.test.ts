import { describe, expect, it } from 'vitest';
import { detailFlag } from './frameCounter';
import { readJsHeap } from './memory';
import { watchCpuPressure, type CpuPressure } from './pressure';
import { Profiler, formatProfileLines, type ProfiledRenderer, type ProfileStats } from './profiler';
import { WorkWindow } from './workWindow';

const FRAME = { fps: 60, averageMs: 16.7, worstMs: 18 };

/** three.js `WebGLRenderer`의 세기(`info`)만 흉내 낸다. GPU 측정 확장은 없다. */
function fakeRenderer(): ProfiledRenderer & { draw(calls: number, triangles: number): void } {
  const render = { calls: 0, triangles: 0 };
  const info = {
    autoReset: true,
    memory: { geometries: 12, textures: 3 },
    render,
    reset: () => {
      render.calls = 0;
      render.triangles = 0;
    },
  };
  return {
    info,
    getContext: () => ({ getExtension: () => null, isContextLost: () => false, createQuery: () => null }) as unknown as WebGL2RenderingContext,
    draw(calls, triangles) {
      render.calls += calls;
      render.triangles += triangles;
    },
  };
}

describe('WorkWindow', () => {
  it('평균·최대·합을 내고 비운다', () => {
    const w = new WorkWindow();
    w.add(2);
    w.add(6);
    w.add(Number.NaN);
    expect(w.take()).toEqual({ averageMs: 4, worstMs: 6, totalMs: 8, samples: 2 });
    expect(w.take()).toBeNull();
  });
});

describe('Profiler', () => {
  it('CPU 시간은 늘 재고, 차지한 몫을 낸다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => null, () => null);
    for (let i = 0; i < 4; i++) {
      profiler.beginFrame();
      now += 4;
      profiler.endFrame();
      now += 12;
    }
    const stats = profiler.collect(FRAME);
    expect(stats.cpu).toEqual({ averageMs: 4, worstMs: 4, totalMs: 16, samples: 4 });
    expect(stats.cpuBusy).toBeCloseTo(16 / 64, 5);
    expect(stats.gpuState).toBe('off');
    expect(stats.renderer).toBeNull();
    expect(stats.jsHeap).toBeNull();
  });

  it('켜면 그리기 호출을 프레임 단위로 세고, 측정 확장이 없으면 GPU를 n/a로 둔다', () => {
    let now = 0;
    let pressure: ((s: CpuPressure) => void) | null = null;
    const profiler = new Profiler(
      () => now,
      (on) => {
        pressure = on;
        return () => {};
      },
      () => ({ usedMB: 40, limitMB: 4096 }),
    );
    const renderer = fakeRenderer();
    profiler.attach(renderer);
    profiler.enable();
    expect(renderer.info.autoReset).toBe(false);
    for (const calls of [10, 30]) {
      profiler.beginFrame();
      profiler.beginGpu();
      renderer.draw(calls / 2, 1000);
      renderer.draw(calls / 2, 1000);
      profiler.endGpu();
      now += 5;
      profiler.endFrame();
    }
    pressure!('fair');
    const stats = profiler.collect(FRAME);
    expect(stats.renderer).toEqual({ drawCalls: 20, triangles: 2000, geometries: 12, textures: 3 });
    expect(stats.gpuState).toBe('unsupported');
    expect(stats.cpuPressure).toBe('fair');
    expect(stats.jsHeap).toEqual({ usedMB: 40, limitMB: 4096 });
  });

  it('렌더러 없이 연 콘텐츠는 GPU를 none으로 둔다', () => {
    const profiler = new Profiler(() => 0, () => null, () => null);
    profiler.attach(null);
    profiler.enable();
    expect(profiler.collect(FRAME).gpuState).toBe('none');
  });
});

describe('formatProfileLines', () => {
  const base: ProfileStats = {
    frame: FRAME,
    cpu: { averageMs: 3.24, worstMs: 6.1, totalMs: 48, samples: 15 },
    cpuBusy: 0.19,
    cpuPressure: 'fair',
    gpu: { averageMs: 5.06, worstMs: 7, totalMs: 75, samples: 15 },
    gpuState: 'measuring',
    jsHeap: { usedMB: 48.4, limitMB: 4096 },
    renderer: { drawCalls: 85, triangles: 1_234_567, geometries: 120, textures: 34 },
  };

  it('줄 넷으로 적는다', () => {
    expect(formatProfileLines(base)).toEqual([
      'CPU  3.2 ms (max 6.1)  19%  fair',
      'GPU  5.1 ms (max 7.0)',
      'MEM  JS 48 / 4096 MB',
      'GL   draw 85  tri 1.2M  geo 120  tex 34',
    ]);
  });

  it('잴 수 없는 값은 n/a, 아직 없는 값은 --', () => {
    const lines = formatProfileLines({ ...base, cpu: null, cpuBusy: null, cpuPressure: null, gpu: null, gpuState: 'unsupported', jsHeap: null, renderer: null });
    expect(lines).toEqual(['CPU  --', 'GPU  n/a', 'MEM  JS n/a', 'GL   --']);
    expect(formatProfileLines({ ...base, gpu: null })[1]).toBe('GPU  --');
  });
});

describe('detailFlag', () => {
  it('?profile로 켜고 기억하고, ?profile=0으로 끄고 지운다', () => {
    expect(detailFlag('?content=meadow&profile', null)).toEqual({ show: true, store: '1' });
    expect(detailFlag('?profile=0', '1')).toEqual({ show: false, store: null });
    expect(detailFlag('?content=meadow', '1')).toEqual({ show: true, store: undefined });
    expect(detailFlag('', null)).toEqual({ show: false, store: undefined });
  });
});

describe('브라우저가 주는 값', () => {
  it('performance.memory가 없으면 null', () => {
    expect(readJsHeap({})).toBeNull();
    expect(readJsHeap({ memory: { usedJSHeapSize: 2 * 1024 * 1024, jsHeapSizeLimit: 8 * 1024 * 1024 } })).toEqual({ usedMB: 2, limitMB: 8 });
  });

  it('PressureObserver가 없으면 null, 있으면 마지막 단계를 넘긴다', () => {
    expect(watchCpuPressure(() => {}, {})).toBeNull();
    let callback: ((records: { state: string }[]) => void) | null = null;
    let disconnected = false;
    class FakeObserver {
      constructor(cb: (records: { state: string }[]) => void) {
        callback = cb;
      }
      observe() {
        return Promise.resolve();
      }
      disconnect() {
        disconnected = true;
      }
    }
    const seen: string[] = [];
    const stop = watchCpuPressure((s) => seen.push(s), { PressureObserver: FakeObserver });
    callback!([{ state: 'nominal' }, { state: 'serious' }]);
    callback!([{ state: 'bogus' }]);
    expect(seen).toEqual(['serious']);
    stop!();
    expect(disconnected).toBe(true);
  });
});
