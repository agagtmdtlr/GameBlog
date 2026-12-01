import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assetStatus, draftAsset, promoteAsset } from './cli.mjs';
import { findLocal, writeLocal } from './local.mjs';
import { formatManifest, readManifest, sha256 } from './manifest.mjs';

const OLD = { file: `${'0'.repeat(64)}.glb`, bytes: 1, kind: 'model' };

/** 브랜치 하나짜리 임시 git 저장소와 목록, 리소스 폴더 */
function workspace(branch) {
  const root = mkdtempSync(join(tmpdir(), 'gameblog-cli-'));
  execFileSync('git', ['init', '-q', '-b', branch], { cwd: root });
  const manifestUrl = join(root, 'manifest.json');
  writeFileSync(manifestUrl, formatManifest({ version: 1, baseUrl: 'https://r2.example.com/', assets: { character: OLD }, sources: {} }));
  const uploads = [];
  const storage = {
    bucket: () => 'gameblog-assets',
    r2: {
      exists: async () => false,
      put: async (bucket, key, bytes, headers) => uploads.push({ bucket, key, bytes: Buffer.from(bytes), headers }),
    },
  };
  return { root, home: join(root, '.assets'), manifestUrl, uploads, storage };
}

// git을 여러 번 띄우므로 전체 테스트가 함께 돌 때 기본 5초를 넘을 수 있다.
describe('리소스 명령', { timeout: 30_000 }, () => {
  it('확정: 로컬 파일을 올리고 목록을 고치고, 로컬 파일은 병합까지 남긴다', async () => {
    const ws = workspace('feature/x');
    writeLocal(ws.home, 'character', 'glb', Buffer.from('legs'));
    const result = await promoteAsset({ id: 'character', ...ws });
    const file = `${sha256(Buffer.from('legs'))}.glb`;
    expect(result.entry).toEqual({ file, bytes: 4, kind: 'model' });
    expect(ws.uploads).toHaveLength(1);
    expect(ws.uploads[0]).toMatchObject({ bucket: 'gameblog-assets', key: file });
    expect(ws.uploads[0].headers['Cache-Control']).toContain('immutable');
    expect(readManifest(ws.manifestUrl).assets.character.file).toBe(file);
    expect(findLocal(ws.home, 'character')).not.toBeNull();
    expect(existsSync(join(ws.home, file))).toBe(true);
  });

  it('main에서는 확정·초안을 거절한다 (원래 폴더의 목록이 커밋 안 된 채 바뀌지 않게)', async () => {
    const ws = workspace('main');
    writeLocal(ws.home, 'character', 'glb', Buffer.from('legs'));
    await expect(promoteAsset({ id: 'character', ...ws })).rejects.toThrow(/main/);
    const file = join(ws.root, 'grass.png');
    writeFileSync(file, 'grass');
    expect(() => draftAsset({ id: 'grass', path: file, ...ws })).toThrow(/main/);
    expect(ws.uploads).toEqual([]);
    expect(readManifest(ws.manifestUrl).assets.character).toEqual(OLD);
  });

  it('로컬 파일이 없거나 종류가 다르면 확정하지 않는다', async () => {
    const ws = workspace('feature/x');
    await expect(promoteAsset({ id: 'character', ...ws })).rejects.toThrow(/로컬 시험 자리/);
    writeLocal(ws.home, 'character', 'png', Buffer.from('x'));
    await expect(promoteAsset({ id: 'character', ...ws })).rejects.toThrow(/종류/);
  });

  it('초안: 로컬 자리에 넣고 목록에 초안을 만든다. 확정하면 보통 항목이 된다', async () => {
    const ws = workspace('feature/x');
    const file = join(ws.root, 'grass.png');
    writeFileSync(file, 'grass');
    expect(draftAsset({ id: 'meadow/grass', path: file, ...ws }).created).toBe(true);
    expect(readManifest(ws.manifestUrl).assets['meadow/grass']).toEqual({ draft: true, kind: 'texture', ext: 'png' });
    expect(readFileSync(findLocal(ws.home, 'meadow/grass').path, 'utf8')).toBe('grass');
    expect(assetStatus({ ...ws, main: null }).local).toMatchObject([{ id: 'meadow/grass', state: 'draft' }]);
    await promoteAsset({ id: 'meadow/grass', ...ws });
    expect(readManifest(ws.manifestUrl).assets['meadow/grass'].draft).toBeUndefined();
  });

  it('상태와 --prune: main 목록과 같아진(병합된) 로컬 파일만 지운다', async () => {
    const ws = workspace('feature/x');
    writeLocal(ws.home, 'character', 'glb', Buffer.from('legs'));
    writeLocal(ws.home, 'other', 'png', Buffer.from('wip'));
    const { entry } = await promoteAsset({ id: 'character', ...ws });
    const main = { assets: { character: entry } };
    const status = assetStatus({ ...ws, main, prune: true });
    expect(status.pruned).toEqual(['character']);
    expect(status.local.map((item) => [item.id, item.state])).toEqual([['other', 'unlisted']]);
    expect(findLocal(ws.home, 'character')).toBeNull();
  });
});
