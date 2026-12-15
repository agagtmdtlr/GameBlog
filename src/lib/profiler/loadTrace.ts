import { readJsHeap, type JsHeapStats } from './memory';

/** 로딩·초기화 한 단계 (`LoadTrace.begin`·`time`) */
export interface LoadStage {
  readonly name: string;
  /** 시작·끝 시각 (ms, `performance.now()` 기준. 프레임 트레이스와 같은 시계) */
  readonly start: number;
  readonly end: number;
  /** 시작·끝의 자바스크립트 힙 (MB). Chromium 밖에서는 `null` */
  readonly heapStartMB: number | null;
  readonly heapEndMB: number | null;
  /** 끝날 때 읽은 자원 수 (`setProbe`로 정한 것: 지오메트리·텍스처 수 등) */
  readonly counters: Readonly<Record<string, number>>;
}

/** 시각 하나에 찍은 표시 (`mark`) */
export interface LoadMark {
  readonly name: string;
  readonly at: number;
  readonly heapMB: number | null;
  readonly counters: Readonly<Record<string, number>>;
}

/** 이름별 합계 (`tally`): 짧은 일이 수백 번 일어나는 것을 단계 하나씩 적지 않고 횟수와 합으로 */
export interface LoadTally {
  readonly name: string;
  readonly count: number;
  readonly ms: number;
}

/** 힙 표본 (`sampleEveryMs`마다) */
export interface HeapSample {
  readonly at: number;
  readonly heapMB: number;
}

/** 내려받은 자원 하나 (`PerformanceResourceTiming`에서 필요한 것만) */
export interface ResourceRecord {
  readonly name: string;
  readonly startTime: number;
  readonly duration: number;
  readonly transferSize: number;
}

export interface LoadTraceOptions {
  now?: () => number;
  heap?: () => JsHeapStats | null;
  resources?: () => readonly ResourceRecord[];
  /** 힙 표본 간격 (ms). 0이면 표본을 따로 뜨지 않는다 */
  sampleEveryMs?: number;
}

/** 표시 이름이 이 값이면 로딩이 끝난 것으로 보고 힙 표본을 멈춘다 */
export const READY_MARK = 'ready';
/** 힙 표본을 뜨는 가장 긴 시간 (ms). `ready`가 안 와도 여기서 멈춘다 */
export const MAX_SAMPLE_MS = 90_000;
const MAX_STAGES = 200;
const MAX_SAMPLES = 400;
const MAX_SLICES = 800;

const defaultResources = (): ResourceRecord[] => {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return [];
  return (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((entry) => ({
    name: entry.name,
    startTime: entry.startTime,
    duration: entry.duration,
    transferSize: entry.transferSize,
  }));
};

/**
 * 로딩·초기화를 단계별로 재는 기록기 (docs/lib/loadTrace.md). 단계마다 걸린 시간과 자바스크립트 힙(MB)의 바뀜을 적고,
 * 단계가 끝날 때 `setProbe`로 정한 값(렌더러의 지오메트리·텍스처 수)도 함께 읽는다. 로딩 동안 힙을 일정 간격으로 떠 곡선도 남긴다.
 * 결과는 `?profile`의 LOAD 줄과 `save trace` 파일(크롬 트레이스)에 들어간다. 시계는 프레임 트레이스와 같아 한 화면에서 겹쳐 본다.
 * 아무도 읽지 않아도 비용은 단계마다 `performance.now()`와 힙 읽기 두 번이라 늘 켜 둔다.
 */
export class LoadTrace {
  readonly stages: LoadStage[] = [];
  readonly marks: LoadMark[] = [];
  readonly samples: HeapSample[] = [];
  private readonly tallies = new Map<string, { count: number; ms: number }>();
  private readonly slices: { track: string; name: string; start: number; end: number }[] = [];
  /** 트레이스 파일 머리에 적을 값 (예: 렌더러 백엔드) */
  readonly info: Record<string, string> = {};
  private readonly now: () => number;
  private readonly heap: () => JsHeapStats | null;
  private readonly resources: () => readonly ResourceRecord[];
  private readonly sampleEveryMs: number;
  private probe: (() => Record<string, number>) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAt = Number.NaN;

  constructor(options: LoadTraceOptions = {}) {
    this.now = options.now ?? (() => performance.now());
    this.heap = options.heap ?? (() => readJsHeap());
    this.resources = options.resources ?? defaultResources;
    this.sampleEveryMs = options.sampleEveryMs ?? 500;
  }

  /** 트레이스 파일 머리(`metadata`)에 적을 값을 정한다 (WebGPU인지 WebGL2 대체인지 같은 것) */
  setInfo(key: string, value: string): void {
    this.info[key] = value;
  }

  /** 단계가 끝날 때 읽을 값 (예: `() => ({ geometries, textures })`). 다시 부르면 바꾼다 */
  setProbe(probe: (() => Record<string, number>) | null): void {
    this.probe = probe;
  }

  /** 단계 하나를 시작한다. 돌려준 함수를 부르면 끝으로 적는다 (두 번 불러도 한 번만 적는다) */
  begin(name: string): () => void {
    this.startSampling();
    const start = this.now();
    const heapStart = this.heap()?.usedMB ?? null;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (this.stages.length >= MAX_STAGES) return;
      this.stages.push({
        name,
        start,
        end: this.now(),
        heapStartMB: heapStart,
        heapEndMB: this.heap()?.usedMB ?? null,
        counters: this.readProbe(),
      });
    };
  }

  /** 동기·비동기 일 하나를 한 단계로 잰다. 던져도 단계는 적고 그대로 던진다 */
  time<T>(name: string, task: () => T): T {
    const end = this.begin(name);
    let result: T;
    try {
      result = task();
    } catch (error) {
      end();
      throw error;
    }
    if (result && typeof (result as { then?: unknown }).then === 'function') {
      return (result as unknown as Promise<unknown>).then(
        (value) => {
          end();
          return value;
        },
        (error: unknown) => {
          end();
          throw error;
        },
      ) as T;
    }
    end();
    return result;
  }

  /**
   * 짧은 일의 시간을 이름별로 더한다 (노드 빌드처럼 수백 번 도는 것). `count`가 `false`면 횟수는 올리지 않고 시간만 더한다 (같은 일을 쪼갠 몫).
   * 합계는 `?profile`의 LOAD 줄 아래와 트레이스 머리·`tally` 표시에 나온다.
   */
  tally(name: string, ms: number, count = true): void {
    const entry = this.tallies.get(name) ?? { count: 0, ms: 0 };
    if (count) entry.count += 1;
    entry.ms += ms;
    this.tallies.set(name, entry);
  }

  /**
   * 짧은 구간 하나를 `track` 줄에 점으로 적는다 (트레이스 파일에서 단계 줄과 겹쳐 본다: 노드 빌드 사이의 빈틈이 GPU 컴파일 대기다).
   * 최대 `MAX_SLICES`개까지 적고 넘치면 버린다.
   */
  slice(track: string, name: string, start: number, end: number): void {
    if (this.slices.length < MAX_SLICES) this.slices.push({ track, name, start, end });
  }

  /** 합계를 이름 순으로 */
  tallyList(): LoadTally[] {
    return [...this.tallies].map(([name, { count, ms }]) => ({ name, count, ms })).sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  /** 지금 시각에 표시를 찍는다. `ready`면 로딩이 끝난 것으로 보고 힙 표본을 멈춘다 */
  mark(name: string): void {
    const at = this.now();
    this.marks.push({ name, at, heapMB: this.heap()?.usedMB ?? null, counters: this.readProbe() });
    if (name === READY_MARK) this.stopSampling();
  }

  /** 첫 표시 시각(ms). 아직 없으면 NaN */
  get firstMarkAt(): number {
    return this.marks.length > 0 ? this.marks[0].at : Number.NaN;
  }

  /** `ready` 표시 시각(ms). 아직 없으면 NaN */
  get readyAt(): number {
    return this.marks.find((m) => m.name === READY_MARK)?.at ?? Number.NaN;
  }

  private readProbe(): Record<string, number> {
    try {
      return this.probe?.() ?? {};
    } catch {
      return {};
    }
  }

  private startSampling(): void {
    if (this.timer !== null || this.sampleEveryMs <= 0 || !Number.isNaN(this.readyAt)) return;
    this.startedAt = this.now();
    const sample = () => {
      const heap = this.heap();
      if (heap && this.samples.length < MAX_SAMPLES) this.samples.push({ at: this.now(), heapMB: heap.usedMB });
      if (this.now() - this.startedAt > MAX_SAMPLE_MS) this.stopSampling();
    };
    sample();
    this.timer = setInterval(sample, this.sampleEveryMs);
  }

  private stopSampling(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** 겹치는 단계가 한 줄에 겹쳐 보이지 않게 단계마다 줄 번호를 준다 (시작 순서, 안 겹치는 첫 줄) */
  lanes(): number[] {
    const order = this.stages.map((_, i) => i).sort((a, b) => this.stages[a].start - this.stages[b].start);
    const ends: number[] = [];
    const lane = new Array<number>(this.stages.length).fill(0);
    for (const i of order) {
      const s = this.stages[i];
      let l = ends.findIndex((end) => end <= s.start);
      if (l < 0) {
        l = ends.length;
        ends.push(0);
      }
      ends[l] = s.end;
      lane[i] = l;
    }
    return lane;
  }

  /**
   * 크롬 트레이스 이벤트: 단계는 `load N` 줄(겹치면 다른 줄), 표시는 `ready` 같은 점, 힙은 `jsHeapMB` 값 선, 자원은 `network` 줄.
   * 프레임 트레이스(`tid` 1)와 한 파일에 합쳐 Perfetto에서 본다. 시각은 마이크로초.
   */
  toTraceEvents(): object[] {
    const us = (ms: number) => Math.round(ms * 1000);
    const lane = this.lanes();
    const events: object[] = [];
    const lanes = new Set<number>();
    this.stages.forEach((s, i) => {
      const tid = 10 + lane[i];
      lanes.add(tid);
      events.push({
        ph: 'X', pid: 1, tid, name: s.name, ts: us(s.start), dur: us(s.end - s.start),
        args: { ms: round(s.end - s.start), heapStartMB: round(s.heapStartMB), heapEndMB: round(s.heapEndMB), ...s.counters },
      });
    });
    for (const tid of [...lanes].sort((a, b) => a - b)) {
      events.unshift({ ph: 'M', pid: 1, tid, name: 'thread_name', args: { name: `load ${tid - 9}` } });
    }
    for (const m of this.marks) {
      events.push({ ph: 'i', s: 'g', pid: 1, tid: 10, name: m.name, ts: us(m.at), args: { heapMB: round(m.heapMB), ...m.counters } });
    }
    const tracks = [...new Set(this.slices.map((x) => x.track))];
    tracks.forEach((track, i) => {
      const tid = 7 - i; // 자원 줄(9) 아래에 둔다
      events.push({ ph: 'M', pid: 1, tid, name: 'thread_name', args: { name: `${track} (JS)` } });
      for (const x of this.slices) if (x.track === track) events.push({ ph: 'X', pid: 1, tid, name: x.name, ts: us(x.start), dur: us(x.end - x.start) });
    });
    const tallies = this.tallyList();
    if (tallies.length > 0) {
      const at = this.marks.length > 0 ? this.marks[this.marks.length - 1].at : Math.max(0, ...this.stages.map((s) => s.end));
      events.push({ ph: 'i', s: 'g', pid: 1, tid: 10, name: 'tally', ts: us(at), args: Object.fromEntries(tallies.map((t) => [t.name, `${t.count}번 ${round(t.ms)}ms`])) });
    }
    for (const sample of this.samples) {
      events.push({ ph: 'C', pid: 1, tid: 10, name: 'jsHeapMB', ts: us(sample.at), args: { MB: round(sample.heapMB) } });
    }
    const resources = [...this.resources()].sort((a, b) => a.startTime - b.startTime);
    if (resources.length > 0) events.push({ ph: 'M', pid: 1, tid: 9, name: 'thread_name', args: { name: 'network (resources)' } });
    for (const r of resources) {
      events.push({
        ph: 'X', pid: 1, tid: 9, name: resourceName(r.name), ts: us(r.startTime), dur: us(r.duration),
        args: { transferKB: round(r.transferSize / 1024), url: r.name },
      });
    }
    return events;
  }

  /**
   * `?profile`에 띄울 줄. 단계를 시작 순서로: `이름  시작→끝 (걸린 ms)  힙 +MB`. 맨 아래에 로딩 끝(`ready`)과 그때까지 받은 바이트·힙 요약.
   * 단계는 `limit`개까지 (가장 오래 걸린 순으로 고르고 시작 순서로 보인다).
   */
  formatLines(limit = 12): string[] {
    if (this.stages.length === 0 && this.marks.length === 0 && this.tallies.size === 0) return [];
    const picked = [...this.stages].sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, limit);
    picked.sort((a, b) => a.start - b.start);
    const backend = this.info.backend ? `  렌더러 ${this.info.backend}` : '';
    const lines = ['LOAD ' + (Number.isNaN(this.readyAt) ? 'loading…' : `ready ${(this.readyAt / 1000).toFixed(2)}s`) + backend];
    for (const s of picked) {
      const heap = s.heapStartMB !== null && s.heapEndMB !== null ? `  heap ${signed(s.heapEndMB - s.heapStartMB)}MB` : '';
      lines.push(`  ${s.name}  ${seconds(s.start)}→${seconds(s.end)} (${Math.round(s.end - s.start)}ms)${heap}`);
    }
    for (const t of this.tallyList()) lines.push(`  ${t.name}  ${t.count > 0 ? `${t.count}번 ` : ''}합 ${Math.round(t.ms)}ms`);
    const last = this.marks.length > 0 ? this.marks[this.marks.length - 1] : null;
    if (last) {
      const bytes = this.resources().reduce((sum, r) => (r.startTime + r.duration <= last.at ? sum + Math.max(0, r.transferSize) : sum), 0);
      const extra = Object.entries(last.counters).map(([k, v]) => `${k} ${v}`);
      const heap = last.heapMB !== null ? `heap ${last.heapMB.toFixed(0)}MB` : '';
      lines.push(`  @${last.name} ${seconds(last.at)}  net ${(bytes / 1048576).toFixed(1)}MB  ${[heap, ...extra].filter(Boolean).join('  ')}`);
    }
    return lines;
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
const signed = (mb: number) => `${mb >= 0 ? '+' : ''}${mb.toFixed(1)}`;
const round = (value: number | null) => (value === null || !Number.isFinite(value) ? null : Math.round(value * 100) / 100);
const resourceName = (url: string) => url.split('?')[0].split('/').pop() || url;

/** 페이지 하나가 쓰는 로딩 기록기. `main.ts`·실행 틀·메인 페이지가 단계를 적고 프로파일러 표시가 읽는다 */
export const loadTrace = new LoadTrace();
