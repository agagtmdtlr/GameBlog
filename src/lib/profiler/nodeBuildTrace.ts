import type { LoadTrace } from './loadTrace';

/** three.js `NodeBuilder` 중 재는 데 쓰는 부분 (three를 가져오지 않으려고 모양만 적는다) */
export interface TraceableNodeBuilder {
  setBuildStage(stage: string | null): unknown;
  build(): unknown;
  buildAsync(yieldFn?: () => Promise<unknown> | unknown): Promise<unknown>;
  vertexShader?: string | null;
  fragmentShader?: string | null;
}

/** 합계 이름: `node-build`가 전체, 나머지는 단계별. 단계 밖(`prebuild`·코드 만들기)은 `other` */
export const NODE_BUILD = 'node-build';
const STAGE_NAMES = new Set(['setup', 'analyze', 'generate']);

/**
 * 노드 빌더 하나의 JS 시간을 단계(setup·analyze·generate·기타)로 나눠 `loadTrace.tally`에 더한다 (docs/lib/loadTrace.md "노드 빌드 시간").
 * `buildAsync`가 메인 스레드에 양보하는 동안(`yieldFn`)은 세지 않는다: 남의 일이나 GPU 대기가 섞이면 JS 변환 시간이 아니게 된다.
 * 변환(TSL → WGSL)이 파이프라인 컴파일(GPU)과 어느 쪽이 큰지 가르는 용도라 값 읽기뿐이고 빌드 결과는 바꾸지 않는다.
 */
export function traceNodeBuilder(builder: TraceableNodeBuilder, trace: Pick<LoadTrace, 'tally' | 'slice'>, now: () => number = () => performance.now()): void {
  let stage: string | null = null;
  let last = 0;
  let running = false;
  let segmentStart = 0;
  let index = 0;
  /** 쉬지 않고 돈 구간 하나를 트레이스 줄에 적는다 (양보로 끊기면 여러 조각) */
  const endSegment = () => trace.slice(NODE_BUILD, `build ${index}`, segmentStart, now());
  const spans: Record<string, number> = { setup: 0, analyze: 0, generate: 0, other: 0 };
  const flush = () => {
    const t = now();
    if (running) spans[stage !== null && STAGE_NAMES.has(stage) ? stage : 'other'] += t - last;
    last = t;
  };
  const start = () => {
    running = true;
    stage = null;
    last = now();
    segmentStart = last;
    index += 1;
  };
  const finish = () => {
    flush();
    if (running) endSegment();
    running = false;
    let total = 0;
    for (const [name, ms] of Object.entries(spans)) {
      trace.tally(`${NODE_BUILD}:${name}`, ms, false);
      total += ms;
    }
    trace.tally(NODE_BUILD, total, true);
  };

  const setBuildStage = builder.setBuildStage.bind(builder);
  builder.setBuildStage = (next) => {
    flush();
    stage = next;
    return setBuildStage(next);
  };

  const build = builder.build.bind(builder);
  builder.build = () => {
    start();
    try {
      return build();
    } finally {
      finish();
    }
  };

  const buildAsync = builder.buildAsync.bind(builder);
  builder.buildAsync = async (yieldFn) => {
    start();
    try {
      return await buildAsync(
        yieldFn &&
          (async () => {
            flush();
            endSegment();
            running = false;
            try {
              await yieldFn();
            } finally {
              last = now();
              segmentStart = last;
              running = true;
            }
          }),
      );
    } finally {
      finish();
    }
  };
}

/**
 * `renderer.debug.onNodeBuilderCreated`에 걸 함수. 이미 걸린 함수가 있으면 그것도 부른다.
 * 빌더를 만들 때마다 `traceNodeBuilder`를 붙인다. (`@types/three`의 `NodeBuilder`는 `setBuildStage`·`build`를 적어 두지 않아 모양만 맞춰 쓴다.)
 */
export function nodeBuilderTracer<B, A extends unknown[]>(trace: Pick<LoadTrace, 'tally' | 'slice'>, previous: ((builder: B, ...rest: A) => void) | null = null) {
  return (builder: B, ...rest: A): void => {
    traceNodeBuilder(builder as unknown as TraceableNodeBuilder, trace);
    previous?.(builder, ...rest);
  };
}
