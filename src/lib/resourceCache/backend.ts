import { databaseName } from '../storage/namespace';
import type { CacheBackend, CacheEntry, CacheMeta } from './types';

export const CACHE_DB = 'gameblog-resources';
const DB_VERSION = 1;

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 요청 실패'));
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 거래 중단'));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 거래 실패'));
  });

/**
 * IndexedDB 저장 자리. 이름표 저장소 `meta`(열쇠 `id`, 색인 `scope`)와 값 저장소 `data`를 나눠
 * 쓴 때만 고치는 일(`touch`)과 정리(목록·지우기)가 큰 값을 읽거나 쓰지 않게 한다.
 * 열 수 없으면 `null`을 돌려준다 (캐시 없이 동작한다).
 */
export async function openIndexedDbBackend(factory: IDBFactory | null | undefined = globalThis.indexedDB, name: string = databaseName(CACHE_DB)): Promise<CacheBackend | null> {
  if (!factory) return null;
  let db: IDBDatabase;
  try {
    const opening = factory.open(name, DB_VERSION);
    opening.onupgradeneeded = () => {
      const upgrading = opening.result;
      const meta = upgrading.createObjectStore('meta', { keyPath: 'id' });
      meta.createIndex('scope', 'scope');
      upgrading.createObjectStore('data');
    };
    db = await request(opening);
  } catch {
    return null;
  }
  db.onversionchange = () => db.close();

  return {
    async loadScope(scope) {
      const tx = db.transaction(['meta', 'data'], 'readonly');
      const metas = (await request(tx.objectStore('meta').index('scope').getAll(scope))) as CacheMeta[];
      const entries = await Promise.all(
        metas.map(async (meta) => {
          const value = await request(tx.objectStore('data').get(meta.id));
          return value === undefined ? null : ({ ...meta, value } satisfies CacheEntry);
        }),
      );
      return entries.filter((entry): entry is CacheEntry => entry !== null);
    },
    async listMeta() {
      const tx = db.transaction('meta', 'readonly');
      return (await request(tx.objectStore('meta').getAll())) as CacheMeta[];
    },
    async put(entry) {
      const { value, ...meta } = entry;
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      tx.objectStore('data').put(value, entry.id);
      tx.objectStore('meta').put(meta);
      await finished(tx);
    },
    async remove(ids) {
      if (ids.length === 0) return;
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      for (const id of ids) {
        tx.objectStore('meta').delete(id);
        tx.objectStore('data').delete(id);
      }
      await finished(tx);
    },
    async touch(ids, usedAt) {
      if (ids.length === 0) return;
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      for (const id of ids) {
        const meta = (await request(store.get(id))) as CacheMeta | undefined;
        if (meta) store.put({ ...meta, usedAt });
      }
      await finished(tx);
    },
    async clear() {
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      tx.objectStore('meta').clear();
      tx.objectStore('data').clear();
      await finished(tx);
    },
  };
}

/** 시험용·IndexedDB 대신 쓰는 메모리 저장 자리 */
export function createMemoryBackend(): CacheBackend {
  const rows = new Map<string, CacheEntry>();
  return {
    async loadScope(scope) {
      return [...rows.values()].filter((row) => row.scope === scope);
    },
    async listMeta() {
      return [...rows.values()].map(({ value: _value, ...meta }) => meta);
    },
    async put(entry) {
      rows.set(entry.id, entry);
    },
    async remove(ids) {
      for (const id of ids) rows.delete(id);
    },
    async touch(ids, usedAt) {
      for (const id of ids) {
        const row = rows.get(id);
        if (row) rows.set(id, { ...row, usedAt });
      }
    },
    async clear() {
      rows.clear();
    },
  };
}
