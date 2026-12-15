import { initResourceCache } from '../../lib/resourceCache';
import { paintAhead } from './handheld/paintAhead';
import { homePaintJobs } from './handheld/paintJobs';

/** 저장본을 읽고, 저장본이 없는 느린 그림은 워커로 미리 그려 캐시에 넣어 둔다 (docs/lib/resourceCache.md "워커로 미리 그리기") */
async function prepare(): Promise<void> {
  const cache = await initResourceCache('home');
  await paintAhead(
    homePaintJobs().filter((job) => !cache.has(job)),
    (job, pixels) => cache.provide(job, pixels),
  );
}

let early: Promise<void> | null = null;

/** 메인 페이지를 열 때 모듈을 받는 것과 함께 시작한다 (`main.ts`) */
export function startHomeResources(): void {
  early ??= prepare();
}

/** 먼저 시작한 준비를 이어받는다. 없으면 지금 시작한다 (개발 중 메인 페이지를 다시 열 때 등). 장면 만들기 전에 기다린다 */
export function takeHomeResources(): Promise<void> {
  const ready = early ?? prepare();
  early = null;
  return ready;
}
