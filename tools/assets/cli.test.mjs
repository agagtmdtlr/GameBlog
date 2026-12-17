import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assetStatus, branchAssetsPending, draftAsset, mainManifest, promoteAsset, pruneBranchAssets } from './cli.mjs';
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
    // 공용 자리의 파일을 확정하면 그 브랜치 자리로 옮겨, 병합까지 남기되 다른 브랜치 서버에는 안 보이게 한다 (M12).
    expect(result.spot).toBe('common');
    expect(findLocal(ws.home, 'character')).toBeNull();
    expect(findLocal(ws.home, 'character', 'feature/x')).not.toBeNull();
    expect(existsSync(join(ws.home, file))).toBe(true);
  });

  it('브랜치 자리: 브랜치 자리의 파일을 공용 자리보다 먼저 확정하고, 다른 브랜치 자리는 보지 않는다', async () => {
    const ws = workspace('feature/x');
    writeLocal(ws.home, 'character', 'glb', Buffer.from('common'));
    writeLocal(ws.home, 'character', 'glb', Buffer.from('mine'), 'feature/x');
    writeLocal(ws.home, 'other', 'png', Buffer.from('theirs'), 'feature/y');
    const result = await promoteAsset({ id: 'character', ...ws });
    expect(result.spot).toBe('branch');
    expect(result.entry.file).toBe(`${sha256(Buffer.from('mine'))}.glb`);
    expect(findLocal(ws.home, 'character')).not.toBeNull();
    await expect(promoteAsset({ id: 'other', ...ws })).rejects.toThrow(/로컬 시험 자리/);
    const status = assetStatus({ ...ws, main: null });
    expect(status.local.map((item) => [item.spot, item.id])).toEqual([['branch', 'character'], ['common', 'character']]);
    expect(status.otherSpots).toEqual([{ slug: 'feature--y', count: 1 }]);
  });

  it('상태: 리소스가 아닌 파일도 보여 준다', () => {
    const ws = workspace('feature/x');
    mkdirSync(join(ws.home, 'local', 'earphone', 'source'), { recursive: true });
    writeFileSync(join(ws.home, 'local', 'earphone', 'source', 'WiredEarphone.blend'), 'x');
    writeFileSync(join(ws.home, 'local', 'earphone', 'copyright.txt'), 'x');
    expect(assetStatus({ ...ws, main: null }).unknown).toEqual(['earphone/copyright.txt', 'earphone/source/WiredEarphone.blend']);
  });

  it('확정 안 한 브랜치 자리 파일과, 병합 뒤 브랜치 자리 치우기', async () => {
    const ws = workspace('feature/x');
    writeLocal(ws.home, 'character', 'glb', Buffer.from('legs'), 'feature/x');
    writeLocal(ws.home, 'wip', 'png', Buffer.from('wip'), 'feature/x');
    expect(branchAssetsPending({ ...ws, branch: 'feature/x' })).toEqual(['character.glb', 'wip.png']);
    const { entry } = await promoteAsset({ id: 'character', ...ws });
    expect(branchAssetsPending({ ...ws, branch: 'feature/x' })).toEqual(['wip.png']);
    expect(pruneBranchAssets({ ...ws, branch: 'feature/x', main: { assets: { character: entry } } })).toEqual(['wip.png']);
    expect(findLocal(ws.home, 'character', 'feature/x')).toBeNull();
    expect(findLocal(ws.home, 'wip', 'feature/x')).not.toBeNull();
  });

  it('병합된 것은 받아 둔 origin/main의 목록으로 본다: 원래 폴더 main이 뒤처져 있어도 확정한 파일을 치운다', () => {
    const { root } = workspace('main');
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: root, encoding: 'utf8' }).trim();
    const save = (bytes) => {
      mkdirSync(join(root, 'assets'), { recursive: true });
      writeFileSync(join(root, 'assets/manifest.json'), formatManifest({ version: 1, baseUrl: 'https://r2.example.com/', assets: { character: { ...OLD, bytes } }, sources: {} }));
      git('add', '--', 'assets/manifest.json');
      git('commit', '-q', '-m', `bytes ${bytes}`);
    };
    save(1);
    const old = git('rev-parse', 'HEAD');
    expect(mainManifest(root).assets.character.bytes).toBe(1);
    save(2);
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('reset', '-q', '--hard', old);
    expect(mainManifest(root).assets.character.bytes).toBe(2);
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
    expect(readFileSync(findLocal(ws.home, 'meadow/grass', 'feature/x').path, 'utf8')).toBe('grass');
    expect(assetStatus({ ...ws, main: null }).local).toMatchObject([{ id: 'meadow/grass', state: 'draft', spot: 'branch' }]);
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
    expect(status.pruned).toEqual(['@feature--x/character']);
    expect(status.local.map((item) => [item.id, item.state])).toEqual([['other', 'unlisted']]);
    expect(findLocal(ws.home, 'character', 'feature/x')).toBeNull();
  });
});
