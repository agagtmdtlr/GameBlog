import { describe, expect, it } from 'vitest';
import { ASSET_ID_PATTERN, type AssetManifest, DEV_ASSET_PREFIX, resolveAssetUrl } from './assetUrl';

/** 개발 서버 플러그인(`tools/assets/`)이 쓰는 경로 */
const TOOL_SOURCE = Object.values(
  import.meta.glob<string>('../../../tools/assets/manifest.mjs', { query: '?raw', import: 'default', eager: true }),
)[0];

const FILE = `${'a'.repeat(64)}.glb`;
const manifest: AssetManifest = {
  baseUrl: 'https://assets.example.com/',
  assets: { character: { file: FILE, bytes: 1, kind: 'model' } },
};

describe('리소스 주소', () => {
  it('배포본은 공개 주소 + 해시 이름이다', () => {
    expect(resolveAssetUrl(manifest, 'character', false)).toBe(`https://assets.example.com/${FILE}`);
  });

  it('개발 서버는 캐시 경로를 쓴다', () => {
    expect(resolveAssetUrl(manifest, 'character', true)).toBe(`/__assets/${FILE}`);
    expect(TOOL_SOURCE).toContain(`export const DEV_PREFIX = '${DEV_ASSET_PREFIX}';`);
  });

  it('리소스 이름 꼴이 도구와 같다', () => {
    expect(TOOL_SOURCE).toContain(`export const ID_PATTERN = /${ASSET_ID_PATTERN.source}/;`);
  });

  it('목록에 없는 이름이나 비어 있는 공개 주소는 알린다', () => {
    expect(() => resolveAssetUrl(manifest, 'missing', false)).toThrow(/missing/);
    expect(() => resolveAssetUrl(manifest, 'toString', false)).toThrow(/toString/);
    expect(() => resolveAssetUrl({ ...manifest, baseUrl: '' }, 'character', false)).toThrow(/baseUrl/);
  });
});
