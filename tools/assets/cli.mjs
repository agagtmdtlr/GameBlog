// 리소스 명령: npm run assets:<명령>. 사용법은 assets/README.md, 구조는 docs/tools/assets.md에 있다.
// 리소스 폴더(.assets/: 캐시, 로컬 시험 자리 local/, 꺼낸 원본 sources/)는 원래 저장소 폴더의 것 하나를 함께 쓴다 (paths.mjs).
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildAsset, watchAsset } from './builders.mjs';
import { collectReferences, gcCandidates } from './gc.mjs';
import { branchSpots, findLocalFor, listLocal, listUnknown, localDir, localState, moveLocal, removeEmptySpot, removeLocal, writeLocal } from './local.mjs';
import {
  ID_PATTERN, IMMUTABLE_CACHE, MANIFEST_URL, assetEntry, contentTypeOf, draftEntry, draftIds, extensionOf, isDraft,
  readManifest, sha256, sourceEntry, validateManifest, writeManifest,
} from './manifest.mjs';
import { REPO_ROOT, assertWorkBranch, assetBranch, assetHome, git } from './paths.mjs';
import { branchSlug } from '../git/state.mjs';
import { createR2, r2Config } from './r2.mjs';

/** check가 CORS를 확인할 때 쓰는 출처 (배포 페이지) */
const PAGE_ORIGIN = 'https://agagtmdtlr.github.io';

const sectionOf = (source) => (source ? 'sources' : 'assets');
const cachePath = (home, file) => join(home, file);

/** R2 연결 (키가 필요할 때만 연다). 테스트는 흉내 낸 것을 넘긴다 */
export function openStorage() {
  const config = r2Config();
  const r2 = createR2(config);
  return {
    r2,
    bucket(source) {
      if (!source) return config.bucket;
      if (!config.sourceBucket) throw new Error('키 파일에 R2_SOURCE_BUCKET(원본 파일 버킷)이 없습니다');
      return config.sourceBucket;
    },
  };
}

/** 공개 리소스는 오래 캐시하고, 원본은 내려받을 때 원래 이름이 되게 한다. */
function uploadHeaders(entry, source) {
  return source
    ? { 'Content-Type': contentTypeOf(entry.file), 'Content-Disposition': `attachment; filename="${entry.name}"` }
    : { 'Content-Type': contentTypeOf(entry.file), 'Cache-Control': IMMUTABLE_CACHE };
}

/** 캐시의 파일을 올린다. 같은 해시 이름이 이미 있으면 올리지 않는다 (내용이 같다). 올렸으면 true */
async function upload(storage, home, entry, source) {
  const bucket = storage.bucket(source);
  if (await storage.r2.exists(bucket, entry.file)) return false;
  await storage.r2.put(bucket, entry.file, readFileSync(cachePath(home, entry.file)), uploadHeaders(entry, source));
  return true;
}

/** 파일을 캐시에 넣고 올린 뒤 목록에 적는다. add와 promote가 함께 쓴다 */
async function storeAndList({ id, path, source, home, manifestUrl, storage }) {
  const bytes = readFileSync(path);
  const entry = source ? sourceEntry(bytes, path) : assetEntry(bytes, path);
  mkdirSync(home, { recursive: true });
  copyFileSync(path, cachePath(home, entry.file));
  const uploaded = await upload(storage, home, entry, source);
  const manifest = readManifest(manifestUrl);
  const previous = manifest[sectionOf(source)][id];
  manifest[sectionOf(source)][id] = entry;
  writeManifest(manifest, manifestUrl);
  return { entry, uploaded, previous };
}

const describe = (section, id, { entry, uploaded, previous }) =>
  `${section}.${id} → ${entry.file} (${entry.bytes} B)${uploaded ? ', 올림' : ', 이미 있음'}${previous?.file && previous.file !== entry.file ? `, 이전 ${previous.file}` : ''}${isDraft(previous) ? ', 초안 확정' : ''}`;

function checkId(id) {
  if (!ID_PATTERN.test(id ?? '')) throw new Error(`${id}: 이름은 영문 소문자·숫자·-·/만 씁니다 (예: character, preview/meadow)`);
}

/** 파일을 바로 올리고 목록에 적는다 (로컬 시험 없이) */
export async function addAsset({ id, path, source = false, root = REPO_ROOT, home = assetHome(), manifestUrl = MANIFEST_URL, storage }) {
  if (!id || !path) throw new Error('사용법: npm run assets:add -- <이름> <파일> [--source]');
  checkId(id);
  assertWorkBranch(root);
  return storeAndList({ id, path, source, home, manifestUrl, storage: storage ?? openStorage() });
}

/**
 * 로컬 시험 자리의 파일을 확정한다: 올리고 목록을 고친다. 브랜치 자리 → 공용 자리 차례로 찾는다 (M12).
 * 공용 자리의 파일을 확정하면 그 브랜치 자리로 옮겨 다른 브랜치 서버에 안 보이게 한다. 병합 뒤 land(또는 status --prune)가 지운다 (E3)
 */
export async function promoteAsset({ id, root = REPO_ROOT, home = assetHome(), manifestUrl = MANIFEST_URL, storage, branch = assetBranch({ root }) }) {
  checkId(id);
  assertWorkBranch(root);
  const local = findLocalFor(home, id, branch);
  if (!local) throw new Error(`로컬 시험 자리에 ${id}가 없습니다 (${branch ? `${localDir(home, branch)}, ` : ''}${localDir(home)})`);
  const manifest = readManifest(manifestUrl);
  const current = manifest.assets[id];
  if (current && current.kind !== assetEntry(Buffer.alloc(0), local.path).kind) {
    throw new Error(`${id}: 목록의 종류(${current.kind})와 로컬 파일(${local.ext})이 다릅니다`);
  }
  const result = await storeAndList({ id, path: local.path, source: false, home, manifestUrl, storage: storage ?? openStorage() });
  const moved = local.spot === 'common' && branch ? moveLocal(home, id, branch) : null;
  return { ...result, spot: local.spot, moved: moved?.path ?? null };
}

/** 새 리소스의 초안: 파일을 이 브랜치의 로컬 시험 자리에 넣고, 목록에 없으면 초안 항목을 만든다 (올리지 않는다) */
export function draftAsset({ id, path, root = REPO_ROOT, home = assetHome(), manifestUrl = MANIFEST_URL, branch = assetBranch({ root }) }) {
  if (!id || !path) throw new Error('사용법: npm run assets:draft -- <이름> <파일>');
  checkId(id);
  assertWorkBranch(root);
  const draft = draftEntry(path);
  const manifest = readManifest(manifestUrl);
  const current = manifest.assets[id];
  if (current && current.kind !== draft.kind) throw new Error(`${id}: 목록의 종류(${current.kind})와 파일(${draft.ext})이 다릅니다`);
  const local = writeLocal(home, id, draft.ext, readFileSync(path), branch);
  if (!current) {
    manifest.assets[id] = draft;
    writeManifest(manifest, manifestUrl);
  }
  return { local, created: !current };
}

/** main의 목록 (병합된 것과 비교할 때). 원래 폴더 main은 뒤처져 있을 수 있어 받아 둔 origin/main을 먼저 본다 (M23). 못 읽으면 null */
export function mainManifest(root = REPO_ROOT) {
  for (const ref of ['origin/main', 'main']) {
    try {
      return validateManifest(JSON.parse(git(['show', `${ref}:assets/manifest.json`], root)));
    } catch {
      // 다음 것을 본다 (원격이 없는 저장소)
    }
  }
  return null;
}

/**
 * 로컬 시험 자리의 상태: 이 브랜치 자리(spot 'branch')와 공용 자리(spot 'common')의 파일, 다른 브랜치 자리, 리소스가 아닌 파일.
 * prune이면 main 목록과 같아진(병합된) 로컬 파일을 이 브랜치 자리와 공용 자리에서 지운다.
 */
export function assetStatus({ prune = false, root = REPO_ROOT, home = assetHome(), manifestUrl = MANIFEST_URL, main = mainManifest(root), branch = assetBranch({ root }) } = {}) {
  const manifest = readManifest(manifestUrl);
  const spots = branch ? [['branch', branch], ['common', null]] : [['common', null]];
  const local = spots.flatMap(([spot, owner]) =>
    listLocal(home, owner).map((item) => ({ ...item, spot, ...localState(item, manifest.assets[item.id], main?.assets[item.id]) })),
  );
  const pruned = [];
  if (prune) {
    for (const item of local) {
      if (item.merged && removeLocal(home, item.id, item.spot === 'branch' ? branch : null)) pruned.push(`${item.spot === 'branch' ? `@${branchSlug(branch)}/` : ''}${item.id}`);
    }
    if (branch) removeEmptySpot(home, branch);
  }
  const localIds = new Set(local.map((item) => item.id));
  const own = branch ? branchSlug(branch) : null;
  return {
    home,
    branch,
    local: local.filter((item) => !pruned.includes(`${item.spot === 'branch' ? `@${branchSlug(branch)}/` : ''}${item.id}`)),
    pruned,
    draftsWithoutFile: draftIds(manifest).filter((id) => !localIds.has(id)),
    otherSpots: branchSpots(home).filter((spot) => spot.slug !== own),
    unknown: listUnknown(home),
  };
}

/** 이 브랜치 자리에서 확정 안 한 파일 (task:check가 막는다): ['<이름>.<확장자>', ...] */
export function branchAssetsPending({ root = REPO_ROOT, home = assetHome(), manifestUrl = MANIFEST_URL, branch = assetBranch({ root }) } = {}) {
  if (!branch) return [];
  const manifest = readManifest(manifestUrl);
  return listLocal(home, branch)
    .filter((item) => {
      const { state } = localState(item, manifest.assets[item.id], null);
      return state !== 'promoted';
    })
    .map((item) => `${item.id}.${item.ext}`);
}

/** 병합이 끝난 브랜치 자리를 치운다 (task:pr 정리·drop). main 목록과 같은 파일만 지우고, 남은 파일 이름을 돌려준다 */
export function pruneBranchAssets({ root = REPO_ROOT, home = assetHome(), branch, main = mainManifest(root) } = {}) {
  if (!branch || !existsSync(localDir(home, branch))) return [];
  const left = [];
  for (const item of listLocal(home, branch)) {
    const { merged } = localState(item, null, main?.assets[item.id]);
    if (merged) removeLocal(home, item.id, branch);
    else left.push(`${item.id}.${item.ext}`);
  }
  removeEmptySpot(home, branch);
  return left;
}

const STATE_TEXT = {
  unlisted: '목록에 없음 (assets:draft로 초안을 만든다)',
  draft: '초안 (확정해야 병합된다)',
  changed: '고치는 중 (확정 안 함)',
  promoted: '확정함 (병합 전)',
};

function printStatus(status) {
  console.log(`로컬 시험 자리: ${localDir(status.home)}${status.branch ? ` (이 브랜치 자리: ${localDir(status.home, status.branch)})` : ''}`);
  for (const id of status.pruned) console.log(`  지움 ${id} (main에 병합됨)`);
  if (status.local.length === 0 && status.pruned.length === 0) console.log('  비어 있음');
  for (const item of status.local) {
    const spot = item.spot === 'branch' ? '[브랜치]' : '[공용]';
    console.log(`  ${spot} ${item.id}.${item.ext}  ${item.merged ? '병합됨 (--prune으로 지운다)' : STATE_TEXT[item.state]}`);
  }
  for (const id of status.draftsWithoutFile) console.warn(`  ${id}: 초안인데 로컬 파일이 없습니다`);
  for (const spot of status.otherSpots) console.log(`  다른 브랜치 자리 @${spot.slug}: ${spot.count}개`);
  for (const path of status.unknown) console.warn(`  리소스가 아닌 파일 (누가 두었는지 보고 옮기거나 지운다): ${path}`);
}

async function push() {
  const manifest = readManifest();
  const home = assetHome();
  const storage = openStorage();
  let count = 0;
  for (const source of [false, true]) {
    const entries = Object.entries(manifest[sectionOf(source)]).filter(([, entry]) => !isDraft(entry));
    for (const [id, entry] of entries) {
      if (!existsSync(cachePath(home, entry.file))) {
        console.warn(`${id}: ${home}에 ${entry.file}가 없어 건너뜀`);
        continue;
      }
      if (await upload(storage, home, entry, source)) {
        console.log(`${id} → ${storage.bucket(source)}/${entry.file} 올림`);
        count++;
      }
    }
  }
  console.log(`올린 파일 ${count}개`);
}

/** 받은 바이트가 목록의 해시와 같은지 확인하고 캐시에 쓴다. */
export function storeVerified(home, entry, bytes) {
  if (`${sha256(bytes)}.${extensionOf(entry.file)}` !== entry.file) throw new Error(`${entry.file}: 받은 내용의 해시가 다릅니다`);
  mkdirSync(home, { recursive: true });
  // 다 쓴 뒤 이름을 바꿔, 개발 서버가 반쯤 쓴 파일을 내주지 않게 한다.
  const temp = `${cachePath(home, entry.file)}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, cachePath(home, entry.file));
}

/** 원본을 편집할 수 있게 원래 이름으로 꺼내 두는 곳: .assets/sources/<이름>/<원래 파일 이름> */
export const sourceCopyPath = (home, id, entry) => join(home, 'sources', ...id.split('/'), entry.name);

async function pull(source) {
  const manifest = readManifest();
  const home = assetHome();
  const entries = Object.entries(manifest[sectionOf(source)]).filter(([, entry]) => !isDraft(entry));
  const missing = entries.filter(([, entry]) => !existsSync(cachePath(home, entry.file)));

  if (source) {
    // 원본은 공개 주소가 없어 키로 받는다.
    if (missing.length > 0) {
      const storage = openStorage();
      for (const [, entry] of missing) storeVerified(home, entry, await storage.r2.get(storage.bucket(true), entry.file));
    }
    for (const [id, entry] of entries) {
      const copy = sourceCopyPath(home, id, entry);
      mkdirSync(join(copy, '..'), { recursive: true });
      copyFileSync(cachePath(home, entry.file), copy);
      console.log(`${id} → ${copy}`);
    }
    return;
  }
  if (missing.length === 0) return console.log('받을 파일이 없습니다');
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  for (const [id, entry] of missing) {
    const response = await fetch(manifest.baseUrl + entry.file);
    if (!response.ok) throw new Error(`${id}: ${response.status} ${response.statusText}`);
    storeVerified(home, entry, new Uint8Array(await response.arrayBuffer()));
    console.log(`${id} → ${cachePath(home, entry.file)}`);
  }
}

async function check() {
  const manifest = readManifest();
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  const problems = draftIds(manifest).map((id) => `${id}: 초안입니다. npm run assets:promote -- ${id}로 확정합니다`);
  for (const [id, entry] of Object.entries(manifest.assets)) {
    if (isDraft(entry)) continue;
    const response = await fetch(manifest.baseUrl + entry.file, { method: 'HEAD', headers: { Origin: PAGE_ORIGIN } });
    const header = (name) => response.headers.get(name) ?? '';
    if (!response.ok) {
      problems.push(`${id}: ${response.status}`);
      continue;
    }
    if (header('content-length') && Number(header('content-length')) !== entry.bytes) problems.push(`${id}: 크기가 목록과 다릅니다`);
    if (!['*', PAGE_ORIGIN].includes(header('access-control-allow-origin'))) problems.push(`${id}: CORS 허용 헤더가 없습니다 (버킷 CORS 정책)`);
    if (!header('cache-control').includes('immutable')) problems.push(`${id}: Cache-Control에 immutable이 없습니다`);
    if (header('content-type') !== contentTypeOf(entry.file)) problems.push(`${id}: Content-Type이 ${header('content-type')}입니다`);
  }
  if (problems.length > 0) throw new Error(`확인 실패:\n- ${problems.join('\n- ')}`);
  console.log(`리소스 ${Object.keys(manifest.assets).length}개 확인`);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;

/** 어떤 커밋·워크트리의 목록도 가리키지 않고 오래된 버킷 파일을 지운다. --yes 없이는 보여 주기만 한다 (E5) */
async function gc({ days, yes }) {
  try {
    git(['fetch', '--quiet', 'origin']);
  } catch {
    console.warn('git fetch에 실패했습니다. 이 PC가 아는 브랜치만 봅니다');
  }
  const referenced = collectReferences(REPO_ROOT);
  const storage = openStorage();
  const now = Date.now();
  let total = 0;
  for (const source of [false, true]) {
    let bucket;
    try {
      bucket = storage.bucket(source);
    } catch (error) {
      console.warn(error.message);
      continue;
    }
    const candidates = gcCandidates(await storage.r2.list(bucket), referenced, { now, maxAgeMs: days * DAY_MS });
    const size = candidates.reduce((sum, object) => sum + object.size, 0);
    total += size;
    console.log(`${bucket}: 지울 파일 ${candidates.length}개 (${kb(size)})`);
    for (const object of candidates) {
      console.log(`  ${object.key}  ${kb(object.size)}  ${new Date(object.lastModified).toISOString().slice(0, 10)}`);
      if (yes) await storage.r2.remove(bucket, object.key);
    }
  }
  console.log(yes ? `지움 (${kb(total)})` : `지우려면 npm run assets:gc -- --yes (가리키는 커밋이 없고 ${days}일 지난 파일만)`);
}

async function main(argv) {
  const flag = (name) => argv.includes(name);
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : fallback;
  };
  const args = argv.filter((arg, index) => !arg.startsWith('--') && argv[index - 1] !== '--days');
  const [command, ...rest] = args;
  switch (command) {
    case 'add': {
      const source = flag('--source');
      return console.log(describe(sectionOf(source), rest[0], await addAsset({ id: rest[0], path: rest[1] && resolve(rest[1]), source })));
    }
    case 'promote': {
      const ids = flag('--all') ? assetStatus().local.filter((item) => item.state === 'changed' || item.state === 'draft').map((item) => item.id) : rest;
      if (ids.length === 0) throw new Error('사용법: npm run assets:promote -- <이름> [이름...] | --all');
      for (const id of ids) console.log(describe('assets', id, await promoteAsset({ id })));
      return console.log('바뀐 assets/manifest.json을 커밋합니다. 로컬 파일은 병합 뒤 npm run task:pr의 정리가 브랜치 자리에서 지웁니다 (공용 자리는 npm run assets:status -- --prune)');
    }
    case 'draft': {
      const { local, created } = draftAsset({ id: rest[0], path: rest[1] && resolve(rest[1]) });
      return console.log(`${local.path}${created ? `에 넣고 목록에 초안 ${rest[0]}을 만들었습니다` : '에 넣었습니다 (이미 목록에 있는 리소스)'}. 확정: npm run assets:promote -- ${rest[0]}`);
    }
    case 'status': return printStatus(assetStatus({ prune: flag('--prune') }));
    case 'push': return push();
    case 'pull': return pull(flag('--source'));
    case 'check': return check();
    case 'gc': return gc({ days: Number(option('--days', '30')), yes: flag('--yes') });
    case 'build': return buildAsset(rest[0]);
    case 'watch': return watchAsset(rest[0]);
    default:
      throw new Error('명령: add <이름> <파일> [--source] | draft <이름> <파일> | promote <이름>|--all | status [--prune] | push | pull [--source] | check | gc [--days 30] [--yes] | build <이름> | watch <이름>');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
