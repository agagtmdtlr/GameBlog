// 값 파일 바로 반영 (docs/dev/workflow.md M22, docs/tools/editor.md "반영").
// 원래 폴더(main) 서버의 편집기·배치 앱이 저장한 값 파일(tuning.json·layout.json)만 골라 main에 커밋하고 push한다.
// 원래 폴더의 작업 파일은 건드리지 않는다: 임시 색인으로 origin/main 위에 그 파일만 갈아 끼운 커밋을 만들고,
// push한 뒤 원래 폴더 main을 그 커밋으로 옮기고 그 경로의 색인만 맞춘다. 랜딩 잠금 안에서 한다.
// 값 파일만 바뀌므로 테스트·빌드 대신 JSON 꼴만 본다 (배포 워크플로가 전체 테스트를 돈다).
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LAND_ENV, TaskError, catchUpMain, context, dirtyFiles, fetchOrigin, hasOrigin, revParse } from '../git/task.mjs';
import { git, tryGit, tryLock } from '../git/state.mjs';
import { LAYOUT_FILE, TUNING_FILE, formatLayout, formatTuning } from './save.mjs';

/** 편집기·배치 앱이 저장하는 값 파일인가 */
export const isValueFile = (file) => TUNING_FILE.test(file) || LAYOUT_FILE.test(file);

export class PublishError extends Error {
  /** @param {string} message @param {'busy' | 'conflict' | 'invalid' | 'refused'} reason */
  constructor(message, reason) {
    super(message);
    this.reason = reason;
  }
}

/** 원래 폴더에서 커밋 안 한 값 파일 (반영할 것) */
export function pendingValueFiles(root) {
  return dirtyFiles(root, { untracked: false }).filter(isValueFile);
}

/** 반영 커밋 메시지: 바뀐 콘텐츠 이름을 적는다 */
export function publishMessage(files) {
  const names = [...new Set(files.filter(isValueFile).map((file) => file.replace(/^src\/content\//, '').replace(/\/(tuning|layout)\.json$/, '')))];
  return `Update ${names.join(', ')} values from the editor\n\n${files.map((file) => `- ${file}`).join('\n')}`;
}

/** 저장된 파일이 편집기가 쓰는 꼴인지 본다 (손으로 고쳐 깨졌으면 반영하지 않는다) */
export function validateValueFile(file, text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new PublishError(`${file}: JSON이 아닙니다 (${error.message})`, 'invalid');
  }
  try {
    if (LAYOUT_FILE.test(file)) {
      if (!Array.isArray(data?.objects)) throw new Error('objects 배열이 없다');
      formatLayout(data);
    } else formatTuning(data);
  } catch (error) {
    throw new PublishError(`${file}: ${error.message}`, 'invalid');
  }
}

/** 메인 페이지 콘텐츠 목록. 콘텐츠의 값을 반영하면 그 항목의 `updated`를 고친다 (CLAUDE.md "콘텐츠·리소스") */
export const CONTENTS_FILE = 'src/content/home/contents.json';

/**
 * 값 파일이 속한 콘텐츠 id. 한 단계 아래 폴더(`src/content/spheres/holo/`)는 그 폴더 이름이 콘텐츠 id다.
 * 메인 페이지 `src/content/home/…`은 목록에 없어 뺀다.
 */
export const contentIdsOf = (files) => [
  ...new Set(
    files
      .map((file) => /^src\/content\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?\/(tuning|layout)\.json$/.exec(file))
      .filter((match) => match && match[1] !== 'home')
      .map((match) => match[2] ?? match[1]),
  ),
];

/** 작업한 때 (contents.json 꼴: 로컬 시각 `YYYY-MM-DDTHH:MM`) */
export function updatedStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** contents.json 글에서 `open.content`가 ids인 항목의 `updated`만 바꾼다 (나머지 글 모양은 그대로) */
export function bumpUpdated(text, ids, stamp) {
  const entries = JSON.parse(text).contents ?? [];
  const starts = [...text.matchAll(/"title"\s*:/g)].map((match) => match.index).slice(1); // 첫 "title"은 사이트 이름
  let out = text;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (!ids.includes(entries[i].open?.content) || starts[i] === undefined) continue;
    const from = starts[i];
    const to = starts[i + 1] ?? out.length;
    const part = out.slice(from, to).replace(/("updated"\s*:\s*)"[^"]*"/, `$1"${stamp}"`);
    out = out.slice(0, from) + part + out.slice(to);
  }
  return out;
}

const blobAt = (ref, file, cwd) => tryGit(['rev-parse', '-q', '--verify', `${ref}:${file}`], cwd);

/**
 * 원래 폴더의 값 파일 변경을 main에 반영한다. 돌려주는 것: { commit, files } (반영할 것이 없으면 commit은 null).
 * - 원래 폴더(main)에서만. 잠금이 잡혀 있으면(랜딩 중) 'busy'.
 * - 편집기를 연 뒤(원래 폴더 main 이후) origin/main에서 같은 파일이 바뀌었으면 덮지 않고 'conflict'.
 * - 원래 폴더에 값 파일 밖의 커밋 안 한 변경이 있어도 그것은 담지 않는다.
 */
export function publishValues(root, { log = () => {}, fetch = fetchOrigin, now = new Date() } = {}) {
  const ctx = context(root);
  if (ctx.branch !== 'main' || resolve(ctx.top).toLowerCase() !== resolve(ctx.mainRoot).toLowerCase()) {
    throw new PublishError('반영은 원래 폴더(main) 서버에서만 합니다. 작업 워크트리는 커밋 뒤 npm run task:enqueue', 'refused');
  }
  const lock = tryLock(join(ctx.dir, 'lock'), { branch: 'editor:publish' });
  if (!lock.release) throw new PublishError('랜딩 에이전트가 main에 반영하는 중입니다. 조금 뒤 다시 누릅니다', 'busy');
  const index = join(tmpdir(), `gameblog-publish-${process.pid}-${Date.now()}.index`);
  try {
    let files = pendingValueFiles(root);
    if (files.length === 0) return { commit: null, files };
    try {
      fetch(root);
    } catch (error) {
      if (!(error instanceof TaskError)) throw error;
      throw new PublishError(`원격을 받지 못했습니다: ${error.message}`, 'refused');
    }
    const base = revParse('main', root);
    const tip = revParse('origin/main', root) ?? base;
    const moved = files.filter((file) => blobAt(base, file, root) !== blobAt(tip, file, root));
    if (moved.length > 0) {
      throw new PublishError(
        `편집기를 연 뒤 다른 곳에서 같은 파일이 바뀌었습니다: ${moved.join(', ')}. 지금 값을 덮지 않습니다. 값을 적어 두고 되돌리기 → 다시 불러오기로 새 값을 받은 뒤 다시 고칩니다`,
        'conflict',
      );
    }
    const texts = files.map((file) => [file, readFileSync(join(root, file), 'utf8')]);
    for (const [file, text] of texts) validateValueFile(file, text);
    // 원래 폴더 main을 origin/main으로 (값 파일은 위에서 보았듯 그 사이에 바뀌지 않아 그대로 남는다)
    try {
      catchUpMain(root);
    } catch (error) {
      throw new PublishError(`원래 폴더 main을 최신으로 맞추지 못했습니다: ${error.message.split('\n')[0]}`, 'refused');
    }
    // 콘텐츠 값이면 목록의 updated도 같은 커밋에 (원래 폴더의 contents.json을 누가 고치는 중이면 건드리지 않는다)
    const ids = contentIdsOf(files);
    const contentsPath = join(root, CONTENTS_FILE);
    let restore = () => {};
    if (ids.length > 0 && existsSync(contentsPath) && !dirtyFiles(root, { untracked: false }).includes(CONTENTS_FILE)) {
      const before = readFileSync(contentsPath, 'utf8');
      const after = bumpUpdated(before, ids, updatedStamp(now));
      if (after !== before) {
        writeFileSync(contentsPath, after, 'utf8');
        restore = () => writeFileSync(contentsPath, before, 'utf8');
        texts.push([CONTENTS_FILE, after]);
        files = [...files, CONTENTS_FILE];
      }
    }
    try {
      return commitAndPush(root, { index, tip, texts, files, log });
    } catch (error) {
      restore();
      throw error;
    }
  } finally {
    rmSync(index, { force: true });
    lock.release();
  }
}

/** 임시 색인으로 tip 위에 texts만 갈아 끼운 커밋을 만들어 push하고, 원래 폴더 main과 그 경로의 색인을 맞춘다 */
function commitAndPush(root, { index, tip, texts, files, log }) {
  const env = { GIT_INDEX_FILE: index };
  git(['read-tree', tip], root, { env });
  for (const [file, text] of texts) {
    const blob = git(['hash-object', '-w', '--stdin', `--path=${file}`], root, { input: text });
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${file}`], root, { env });
  }
  const tree = git(['write-tree'], root, { env });
  if (tree === git(['rev-parse', `${tip}^{tree}`], root)) return { commit: null, files: [] };
  const commit = git(['commit-tree', tree, '-p', tip, '-F', '-'], root, { input: publishMessage(files) });
  if (hasOrigin(root)) {
    try {
      git(['push', '--quiet', 'origin', `${commit}:refs/heads/main`], root, { env: LAND_ENV });
    } catch (error) {
      throw new PublishError(`push가 거절되었습니다. 조금 뒤 다시 누릅니다: ${error.message.split('\n')[0]}`, 'busy');
    }
    tryGit(['update-ref', 'refs/remotes/origin/main', commit], root);
  }
  git(['update-ref', '-m', 'editor publish', 'refs/heads/main', commit, tip], root, { env: LAND_ENV });
  // 그 경로의 색인만 새 main에 맞춘다 (작업 파일은 이미 같은 내용이라 깨끗해진다. 그사이 또 저장했으면 남은 변경으로 보인다)
  git(['reset', '-q', 'HEAD', '--', ...files], root, { env: LAND_ENV });
  log(`반영: ${commit.slice(0, 7)} ${files.join(', ')}`);
  return { commit, files };
}
