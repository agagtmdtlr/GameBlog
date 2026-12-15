import { loadTrace } from '../../../lib/profiler';
import type { PaintJob } from './paintJobs';

/** 워커 수 상한. 그림 두 장이 전체의 3분의 2라 더 늘려도 빨라지지 않는다 */
const MAX_WORKERS = 3;
/** 이만큼(ms) 지나도 못 그린 것은 기다리지 않고 장면 만들기가 직접 그린다 */
const GIVE_UP_MS = 4000;

const createPaintWorker = (): Worker => new Worker(new URL('./paintWorker.ts', import.meta.url), { type: 'module' });

/**
 * 그림들을 워커에 나눠 그리고, 한 장이 될 때마다 `done`에 넘긴다. 다 되거나 포기하면 끝난다 (던지지 않는다).
 * 워커를 못 쓰거나 실패하면 그 그림은 넘기지 않는다: 장면 만들기가 메인 스레드에서 그린다.
 */
export async function paintAhead(
  jobs: readonly PaintJob[],
  done: (job: PaintJob, pixels: ArrayBuffer) => void,
  create: () => Worker = createPaintWorker,
  giveUpMs = GIVE_UP_MS,
): Promise<void> {
  if (jobs.length === 0) return;
  const queue = [...jobs];
  const workers: Worker[] = [];
  let stopped = false;
  const run = () =>
    new Promise<void>((resolve) => {
      let worker: Worker;
      try {
        worker = create();
      } catch {
        resolve();
        return;
      }
      workers.push(worker);
      let job: PaintJob | undefined;
      let end = () => {};
      const next = () => {
        job = stopped ? undefined : queue.shift();
        if (!job) {
          resolve();
          return;
        }
        end = loadTrace.begin(`paint:worker ${job.id}`);
        worker.postMessage(job);
      };
      worker.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        end();
        if (job && !stopped) done(job, data);
        next();
      };
      worker.onerror = () => {
        end();
        resolve();
      };
      next();
    });
  const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, giveUpMs);
  });
  await Promise.race([Promise.all(Array.from({ length: Math.min(MAX_WORKERS, jobs.length, Math.max(1, cores - 1)) }, run)), timeout]);
  stopped = true;
  clearTimeout(timer);
  for (const worker of workers) worker.terminate();
}
