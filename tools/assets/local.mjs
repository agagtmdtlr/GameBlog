// 로컬 시험 자리 (docs/plans/assetEditing.md "①", docs/analysis/gitFlow.md M12).
//   .assets/local/<리소스 이름>.<확장자>             공용 자리: 사람이 내보내는 곳 (docs/rules/assets.md의 D:\AgentD\GameBlog\.assets\local\)
//   .assets/local/@<브랜치>/<리소스 이름>.<확장자>   브랜치 자리: 그 브랜치의 명령·개발 서버·편집기가 쓰는 곳
// 개발 서버는 브랜치 자리 → 공용 자리 → 캐시 → R2 차례로 찾는다. 두 세션이 같은 리소스를 고쳐도 서로 덮어쓰지 않는다.
// 고치는 동안에는 올리지 않고, 확정(assets:promote)할 때 한 번만 올린다.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { branchSlug } from '../git/state.mjs';
import { FILE_TYPES, ID_PATTERN, extensionOf, sha256 } from './manifest.mjs';

/** 자리 폴더. branch가 없으면 공용 자리 */
export const localDir = (home, branch = null) => (branch ? join(home, 'local', `@${branchSlug(branch)}`) : join(home, 'local'));

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** 자리 하나의 리소스 파일들: [{ id, ext, path }]. 리소스 이름 꼴이 아니거나 모르는 확장자는 건너뛴다. 공용 자리는 브랜치 자리(@…)를 빼고 본다 */
export function listLocal(home, branch = null) {
  const base = localDir(home, branch);
  const found = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        if (!(dir === base && item.name.startsWith('@'))) walk(path);
        continue;
      }
      const ext = extensionOf(item.name);
      if (!FILE_TYPES[ext] || item.name.startsWith('.')) continue;
      const id = relative(base, path).split(sep).join('/').slice(0, -(ext.length + 1));
      if (ID_PATTERN.test(id)) found.push({ id, ext, path });
    }
  };
  walk(base);
  return found.sort(byId);
}

/** 리소스 파일이 아닌 것(리소스 이름 꼴이 아니거나 모르는 확장자): 모든 자리에서, local/ 기준 경로 */
export function listUnknown(home) {
  const base = localDir(home);
  const unknown = [];
  const walk = (dir, spotBase) => {
    if (!existsSync(dir)) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        walk(path, dir === base && item.name.startsWith('@') ? path : spotBase);
        continue;
      }
      if (item.name.endsWith('.tmp')) continue;
      const ext = extensionOf(item.name);
      const id = relative(spotBase, path).split(sep).join('/').slice(0, -(ext.length + 1));
      if (!FILE_TYPES[ext] || !ID_PATTERN.test(id)) unknown.push(relative(base, path).split(sep).join('/'));
    }
  };
  walk(base, base);
  return unknown.sort();
}

/** 브랜치 자리가 있는 브랜치(폴더 이름 꼴)와 그 안의 리소스 파일 수: [{ slug, count }] */
export function branchSpots(home) {
  const base = localDir(home);
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((item) => item.isDirectory() && item.name.startsWith('@'))
    .map((item) => ({ slug: item.name.slice(1), count: listSpot(join(base, item.name)).length }));
}

/** 폴더 하나를 자리로 보고 리소스 파일을 센다 */
function listSpot(dir) {
  const found = [];
  const walk = (path) => {
    for (const item of readdirSync(path, { withFileTypes: true })) {
      if (item.isDirectory()) walk(join(path, item.name));
      else if (FILE_TYPES[extensionOf(item.name)]) found.push(join(path, item.name));
    }
  };
  if (existsSync(dir)) walk(dir);
  return found;
}

/** 자리 하나에서 리소스 이름의 파일 ({ id, ext, path }). 없으면 null. 확장자만 다른 파일이 둘 이상이면 예외 */
export function findLocal(home, id, branch = null) {
  const parts = id.split('/');
  const dir = join(localDir(home, branch), ...parts.slice(0, -1));
  if (!existsSync(dir)) return null;
  const name = parts[parts.length - 1];
  const hits = readdirSync(dir, { withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => ({ file: item.name, ext: extensionOf(item.name) }))
    .filter(({ file, ext }) => FILE_TYPES[ext] && file.toLowerCase() === `${name}.${ext}`);
  if (hits.length > 1) throw new Error(`로컬 시험 자리에 ${id}가 여러 개 있습니다: ${hits.map((hit) => hit.file).join(', ')}. 하나만 남깁니다`);
  return hits.length === 1 ? { id, ext: hits[0].ext, path: join(dir, hits[0].file) } : null;
}

/** 브랜치 자리 → 공용 자리 차례로 찾는다. 찾은 자리를 spot('branch' | 'common')으로 알린다 */
export function findLocalFor(home, id, branch = null) {
  if (branch) {
    const own = findLocal(home, id, branch);
    if (own) return { ...own, spot: 'branch' };
  }
  const common = findLocal(home, id);
  return common ? { ...common, spot: 'common' } : null;
}

/** 로컬 파일 내용의 해시 이름 (`<SHA-256>.<확장자>`) */
export const localHashedName = (local) => `${sha256(readFileSync(local.path))}.${local.ext}`;

/** 자리에 쓴다. 확장자만 다른 이전 파일은 지운다. 다 쓴 뒤에 이름을 바꿔 반쯤 쓴 파일을 읽지 않게 한다 */
export function writeLocal(home, id, ext, bytes, branch = null) {
  if (!ID_PATTERN.test(id)) throw new Error(`${id}: 리소스 이름 꼴이 아닙니다`);
  if (!FILE_TYPES[ext]) throw new Error(`${ext}: 실행 리소스 확장자가 아닙니다`);
  const target = join(localDir(home, branch), ...id.split('/')) + `.${ext}`;
  mkdirSync(dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  const previous = findLocalLoose(home, id, branch);
  for (const path of previous) if (path !== target) rmSync(path, { force: true });
  renameSync(temp, target);
  return { id, ext, path: target };
}

/** 공용 자리의 파일을 브랜치 자리로 옮긴다 (확정한 파일을 그 브랜치의 것으로 만들어 다른 브랜치 서버에 안 보이게) */
export function moveLocal(home, id, branch) {
  const common = findLocal(home, id);
  if (!common || !branch) return null;
  const target = join(localDir(home, branch), ...id.split('/')) + `.${common.ext}`;
  mkdirSync(dirname(target), { recursive: true });
  for (const path of findLocalLoose(home, id, branch)) rmSync(path, { force: true });
  renameSync(common.path, target);
  return { id, ext: common.ext, path: target };
}

/** 자리 하나에서 로컬 파일을 지운다. 지웠으면 true */
export function removeLocal(home, id, branch = null) {
  const paths = findLocalLoose(home, id, branch);
  for (const path of paths) rmSync(path, { force: true });
  return paths.length > 0;
}

/** 빈 브랜치 자리 폴더를 치운다. 다 치웠으면 true */
export function removeEmptySpot(home, branch) {
  const sweep = (path) => {
    if (!existsSync(path)) return true;
    let empty = true;
    for (const item of readdirSync(path, { withFileTypes: true })) {
      if (!item.isDirectory() || !sweep(join(path, item.name))) empty = false;
    }
    if (empty) rmdirSync(path);
    return empty;
  };
  return sweep(localDir(home, branch));
}

/** 확장자를 가리지 않고 그 이름의 로컬 파일 경로들 */
function findLocalLoose(home, id, branch = null) {
  const parts = id.split('/');
  const dir = join(localDir(home, branch), ...parts.slice(0, -1));
  if (!existsSync(dir)) return [];
  const name = parts[parts.length - 1];
  return readdirSync(dir, { withFileTypes: true })
    .filter((item) => item.isFile() && FILE_TYPES[extensionOf(item.name)] && item.name.toLowerCase() === `${name}.${extensionOf(item.name)}`)
    .map((item) => join(dir, item.name));
}

/**
 * 로컬 파일 하나의 상태.
 * - `draft`: 목록에 초안으로 있다 (확정해야 병합된다)
 * - `unlisted`: 목록에 없다 (assets:draft로 초안을 만든다)
 * - `changed`: 목록과 내용이 다르다 (확정 안 함)
 * - `promoted`: 이 브랜치 목록과 같다 (확정함)
 * `merged`는 main 목록과도 같은지 (병합까지 끝나 지워도 된다).
 */
export function localState(local, entry, mainEntry) {
  const hashed = localHashedName(local);
  const state = !entry ? 'unlisted' : entry.draft === true ? 'draft' : entry.file === hashed ? 'promoted' : 'changed';
  return { state, file: hashed, merged: mainEntry?.file === hashed };
}
