import { describe, expect, it } from 'vitest';
import { ASSET_ID_PATTERN, type AssetManifest, DEV_ASSET_PREFIX, assetExtension, resolveAssetUrl } from './assetUrl';
import { badgeText, type AssetStatusResponse } from './devBadge';

/** 개발 서버 플러그인(`tools/assets/`)이 쓰는 경로 */
const TOOL_SOURCE = Object.values(
  import.meta.glob<string>('../../../tools/assets/manifest.mjs', { query: '?raw', import: 'default', eager: true }),
)[0];

const FILE = `${'a'.repeat(64)}.glb`;
const manifest: AssetManifest = {
  baseUrl: 'https://assets.example.com/',
  assets: {
    character: { file: FILE, bytes: 1, kind: 'model' },
    'meadow/grass': { draft: true, kind: 'texture', ext: 'png' },
  },
};

describe('리소스 주소', () => {
  it('배포본은 공개 주소 + 해시 이름이다', () => {
    expect(resolveAssetUrl(manifest, 'character', false)).toBe(`https://assets.example.com/${FILE}`);
  });

  it('개발 서버는 이름으로 부른다 (로컬 시험 자리의 파일이 먼저 나온다)', () => {
    expect(resolveAssetUrl(manifest, 'character', true)).toBe('/__assets/character.glb');
    expect(resolveAssetUrl(manifest, 'meadow/grass', true)).toBe('/__assets/meadow/grass.png');
    expect(TOOL_SOURCE).toContain(`export const DEV_PREFIX = '${DEV_ASSET_PREFIX}';`);
  });

  it('초안은 개발 서버에서만 쓴다', () => {
    expect(() => resolveAssetUrl(manifest, 'meadow/grass', false)).toThrow(/초안/);
    expect(assetExtension(manifest.assets['meadow/grass'])).toBe('png');
    expect(assetExtension(manifest.assets.character)).toBe('glb');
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

describe('로컬 리소스 표시', () => {
  const status = (local: AssetStatusResponse['local']): AssetStatusResponse => ({ home: 'D:/x/.assets', branch: 'main', local, draftsWithoutFile: [] });

  it('병합까지 끝난 파일은 빼고 이름을 보여 준다', () => {
    expect(badgeText(status([]))).toBeNull();
    expect(badgeText(status([{ id: 'character', ext: 'glb', state: 'promoted', merged: true }]))).toBeNull();
    expect(
      badgeText(
        status([
          { id: 'character', ext: 'glb', state: 'changed', merged: false },
          { id: 'preview/meadow', ext: 'jpg', state: 'promoted', merged: false },
        ]),
      ),
    ).toBe('로컬 리소스 2: character, preview/meadow');
  });
});
