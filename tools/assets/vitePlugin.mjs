// 개발 서버의 리소스 경로 (docs/tools/assets.md "개발 서버"). 배포본에는 들어가지 않는다.
//   GET    /__assets/<이름>.<확장자>      로컬 시험 자리 → 캐시 → R2에서 받아 캐시에 채워 내준다 (E6, 302로 넘기지 않아 같은 출처)
//   GET    /__assets/_status              로컬 시험 자리의 상태 (개발 화면 표시, 편집기 리소스 칸)
//   PUT    /__assets/_local/<이름>.<확장자> 편집기에서 바꾼 파일을 로컬 시험 자리에 쓴다
//   DELETE /__assets/_local/<이름>        로컬 파일을 지워 목록의 버전으로 돌아간다
//   POST   /__assets/_promote/<이름>      확정: 올리고 목록을 고친다 (작업 브랜치에서만)
// 로컬 시험 자리가 바뀌면 페이지를 다시 불러온다 (편집기가 쓴 것은 편집기가 알아서 알린다).
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { isLocalRequest } from '../tuning/save.mjs';
import { assetStatus, promoteAsset, storeVerified } from './cli.mjs';
import { branchSlug } from '../git/state.mjs';
import { useEnvProxy } from './proxy.mjs';
import { findLocal, findLocalFor, localDir, removeLocal, writeLocal } from './local.mjs';
import { DEV_PREFIX, FILE_TYPES, ID_PATTERN, MANIFEST_URL, contentTypeOf, extensionOf, isDraft, readManifest } from './manifest.mjs';
import { REPO_ROOT, assetBranch, assetHome, currentBranch } from './paths.mjs';

/** 편집기에서 받는 파일 한도 */
const MAX_UPLOAD = 200 * 1024 * 1024;
/** 편집기가 쓴 뒤 이 시간(ms) 안의 파일 변경은 다시 불러오지 않는다 */
const OWN_WRITE_MS = 2000;

const sendJson = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

const sendText = (res, status, text) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text);
};

function sendFile(req, res, path, cacheControl, source) {
  res.statusCode = 200;
  res.setHeader('Content-Type', contentTypeOf(path));
  res.setHeader('Content-Length', String(statSync(path).size));
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Asset-Source', source);
  if (req.method === 'HEAD') return res.end();
  createReadStream(path).pipe(res);
}

function readBytes(req, limit) {
  return new Promise((done, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) fail(new Error(`파일이 너무 큽니다 (${limit / 1024 / 1024}MB까지)`));
      else chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

/** `<이름>.<확장자>` → { id, ext }. 꼴이 아니면 null */
export function parseAssetPath(path) {
  const ext = extensionOf(path);
  if (!FILE_TYPES[ext]) return null;
  const id = path.slice(0, -(ext.length + 1));
  return ID_PATTERN.test(id) ? { id, ext } : null;
}

/**
 * 연결(connect) 미들웨어. 테스트는 리소스 폴더·목록·fetch·확정을 바꿔 넣는다.
 * onOwnWrite(path)는 편집기 요청으로 로컬 파일을 쓰거나 지우기 직전에 부른다.
 * branch가 있으면(작업 브랜치 서버) 그 브랜치 자리를 먼저 보고, 편집기가 쓰고 지우는 곳도 그 자리다 (M12).
 * 없으면(원래 폴더 main 서버) 공용 자리만 쓴다.
 */
export function createAssetMiddleware({
  home = assetHome(),
  manifestUrl = MANIFEST_URL,
  root = REPO_ROOT,
  branch = null,
  fetchImpl = (url) => fetch(url),
  promote = (id) => promoteAsset({ id, root, home, manifestUrl, branch }),
  status = () => assetStatus({ root, home, manifestUrl, branch }),
  onOwnWrite = () => {},
} = {}) {
  const inflight = new Map();

  /** 캐시에 없으면 R2 공개 주소에서 받아 해시를 확인하고 캐시에 넣는다 */
  function ensureCached(manifest, entry) {
    const path = join(home, entry.file);
    if (existsSync(path)) return Promise.resolve(path);
    if (!inflight.has(entry.file)) {
      const job = (async () => {
        if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
        const response = await fetchImpl(manifest.baseUrl + entry.file);
        if (!response.ok) throw new Error(`${manifest.baseUrl + entry.file}: ${response.status}`);
        storeVerified(home, entry, new Uint8Array(await response.arrayBuffer()));
        return path;
      })().finally(() => inflight.delete(entry.file));
      inflight.set(entry.file, job);
    }
    return inflight.get(entry.file);
  }

  async function serveAsset(req, res, rest) {
    const parsed = parseAssetPath(rest);
    if (!parsed) return sendText(res, 400, `리소스 경로 꼴이 아닙니다: ${rest} (/__assets/<이름>.<확장자>)`);
    const manifest = readManifest(manifestUrl);
    const entry = manifest.assets[parsed.id];
    if (!entry) return sendText(res, 404, `리소스 목록에 ${parsed.id}가 없습니다 (assets/manifest.json)`);
    const local = findLocalFor(home, parsed.id, branch);
    if (local) {
      if (FILE_TYPES[local.ext][0] !== entry.kind) {
        return sendText(res, 409, `${local.path}: 목록의 종류(${entry.kind})와 다른 파일입니다`);
      }
      return sendFile(req, res, local.path, 'no-store', local.spot === 'branch' ? 'local-branch' : 'local');
    }
    if (isDraft(entry)) return sendText(res, 404, `${parsed.id}는 초안인데 로컬 시험 자리에 파일이 없습니다 (${localDir(home)})`);
    const path = await ensureCached(manifest, entry);
    return sendFile(req, res, path, 'no-cache', 'cache');
  }

  async function api(req, res, rest) {
    if (rest === '_status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'GET만 받는다' });
      return sendJson(res, 200, { ...status(), branch: currentBranch(root) });
    }
    if (!isLocalRequest(req.headers)) return sendJson(res, 403, { error: '로컬 페이지의 요청만 받는다' });
    if (rest.startsWith('_local/')) {
      const target = rest.slice('_local/'.length);
      if (req.method === 'DELETE') {
        if (!ID_PATTERN.test(target)) return sendJson(res, 400, { error: `리소스 이름 꼴이 아닙니다: ${target}` });
        const local = findLocal(home, target, branch);
        if (local) onOwnWrite(local.path);
        return sendJson(res, 200, { id: target, removed: removeLocal(home, target, branch) });
      }
      if (req.method !== 'PUT') return sendJson(res, 405, { error: 'PUT·DELETE만 받는다' });
      const parsed = parseAssetPath(target);
      if (!parsed) return sendJson(res, 400, { error: `리소스 경로 꼴이 아닙니다: ${target}` });
      const entry = readManifest(manifestUrl).assets[parsed.id];
      if (!entry) return sendJson(res, 404, { error: `목록에 ${parsed.id}가 없습니다. 새 리소스는 npm run assets:draft로 초안을 만든다` });
      if (FILE_TYPES[parsed.ext][0] !== entry.kind) return sendJson(res, 400, { error: `${parsed.id}는 ${entry.kind}인데 ${parsed.ext} 파일입니다` });
      const bytes = await readBytes(req, MAX_UPLOAD);
      onOwnWrite(join(localDir(home, branch), ...parsed.id.split('/')) + `.${parsed.ext}`);
      const local = writeLocal(home, parsed.id, parsed.ext, bytes, branch);
      return sendJson(res, 200, { id: parsed.id, path: local.path, bytes: bytes.length });
    }
    if (rest.startsWith('_promote/')) {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST만 받는다' });
      const id = rest.slice('_promote/'.length);
      if (!ID_PATTERN.test(id)) return sendJson(res, 400, { error: `리소스 이름 꼴이 아닙니다: ${id}` });
      const result = await promote(id);
      return sendJson(res, 200, { id, file: result.entry.file, uploaded: result.uploaded });
    }
    return sendJson(res, 404, { error: `모르는 경로: ${rest}` });
  }

  return async (req, res, next) => {
    const path = decodeURIComponent((req.url ?? '').split('?')[0]);
    if (!path.startsWith(DEV_PREFIX)) return next();
    const rest = path.slice(DEV_PREFIX.length);
    try {
      if (rest.startsWith('_')) return await api(req, res, rest);
      return await serveAsset(req, res, rest);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return rest.startsWith('_') ? sendJson(res, 500, { error: message }) : sendText(res, 502, message);
    }
  };
}

const isInside = (file, dir) => {
  const rel = relative(dir, resolve(file));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

export function assetStore() {
  return {
    name: 'gameblog-asset-store',
    apply: 'serve',
    configureServer(server) {
      useEnvProxy(); // R2에서 받는 fetch가 HTTPS_PROXY를 따르게 한다 (proxy.mjs)
      const home = assetHome();
      const dir = localDir(home);
      const branch = assetBranch();
      const ownSpot = branch ? `@${branchSlug(branch)}` : null;
      mkdirSync(dir, { recursive: true });
      const ownWrites = new Map();
      server.middlewares.use(createAssetMiddleware({ home, branch, onOwnWrite: (path) => ownWrites.set(resolve(path), Date.now()) }));

      // 로컬 시험 자리를 사람·스크립트(assets:build)가 바꾸면 페이지를 다시 불러온다.
      server.watcher.add(dir);
      let timer = null;
      server.watcher.on('all', (event, file) => {
        // 폴더가 생기고 지워지는 것만으로는 리소스가 바뀌지 않는다 (편집기가 새 폴더에 쓸 때도 생긴다).
        if (event === 'addDir' || event === 'unlinkDir') return;
        if (!isInside(file, dir) || file.endsWith('.tmp')) return;
        // 다른 브랜치 자리가 바뀐 것은 이 서버의 화면과 상관없다.
        const spot = relative(dir, resolve(file)).split(/[\\/]/)[0];
        if (spot.startsWith('@') && spot !== ownSpot) return;
        const at = ownWrites.get(resolve(file));
        if (at !== undefined && Date.now() - at < OWN_WRITE_MS) return;
        clearTimeout(timer);
        timer = setTimeout(() => server.ws.send({ type: 'full-reload', path: '*' }), 200);
      });
    },
  };
}

