// 버린 파일 정리 (npm run assets:gc, docs/plans/assetEditing.md "④", E5).
// git의 모든 커밋(모든 브랜치·원격·stash·reflog)과 지금 있는 워크트리들의 목록이 한 번이라도 가리킨 파일은 남긴다.
// 그래서 옛 커밋으로 되돌려도 리소스가 그대로 있다. 지우는 것은 아무도 가리키지 않고 오래된(기본 30일) 파일뿐이다.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, git } from './paths.mjs';

const MANIFEST_PATH = 'assets/manifest.json';

/** 목록 글들이 가리키는 파일 이름 (실행 리소스와 원본). 읽지 못하는 글은 건너뛴다 */
export function referencedFiles(manifestTexts) {
  const files = new Set();
  for (const text of manifestTexts) {
    let manifest;
    try {
      manifest = JSON.parse(text);
    } catch {
      continue;
    }
    for (const section of ['assets', 'sources']) {
      for (const entry of Object.values(manifest?.[section] ?? {})) if (typeof entry?.file === 'string') files.add(entry.file);
    }
  }
  return files;
}

/** 지울 후보: 가리키는 목록이 없고, 올린 지 maxAgeMs가 지난 객체 */
export function gcCandidates(objects, referenced, { now, maxAgeMs }) {
  return objects.filter((object) => !referenced.has(object.key) && now - object.lastModified >= maxAgeMs);
}

/** 이 저장소가 아는 모든 목록 버전과 워크트리의 커밋 안 한 목록 */
export function collectManifestTexts(root = REPO_ROOT) {
  const texts = [];
  const commits = git(['log', '--all', '--reflog', '--format=%H', '--', MANIFEST_PATH], root).split('\n').filter(Boolean);
  for (const commit of new Set(commits)) {
    try {
      texts.push(git(['show', `${commit}:${MANIFEST_PATH}`], root));
    } catch {
      // 그 커밋에서 목록을 지웠다.
    }
  }
  const worktrees = git(['worktree', 'list', '--porcelain'], root)
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length));
  for (const tree of worktrees) {
    const path = join(tree, ...MANIFEST_PATH.split('/'));
    if (existsSync(path)) texts.push(readFileSync(path, 'utf8'));
  }
  return texts;
}

export const collectReferences = (root = REPO_ROOT) => referencedFiles(collectManifestTexts(root));
