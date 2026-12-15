/** 저장된 항목의 값 종류 */
export type CacheKind = 'image' | 'bytes' | 'arrays';

/** 항목의 이름표 (값 없이). 정리(상한·옛 항목 지우기)는 이것만 본다 */
export interface CacheMeta {
  /** `<범위>/<이름>` (범위는 첫 `/` 앞. 한 콘텐츠가 자기 범위만 정리한다) */
  readonly id: string;
  readonly scope: string;
  /** 현재 코드·인자에서 나온 키. 다르면 옛 항목이다 */
  readonly key: string;
  readonly kind: CacheKind;
  /** 바이트 수 (상한 계산) */
  readonly size: number;
  /** 마지막으로 쓴 때 (ms) */
  readonly usedAt: number;
}

/** 값이 딸린 항목 */
export interface CacheEntry extends CacheMeta {
  /** `image`는 PNG `Blob`, `bytes`는 `ArrayBuffer`, `arrays`는 `{이름: {type, buffer}}` */
  readonly value: unknown;
}

/** 저장 자리 (IndexedDB 또는 시험용 메모리) */
export interface CacheBackend {
  /** 범위의 모든 항목을 값과 함께 읽는다 */
  loadScope(scope: string): Promise<CacheEntry[]>;
  /** 모든 범위의 이름표 */
  listMeta(): Promise<CacheMeta[]>;
  put(entry: CacheEntry): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
  /** 쓴 때만 고친다 (값은 안 건드림) */
  touch(ids: readonly string[], usedAt: number): Promise<void>;
  clear(): Promise<void>;
}

/** 그림 부호기: 브라우저 구현은 캔버스↔PNG (시험은 가짜를 넣는다) */
export interface ImageCodec<Canvas = HTMLCanvasElement> {
  encode(canvas: Canvas): Promise<Blob>;
  /** PNG를 풀어 새 캔버스에 그려 돌려준다 */
  decode(blob: Blob): Promise<unknown>;
  /** 풀린 그림을 캔버스로 */
  toCanvas(decoded: unknown, width: number, height: number): Canvas;
  /** 풀린 그림을 놓는다 (비트맵 닫기) */
  release(decoded: unknown): void;
}
