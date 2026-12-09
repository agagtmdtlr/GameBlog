import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findLocal, writeLocal } from './local.mjs';
import { formatManifest, sha256 } from './manifest.mjs';
import { createAssetMiddleware, parseAssetPath } from './vitePlugin.mjs';

/** fetch가 거절하는 포트 (https://fetch.spec.whatwg.org/#port-blocking 중 1024 이상) */
const FETCH_BAD_PORTS = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

const R2_BYTES = Buffer.from('from-r2');
const R2_FILE = `${sha256(R2_BYTES)}.glb`;
const servers = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

/** 임시 리소스 폴더·목록으로 미들웨어를 띄운다 */
async function start({ assets, fetchImpl, promote, branch = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gameblog-dev-'));
  const home = join(dir, '.assets');
  const manifestUrl = join(dir, 'manifest.json');
  writeFileSync(
    manifestUrl,
    formatManifest({
      version: 1,
      baseUrl: 'https://r2.example.com/',
      assets: assets ?? {
        character: { file: R2_FILE, bytes: R2_BYTES.length, kind: 'model' },
        grass: { draft: true, kind: 'texture', ext: 'png' },
      },
      sources: {},
    }),
  );
  const fetched = [];
  const middleware = createAssetMiddleware({
    home,
    manifestUrl,
    root: dir,
    branch,
    fetchImpl: fetchImpl ?? (async (url) => {
      fetched.push(url);
      return new Response(R2_BYTES);
    }),
    promote: promote ?? (async (id) => ({ entry: { file: `${id}-promoted` }, uploaded: true })),
    status: () => ({ home, local: [], pruned: [], draftsWithoutFile: [] }),
  });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.statusCode = 418;
    res.end('next');
  }));
  servers.push(server);
  // fetch가 막는 포트(WHATWG "bad port", 예: 6697·10080)를 받으면 다시 받는다
  for (;;) {
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    if (!FETCH_BAD_PORTS.has(server.address().port)) break;
    await new Promise((done) => server.close(done));
  }
  const base = `http://127.0.0.1:${server.address().port}`;
  return { home, fetched, get: (path, init) => fetch(base + path, init) };
}

describe('개발 서버의 /__assets/', () => {
  it('경로는 <이름>.<확장자>다', () => {
    expect(parseAssetPath('preview/meadow.jpg')).toEqual({ id: 'preview/meadow', ext: 'jpg' });
    expect(parseAssetPath('character.blend')).toBeNull();
    expect(parseAssetPath('Bad.png')).toBeNull();
  });

  it('작업 브랜치 서버는 브랜치 자리를 먼저 내주고, 편집기가 쓰는 곳도 브랜치 자리다 (M12)', async () => {
    const { get, home } = await start({ branch: 'feature/x' });
    writeLocal(home, 'character', 'glb', Buffer.from('common'));
    expect((await get('/__assets/character.glb')).headers.get('x-asset-source')).toBe('local');
    writeLocal(home, 'character', 'glb', Buffer.from('mine'), 'feature/x');
    writeLocal(home, 'character', 'glb', Buffer.from('theirs'), 'feature/y');
    const own = await get('/__assets/character.glb');
    expect(own.headers.get('x-asset-source')).toBe('local-branch');
    expect(Buffer.from(await own.arrayBuffer()).toString()).toBe('mine');
    await get('/__assets/_local/grass.png', { method: 'PUT', body: 'grass' });
    expect(findLocal(home, 'grass', 'feature/x')).not.toBeNull();
    expect(findLocal(home, 'grass')).toBeNull();
    await get('/__assets/_local/character', { method: 'DELETE' });
    expect(findLocal(home, 'character', 'feature/x')).toBeNull();
    expect(findLocal(home, 'character')).not.toBeNull();
  });

  it('다른 경로는 넘긴다', async () => {
    const { get } = await start();
    expect((await get('/src/main.ts')).status).toBe(418);
  });

  it('R2에서 한 번 받아 해시를 확인하고 캐시에 넣는다 (같은 출처로 내준다)', async () => {
    const { get, home, fetched } = await start();
    const first = await get('/__assets/character.glb');
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('model/gltf-binary');
    expect(first.headers.get('x-asset-source')).toBe('cache');
    expect(Buffer.from(await first.arrayBuffer())).toEqual(R2_BYTES);
    expect(readFileSync(join(home, R2_FILE))).toEqual(R2_BYTES);
    await get('/__assets/character.glb');
    expect(fetched).toEqual([`https://r2.example.com/${R2_FILE}`]);
  });

  it('받은 내용의 해시가 다르면 캐시에 넣지 않는다', async () => {
    const { get, home } = await start({ fetchImpl: async () => new Response('tampered') });
    expect((await get('/__assets/character.glb')).status).toBe(502);
    expect(existsSync(join(home, R2_FILE))).toBe(false);
  });

  it('로컬 시험 자리의 파일을 먼저 내준다 (확장자가 달라도 종류가 같으면)', async () => {
    const { get, home, fetched } = await start();
    writeLocal(home, 'character', 'gltf', Buffer.from('{"asset":{}}'));
    const response = await get('/__assets/character.glb');
    expect(response.headers.get('x-asset-source')).toBe('local');
    expect(response.headers.get('content-type')).toBe('model/gltf+json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('{"asset":{}}');
    expect(fetched).toEqual([]);
  });

  it('종류가 다른 로컬 파일, 목록에 없는 이름, 로컬 파일 없는 초안은 알린다', async () => {
    const { get, home } = await start();
    writeLocal(home, 'character', 'png', Buffer.from('x'));
    expect((await get('/__assets/character.glb')).status).toBe(409);
    expect((await get('/__assets/missing.png')).status).toBe(404);
    expect((await get('/__assets/grass.png')).status).toBe(404);
    writeLocal(home, 'grass', 'png', Buffer.from('draft'));
    expect(await (await get('/__assets/grass.png')).text()).toBe('draft');
  });

  it('편집기가 로컬 파일을 쓰고 지우고 확정한다', async () => {
    const { get, home } = await start();
    const put = await get('/__assets/_local/character.glb', { method: 'PUT', body: 'edited' });
    expect(put.status).toBe(200);
    expect(readFileSync(findLocal(home, 'character').path, 'utf8')).toBe('edited');
    expect((await get('/__assets/_local/character.png', { method: 'PUT', body: 'x' })).status).toBe(400);
    expect((await get('/__assets/_local/missing.png', { method: 'PUT', body: 'x' })).status).toBe(404);
    const promoted = await get('/__assets/_promote/character', { method: 'POST' });
    expect(await promoted.json()).toEqual({ id: 'character', file: 'character-promoted', uploaded: true });
    expect(await (await get('/__assets/_local/character', { method: 'DELETE' })).json()).toEqual({ id: 'character', removed: true });
    expect(findLocal(home, 'character')).toBeNull();
    expect((await get('/__assets/_status')).status).toBe(200);
  });

  it('다른 사이트에서 온 쓰기 요청은 받지 않는다', async () => {
    const { get } = await start();
    const response = await get('/__assets/_local/character.glb', { method: 'PUT', body: 'x', headers: { 'Sec-Fetch-Site': 'cross-site' } });
    expect(response.status).toBe(403);
  });

  it('확정이 실패하면 이유를 돌려준다', async () => {
    const { get } = await start({ promote: async () => { throw new Error('main에서는 리소스 목록을 바꾸지 않습니다'); } });
    const response = await get('/__assets/_promote/character', { method: 'POST' });
    expect(response.status).toBe(500);
    expect((await response.json()).error).toMatch(/main/);
  });
});
