import manifestJson from '../../../assets/manifest.json';

/**
 * 리소스(텍스처, 모델, 영상) 주소. 리소스 파일은 git에 없고 Cloudflare R2에 해시 이름으로 있다.
 * 목록은 `assets/manifest.json`이고, 리소스를 더하는 방법은 `assets/README.md`에 있다.
 *
 * - 배포본: `baseUrl + <해시>.<확장자>` (R2 공개 주소, CORS 허용)
 * - 개발 서버: `/__assets/<해시>.<확장자>` (`tools/assets/vitePlugin.mjs`가 `.assets/` 캐시나 공개 주소로 내준다)
 *
 * three.js 로더는 기본으로 `crossOrigin = 'anonymous'`로 요청한다. 직접 `Image`를 만들면 `crossOrigin`을 붙인다.
 */
export interface AssetEntry {
  readonly file: string;
  readonly bytes: number;
  readonly kind: string;
}

export interface AssetManifest {
  readonly baseUrl: string;
  readonly assets: Readonly<Record<string, AssetEntry>>;
}

/** 리소스 이름 꼴 (`tools/assets/manifest.mjs`의 `ID_PATTERN`과 같아야 한다). 예: `character`, `preview/meadow` */
export const ASSET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** 목록에 있는 리소스 이름. 이름을 잘못 쓰면 타입 검사가 잡는다. */
export type AssetId = Extract<keyof typeof manifestJson.assets, string>;

/** 개발 서버가 캐시를 내주는 경로 (`tools/assets/manifest.mjs`의 `DEV_PREFIX`와 같아야 한다) */
export const DEV_ASSET_PREFIX = '/__assets/';

export function resolveAssetUrl(manifest: AssetManifest, id: string, dev: boolean): string {
  const entry = Object.hasOwn(manifest.assets, id) ? manifest.assets[id] : undefined;
  if (!entry) throw new Error(`리소스 목록에 ${id}가 없습니다 (assets/manifest.json)`);
  if (dev) return DEV_ASSET_PREFIX + entry.file;
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  return manifest.baseUrl + entry.file;
}

export function assetUrl(id: AssetId): string {
  return resolveAssetUrl(manifestJson as AssetManifest, id, import.meta.env.DEV);
}

/** 목록의 리소스 항목. 글로 받은 이름(`contents.json` 등)을 확인할 때 쓴다. 없으면 undefined */
export function assetEntryOf(id: string): AssetEntry | undefined {
  const { assets } = manifestJson as AssetManifest;
  return Object.hasOwn(assets, id) ? assets[id] : undefined;
}

/** 글로 받은 리소스 이름의 주소. 목록에 없으면 빈 글 */
export function findAssetUrl(id: string): string {
  return assetEntryOf(id) ? resolveAssetUrl(manifestJson as AssetManifest, id, import.meta.env.DEV) : '';
}
