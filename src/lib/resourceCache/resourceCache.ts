import { loadTrace } from '../profiler';

const clock = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());
import type { CacheBackend, CacheEntry, CacheKind, CacheMeta, ImageCodec } from './types';

/** 모든 범위를 합친 저장 상한 (바이트). 넘으면 오래 안 쓴 항목부터 지운다 */
export const DEFAULT_MAX_BYTES = 24 * 1024 * 1024;
/** 쓴 때를 이 시간 안에는 다시 적지 않는다 (ms). 적을 때마다 쓰기가 드는 것을 줄인다 */
const TOUCH_AFTER_MS = 24 * 60 * 60 * 1000;

export interface ResourceSpec {
  /** `<범위>/<이름>` 예: `home/laminate-1024`. 이름이 바뀌지 않는 한 항목 하나가 계속 덮어써진다 */
  readonly id: string;
  /** 그림을 만드는 코드와 인자에서 나온 키. 바뀌면 옛 항목을 덮어쓴다 */
  readonly key: string;
}

export interface ResourceCacheReport {
  readonly written: number;
  readonly removed: number;
  readonly bytes: number;
}

export interface ResourceCacheOptions {
  backend: CacheBackend | null;
  codec?: ImageCodec;
  maxBytes?: number;
  now?: () => number;
}

interface Pending {
  readonly spec: ResourceSpec;
  readonly kind: CacheKind;
  /** 저장할 값을 (비동기로) 만든다. 그림 부호화는 첫 화면 뒤로 미룬다 */
  readonly make: () => Promise<{ value: unknown; size: number }>;
}

type TypedArray = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int32Array | Int16Array | Int8Array;
type TypedArrayName = 'Float32Array' | 'Uint32Array' | 'Uint16Array' | 'Uint8Array' | 'Int32Array' | 'Int16Array' | 'Int8Array';
const ARRAY_TYPES: Record<TypedArrayName, new (buffer: ArrayBuffer) => TypedArray> = {
  Float32Array,
  Uint32Array,
  Uint16Array,
  Uint8Array,
  Int32Array,
  Int16Array,
  Int8Array,
};
type StoredArrays = Record<string, { type: TypedArrayName; buffer: ArrayBuffer }>;

const scopeOf = (id: string): string => {
  const slash = id.indexOf('/');
  return slash < 0 ? '' : id.slice(0, slash);
};

/**
 * 코드로 만드는 리소스(캔버스 그림, 픽셀·정점 배열)를 이 기기의 IndexedDB에 두고 재방문 때 다시 만들지 않게 하는 캐시
 * (docs/lib/resourceCache.md). 장면 만들기는 동기라, 쓰기 전에 `preload(범위)`로 그 범위의 항목을 메모리에 올려 둔다
 * (그림은 `createImageBitmap`으로 메인 스레드 밖에서 푼다). 그 뒤 `canvas`·`bytes`·`arrays`는 동기로 맞으면 저장본을, 아니면 만든다.
 *
 * 쓸모없는 항목이 쌓이지 않게 하는 법:
 * 1. 항목은 이름(`id`)으로 하나다. 키가 바뀌면 같은 자리를 덮어쓴다.
 * 2. `settle(범위)`가 이번 방문에서 쓰이지 않은 그 범위의 항목(없어진 리소스·옛 이름)을 지운다.
 * 3. 모든 범위를 합쳐 `maxBytes`가 넘으면 오래 안 쓴 것부터 지운다.
 * 저장은 모두 첫 화면 뒤(`settle`)에 한다. 실패해도 다시 만들 뿐이라 놀이는 이어진다.
 */
export class ResourceCache {
  private readonly backend: CacheBackend | null;
  private readonly codec: ImageCodec | null;
  private readonly maxBytes: number;
  private readonly now: () => number;
  /** 읽어 둔 항목 (id → 항목, 그림은 풀린 비트맵). `settle`까지 들고 있는다 */
  private readonly loaded = new Map<string, { entry: CacheEntry; decoded?: unknown }>();
  /** 이번 방문에서 쓴(맞은) 항목과 새로 만든 항목의 id */
  private readonly used = new Set<string>();
  private readonly pending = new Map<string, Pending>();
  /** 워커가 미리 만든 바이트 (id → 값). 한 번 쓰면 놓는다 */
  private readonly made = new Map<string, { key: string; buffer: ArrayBuffer }>();
  private readonly preloaded = new Set<string>();
  hits = 0;
  misses = 0;
  /** 맞았을 때 푸는 데 든 시간과, 빗나가 만드는 데 든 시간의 합 (ms). 첫 방문과 재방문을 견줄 때 읽는다 */
  hitMs = 0;
  missMs = 0;

  constructor(options: ResourceCacheOptions) {
    this.backend = options.backend;
    this.codec = options.codec ?? null;
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    this.now = options.now ?? (() => Date.now());
  }

  get enabled(): boolean {
    return this.backend !== null;
  }

  /** 범위의 저장본을 메모리에 올린다. 실패하면 조용히 비운다 (모두 다시 만든다) */
  async preload(scope: string): Promise<void> {
    if (!this.backend || this.preloaded.has(scope)) return;
    this.preloaded.add(scope);
    try {
      const entries = await this.backend.loadScope(scope);
      await Promise.all(
        entries.map(async (entry) => {
          let decoded: unknown;
          if (entry.kind === 'image') {
            if (!this.codec || !(entry.value instanceof Blob)) return;
            try {
              decoded = await this.codec.decode(entry.value);
            } catch {
              return;
            }
          }
          this.loaded.set(entry.id, { entry, decoded });
        }),
      );
    } catch (error) {
      console.warn('[resourceCache] 읽기 실패, 모두 새로 만든다', error);
    }
  }

  /** 쓸 수 있는 저장본이 있는지 (`preload` 뒤). 없으면 미리 만들어 `provide`로 넣는다 */
  has(spec: ResourceSpec): boolean {
    return this.loaded.get(spec.id)?.entry.key === spec.key;
  }

  /** 메인 스레드 밖에서 미리 만든 바이트를 넣어 둔다. 만드는 함수가 `takeMade`로 꺼내 쓴다 (저장은 새로 만든 것과 같다) */
  provide(spec: ResourceSpec, buffer: ArrayBuffer): void {
    this.made.set(spec.id, { key: spec.key, buffer });
  }

  /** 미리 만든 바이트를 꺼낸다 (없거나 키가 다르면 `undefined`). 버퍼째 넘기므로 한 번만 나온다 */
  takeMade<T>(spec: ResourceSpec, type: new (buffer: ArrayBuffer) => T): T | undefined {
    const found = this.made.get(spec.id);
    if (!found || found.key !== spec.key) return undefined;
    this.made.delete(spec.id);
    return new type(found.buffer);
  }

  private timed<T>(kind: 'hit' | 'miss', spec: ResourceSpec, run: () => T): T {
    const start = clock();
    try {
      return loadTrace.time(`cache:${kind} ${spec.id}`, run);
    } finally {
      if (kind === 'hit') this.hitMs += clock() - start;
      else this.missMs += clock() - start;
    }
  }

  private take(spec: ResourceSpec, kind: CacheKind): { entry: CacheEntry; decoded?: unknown } | undefined {
    this.used.add(spec.id);
    const found = this.loaded.get(spec.id);
    if (!found || found.entry.key !== spec.key || found.entry.kind !== kind) return undefined;
    // 같은 항목을 한 방문에서 여러 번 부를 수 있어 지우지 않는다 (`settle`이 놓는다). 값은 부르는 쪽이 복사해 쓴다
    return found;
  }

  private miss(spec: ResourceSpec, kind: CacheKind, make: Pending['make']): void {
    this.misses++;
    // 저장은 첫 화면 뒤에 한다. 장면 만들기는 만들기만 한다
    if (this.backend) this.pending.set(spec.id, { spec, kind, make });
  }

  /** 불투명 캔버스 그림: 맞으면 풀어서, 아니면 `draw()`로. 그림은 PNG(무손실)로 저장한다 */
  canvas(spec: ResourceSpec, size: number, draw: () => HTMLCanvasElement): HTMLCanvasElement {
    const codec = this.codec;
    const found = codec ? this.take(spec, 'image') : (this.used.add(spec.id), undefined);
    if (found && codec && found.decoded !== undefined) {
      this.hits++;
      const decoded = found.decoded;
      return this.timed('hit', spec, () => codec.toCanvas(decoded, size, size));
    }
    const canvas = this.timed('miss', spec, draw);
    if (codec) {
      this.miss(spec, 'image', async () => {
        const blob = await codec.encode(canvas);
        return { value: blob, size: blob.size };
      });
    }
    return canvas;
  }

  /** 바이트 배열 (데이터 그림·법선 맵): 맞으면 저장본을 복사해, 아니면 `build()`로 */
  bytes(spec: ResourceSpec, build: () => Uint8Array): Uint8Array {
    const found = this.take(spec, 'bytes');
    if (found && found.entry.value instanceof ArrayBuffer) {
      this.hits++;
      const buffer = found.entry.value;
      return this.timed('hit', spec, () => new Uint8Array(buffer.slice(0)));
    }
    const bytes = this.timed('miss', spec, build);
    // 부르는 쪽이 받은 배열을 바로 고칠 수 있으니, 저장할 값은 `settle`이 아니라 여기서 복사해 둔다
    if (this.backend) {
      const copy = bytes.slice().buffer as ArrayBuffer;
      this.miss(spec, 'bytes', async () => ({ value: copy, size: copy.byteLength }));
    } else this.misses++;
    return bytes;
  }

  /** 이름 붙은 형식 배열 묶음 (메시 정점·인덱스): 맞으면 저장본에서, 아니면 `build()`로 */
  arrays<T extends Record<string, TypedArray>>(spec: ResourceSpec, build: () => T): T {
    const found = this.take(spec, 'arrays');
    if (found && typeof found.entry.value === 'object' && found.entry.value !== null) {
      const stored = found.entry.value as StoredArrays;
      const names = Object.keys(stored);
      if (names.every((name) => stored[name] && stored[name].type in ARRAY_TYPES && stored[name].buffer instanceof ArrayBuffer)) {
        this.hits++;
        return this.timed('hit', spec, () => Object.fromEntries(names.map((name) => [name, new ARRAY_TYPES[stored[name].type](stored[name].buffer.slice(0))])) as T);
      }
    }
    const built = this.timed('miss', spec, build);
    // `bytes`와 같다: 지오메트리는 받자마자 자리를 옮기므로(`Parts.box`) 나중에 복사하면 옮긴 정점이 저장된다
    if (this.backend) {
      const out: StoredArrays = {};
      let size = 0;
      for (const [name, array] of Object.entries(built)) {
        const copy = array.slice().buffer as ArrayBuffer;
        out[name] = { type: array.constructor.name as TypedArrayName, buffer: copy };
        size += copy.byteLength;
      }
      this.miss(spec, 'arrays', async () => ({ value: out, size }));
    } else this.misses++;
    return built;
  }

  /**
   * 범위를 마무리한다 (첫 화면 뒤): 새로 만든 항목 저장, 이번에 안 쓴 그 범위의 항목 지우기, 쓴 때 갱신,
   * 합이 상한을 넘으면 오래 안 쓴 항목 지우기. 쓰이지 않은 읽어 둔 값은 메모리에서 놓는다.
   */
  async settle(scope: string): Promise<ResourceCacheReport> {
    this.made.clear();
    const backend = this.backend;
    if (!backend) return { written: 0, removed: 0, bytes: 0 };
    const now = this.now();
    let written = 0;
    const removed: string[] = [];
    try {
      // 옛 항목: 이 범위 안에서 이번에 부르지 않았거나 키가 달라 덮어쓸 수 없는 것
      const metas = (await backend.listMeta()).filter((meta) => meta.scope === scope);
      const stale = metas.filter((meta) => !this.used.has(meta.id)).map((meta) => meta.id);
      removed.push(...stale);
      this.dropLoaded();

      const touched = metas.filter((meta) => this.used.has(meta.id) && !this.pending.has(meta.id) && now - meta.usedAt > TOUCH_AFTER_MS).map((meta) => meta.id);
      for (const [id, item] of [...this.pending]) {
        if (scopeOf(id) !== scope) continue;
        this.pending.delete(id);
        try {
          const made = await item.make();
          if (made.size > this.maxBytes / 2) continue; // 하나가 상한의 절반을 넘으면 저장하지 않는다
          const entry: CacheEntry = { id, scope, key: item.spec.key, kind: item.kind, size: made.size, usedAt: now, value: made.value };
          await backend.put(entry);
          written++;
        } catch (error) {
          // 용량 초과 등은 저장만 건너뛴다 (다음 방문에 다시 만든다)
          console.warn('[resourceCache] 저장 실패', id, error);
        }
      }
      await backend.remove(removed);
      await backend.touch(touched, now);

      // 상한: 오래 안 쓴 것부터 지운다 (이번에 쓴 것은 마지막까지 남긴다)
      const all = await backend.listMeta();
      let total = all.reduce((sum, meta) => sum + meta.size, 0);
      if (total > this.maxBytes) {
        const order = [...all].sort((a, b) => this.rank(a) - this.rank(b) || a.usedAt - b.usedAt);
        const drop: string[] = [];
        for (const meta of order) {
          if (total <= this.maxBytes) break;
          drop.push(meta.id);
          total -= meta.size;
        }
        await backend.remove(drop);
        removed.push(...drop);
      }
      return { written, removed: removed.length, bytes: total };
    } catch (error) {
      console.warn('[resourceCache] 정리 실패', error);
      return { written, removed: removed.length, bytes: 0 };
    }
  }

  private dropLoaded(): void {
    for (const { decoded } of this.loaded.values()) if (decoded !== undefined) this.codec?.release(decoded);
    this.loaded.clear();
  }

  private rank(meta: CacheMeta): number {
    return this.used.has(meta.id) ? 1 : 0;
  }

  /** 저장된 것을 모두 지운다 (`?cache=clear`) */
  async clear(): Promise<void> {
    this.dropLoaded();
    this.pending.clear();
    await this.backend?.clear();
  }
}
