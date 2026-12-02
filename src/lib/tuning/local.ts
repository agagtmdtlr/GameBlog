/**
 * 배포 사이트에서 보는 사람이 설정 버튼(⚙)으로 바꾼 튜닝 값을 그 브라우저에 기억한다 (2026-11-30 사용자 요청).
 * 블로그에 올린 값(`tuning.json`)과 다른 값만 콘텐츠마다 `localStorage`의 `gameblog.tuning.<콘텐츠 id>`에 둔다.
 * 그래서 나중에 올린 값이 바뀌어도 보는 사람이 건드리지 않은 값은 새 값을 따른다.
 * 개발 서버는 값을 `tuning.json` 파일에 저장하므로 이것을 쓰지 않는다 (`index.ts`의 `defineTuning`).
 */
import { storageKey } from '../storage/namespace';
import type { Tuning, TuningFile } from './tuning';

/** `localStorage`와 같은 꼴의 저장소 (테스트에서는 가짜를 넘긴다) */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const localKey = (content: string): string => storageKey(`gameblog.tuning.${content}`);

/** 브라우저 저장소. 없거나(테스트, 막힌 브라우저) 못 쓰면 null */
export function browserStore(): KeyValueStore | null {
  try {
    return (globalThis as { localStorage?: KeyValueStore }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * 값 묶음을 튜닝에 넣는다. 모르는 페이지·키와 맞지 않는 값은 건너뛰고 그 수를 돌려준다.
 * `only`를 주면 그 페이지만 넣는다.
 */
export function applyValues(tuning: Tuning, file: unknown, only?: string): number {
  if (!file || typeof file !== 'object' || Array.isArray(file)) return 0;
  let skipped = 0;
  for (const [pageId, raw] of Object.entries(file as Record<string, unknown>)) {
    if (only !== undefined && pageId !== only) continue;
    const entries = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    if (!tuning.pageIds().includes(pageId)) {
      skipped += Object.keys(entries).length;
      continue;
    }
    for (const [key, value] of Object.entries(entries)) {
      if (!(key in tuning.page(pageId).params)) {
        skipped++;
        continue;
      }
      try {
        tuning.set(pageId, key, value);
      } catch {
        skipped++;
      }
    }
  }
  return skipped;
}

/** 블로그에 올린 값(저장된 값)과 다른 값만 */
export function changedValues(tuning: Tuning): TuningFile {
  const file: TuningFile = {};
  const all = tuning.toJSON();
  for (const pageId of tuning.pageIds()) {
    for (const key of Object.keys(all[pageId])) {
      if (!tuning.isDirty(pageId, key)) continue;
      (file[pageId] ??= {})[key] = all[pageId][key];
    }
  }
  return file;
}

/** 기억해 둔 값. 없거나 깨졌으면 null */
export function readLocal(store: KeyValueStore | null, content: string): TuningFile | null {
  try {
    const raw = store?.getItem(localKey(content));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as TuningFile) : null;
  } catch {
    return null;
  }
}

/** 지금 값 중 올린 값과 다른 것을 기억한다. 다른 값이 없으면 지운다. 못 쓰면 false */
export function writeLocal(store: KeyValueStore | null, tuning: Tuning): boolean {
  if (!store) return false;
  try {
    const changed = changedValues(tuning);
    if (Object.keys(changed).length === 0) store.removeItem(localKey(tuning.content));
    else store.setItem(localKey(tuning.content), JSON.stringify(changed));
    return true;
  } catch {
    return false;
  }
}

/** 기억해 둔 값을 지운다. */
export function clearLocal(store: KeyValueStore | null, content: string): void {
  try {
    store?.removeItem(localKey(content));
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다.
  }
}
