import { describe, expect, it } from 'vitest';
import { LoadTrace } from './loadTrace';
import { NODE_BUILD, traceNodeBuilder, type TraceableNodeBuilder } from './nodeBuildTrace';

type Fake = TraceableNodeBuilder & { yieldFn?: () => Promise<unknown> | unknown };

function fake(work: (b: Fake) => void | Promise<void>) {
  const builder: Fake = {
    setBuildStage: () => undefined,
    build() {
      return work(builder);
    },
    async buildAsync(yieldFn) {
      builder.yieldFn = yieldFn;
      return work(builder);
    },
  };
  return builder;
}

const total = (trace: LoadTrace, name: string) => trace.tallyList().find((t) => t.name === name);

describe('traceNodeBuilder', () => {
  it('build의 시간을 단계별로 나눠 더한다', () => {
    const clock = { t: 0 };
    const trace = new LoadTrace({ now: () => clock.t, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    const builder = fake((b) => {
      clock.t += 1; // 단계 밖
      b.setBuildStage('setup');
      clock.t += 10;
      b.setBuildStage('analyze');
      clock.t += 2;
      b.setBuildStage('generate');
      clock.t += 4;
      b.setBuildStage(null);
      clock.t += 3; // 코드 만들기
    });
    traceNodeBuilder(builder, trace, () => clock.t);
    builder.build();
    expect(total(trace, `${NODE_BUILD}:setup`)?.ms).toBe(10);
    expect(total(trace, `${NODE_BUILD}:analyze`)?.ms).toBe(2);
    expect(total(trace, `${NODE_BUILD}:generate`)?.ms).toBe(4);
    expect(total(trace, `${NODE_BUILD}:other`)?.ms).toBe(4);
    expect(total(trace, NODE_BUILD)).toMatchObject({ count: 1, ms: 20 });
    // 단계 몫은 횟수를 올리지 않는다
    expect(total(trace, `${NODE_BUILD}:setup`)?.count).toBe(0);
  });

  it('buildAsync는 양보하는 동안을 세지 않는다', async () => {
    const clock = { t: 0 };
    const trace = new LoadTrace({ now: () => clock.t, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    const builder = fake(async (b) => {
      b.setBuildStage('setup');
      clock.t += 5;
      await b.yieldFn?.();
      clock.t += 5;
    });
    traceNodeBuilder(builder, trace, () => clock.t);
    await builder.buildAsync(async () => {
      clock.t += 1000; // 양보 중 남의 일
    });
    expect(total(trace, `${NODE_BUILD}:setup`)?.ms).toBe(10);
    expect(total(trace, NODE_BUILD)).toMatchObject({ count: 1, ms: 10 });
  });

  it('빌드가 던져도 합을 적고 그대로 던진다', () => {
    const clock = { t: 0 };
    const trace = new LoadTrace({ now: () => clock.t, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    const builder = fake(() => {
      clock.t += 3;
      throw new Error('x');
    });
    traceNodeBuilder(builder, trace, () => clock.t);
    expect(() => builder.build()).toThrow('x');
    expect(total(trace, NODE_BUILD)?.ms).toBe(3);
  });

  it('쉬지 않고 돈 구간마다 트레이스 줄에 적는다', async () => {
    const clock = { t: 100 };
    const trace = new LoadTrace({ now: () => clock.t, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    const builder = fake(async (b) => {
      clock.t += 5;
      await b.yieldFn?.();
      clock.t += 7;
    });
    traceNodeBuilder(builder, trace, () => clock.t);
    await builder.buildAsync(async () => {
      clock.t += 50;
    });
    const events = trace.toTraceEvents() as { ph: string; dur?: number; ts?: number; name: string }[];
    const slices = events.filter((e) => e.ph === 'X' && e.name.startsWith('build '));
    expect(slices.map((e) => e.dur)).toEqual([5000, 7000]);
    expect(slices[1].ts).toBe(155000);
  });

  it('LOAD 줄과 트레이스 표시에 합계가 든다', () => {
    const trace = new LoadTrace({ now: () => 0, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    trace.tally('node-build', 12.4);
    trace.tally('node-build', 7);
    expect(trace.formatLines().some((l) => l.includes('node-build') && l.includes('2번') && l.includes('19ms'))).toBe(true);
    const events = trace.toTraceEvents() as { name: string; args?: Record<string, string> }[];
    expect(events.find((e) => e.name === 'tally')?.args?.['node-build']).toContain('2번');
  });
});
