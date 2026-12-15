import { describe, expect, it } from 'vitest';
import { paintAhead } from './paintAhead';
import { homePaintJobs, runPaintJob, speckleJob, type PaintJob } from './paintJobs';

const small = [1, 2, 3, 4].map((seed) => speckleJob({ base: [100, 110, 120], mottle: 0.1, speckle: 0.2, seed, stripes: 0, size: 8 }));

/** 받은 일을 바로 그려 돌려주는 가짜 워커. `broken`이면 오류만 낸다 */
class FakeWorker {
  onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  constructor(private readonly mode: 'ok' | 'broken' | 'silent') {}
  postMessage(job: PaintJob): void {
    if (this.mode === 'silent') return;
    queueMicrotask(() => (this.mode === 'ok' ? this.onmessage?.({ data: runPaintJob(structuredClone(job)).buffer as ArrayBuffer }) : this.onerror?.()));
  }
  terminate(): void {
    this.terminated = true;
  }
}

async function run(mode: 'ok' | 'broken' | 'silent') {
  const workers: FakeWorker[] = [];
  const made = new Map<string, ArrayBuffer>();
  const create = () => {
    const worker = new FakeWorker(mode);
    workers.push(worker);
    return worker as unknown as Worker;
  };
  await paintAhead(small, (job, pixels) => made.set(job.id, pixels), create, 20);
  expect(workers.every((worker) => worker.terminated)).toBe(true);
  return made;
}

describe('느린 그림 미리 그리기', () => {
  it('모든 그림을 메인 스레드와 같은 픽셀로 그린다', async () => {
    const made = await run('ok');
    expect(made.size).toBe(small.length);
    for (const job of small) expect(new Uint8ClampedArray(made.get(job.id)!)).toEqual(runPaintJob(job));
  });

  it('워커가 실패하거나 답이 없으면 넘기지 않고 끝난다', async () => {
    expect((await run('broken')).size).toBe(0);
    expect((await run('silent')).size).toBe(0);
    const made: string[] = [];
    await paintAhead(small, (job) => made.push(job.id), () => {
      throw new Error('워커 없음');
    });
    expect(made).toEqual([]);
  });

  it('메인 페이지 그림의 이름은 겹치지 않는다', () => {
    const ids = homePaintJobs().map((job) => job.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
