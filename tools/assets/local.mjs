// 로컬 시험 자리 `.assets/local/<리소스 이름>.<확장자>` (docs/plans/assetEditing.md "①").
// 개발 서버는 여기 있는 파일을 R2 리소스보다 먼저 내준다. 고치는 동안에는 올리지 않고, 확정(assets:promote)할 때 한 번만 올린다.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { FILE_TYPES, ID_PATTERN, extensionOf, sha256 } from './manifest.mjs';

export const localDir = (home) => join(home, 'local');

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** 로컬 시험 자리의 리소스 파일들: [{ id, ext, path }]. 리소스 이름 꼴이 아니거나 모르는 확장자는 건너뛴다 */
export function listLocal(home) {
  const base = localDir(home);
  const found = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        walk(path);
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

/** 리소스 이름의 로컬 파일 ({ id, ext, path }). 없으면 null. 확장자만 다른 파일이 둘 이상이면 예외 */
export function findLocal(home, id) {
  const parts = id.split('/');
  const dir = join(localDir(home), ...parts.slice(0, -1));
  if (!existsSync(dir)) return null;
  const name = parts[parts.length - 1];
  const hits = readdirSync(dir, { withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => ({ file: item.name, ext: extensionOf(item.name) }))
    .filter(({ file, ext }) => FILE_TYPES[ext] && file.toLowerCase() === `${name}.${ext}`);
  if (hits.length > 1) throw new Error(`로컬 시험 자리에 ${id}가 여러 개 있습니다: ${hits.map((hit) => hit.file).join(', ')}. 하나만 남깁니다`);
  return hits.length === 1 ? { id, ext: hits[0].ext, path: join(dir, hits[0].file) } : null;
}

/** 로컬 파일 내용의 해시 이름 (`<SHA-256>.<확장자>`) */
export const localHashedName = (local) => `${sha256(readFileSync(local.path))}.${local.ext}`;

/** 로컬 시험 자리에 쓴다. 확장자만 다른 이전 파일은 지운다. 다 쓴 뒤에 이름을 바꿔 반쯤 쓴 파일을 읽지 않게 한다 */
export function writeLocal(home, id, ext, bytes) {
  if (!ID_PATTERN.test(id)) throw new Error(`${id}: 리소스 이름 꼴이 아닙니다`);
  if (!FILE_TYPES[ext]) throw new Error(`${ext}: 실행 리소스 확장자가 아닙니다`);
  const target = join(localDir(home), ...id.split('/')) + `.${ext}`;
  mkdirSync(dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  const previous = findLocalLoose(home, id);
  for (const path of previous) if (path !== target) rmSync(path, { force: true });
  renameSync(temp, target);
  return { id, ext, path: target };
}

/** 로컬 파일을 지운다. 지웠으면 true */
export function removeLocal(home, id) {
  const paths = findLocalLoose(home, id);
  for (const path of paths) rmSync(path, { force: true });
  return paths.length > 0;
}

/** 확장자를 가리지 않고 그 이름의 로컬 파일 경로들 */
function findLocalLoose(home, id) {
  const parts = id.split('/');
  const dir = join(localDir(home), ...parts.slice(0, -1));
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
