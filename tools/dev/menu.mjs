// 실행기 고르기 메뉴 (npm run edit / npm run layout을 콘텐츠 이름 없이 돌릴 때, docs/analysis/environments.md)
// ① 콘텐츠 ② 작업 자리(새 작업 / 있는 워크트리 이어서 / 보기만)를 터미널 번호로 고른다.
// 목록 만들기는 순수 함수, 묻기는 `askChoice`(readline)만 한다.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

/** 메인 페이지 이름 (edit.mjs의 HOME_ID와 같다) */
const HOME = 'home';
const HOME_LABEL = '메인 페이지';

/** 편집기로 열 수 있는 콘텐츠: 메인 페이지 + contents.json의 씬·미니 게임 (보이는 차례) */
export function editChoices(contents) {
  const items = contents
    .filter((content) => content.open?.scene || content.open?.game)
    .map((content) => ({ id: content.open.scene ?? content.open.game, label: content.title }));
  return [{ id: HOME, label: HOME_LABEL }, ...items];
}

/** 배치 앱에 올라간 콘텐츠 id (`src/lib/sceneObjects/index.ts`의 `LAYOUT_APP_CONTENTS`를 글로 읽는다) */
export function layoutAppContents(source) {
  const found = /LAYOUT_APP_CONTENTS\s*=\s*\[([^\]]*)\]/.exec(source);
  if (!found) throw new Error('LAYOUT_APP_CONTENTS를 찾지 못했습니다 (src/lib/sceneObjects/index.ts)');
  return [...found[1].matchAll(/'([^']+)'|"([^"]+)"/g)].map((match) => match[1] ?? match[2]);
}

/** 배치 앱으로 열 수 있는 콘텐츠 (이름은 편집기 목록에서 빌린다) */
export function layoutChoices(contents, ids) {
  const labels = new Map(editChoices(contents).map((item) => [item.id, item.label]));
  return ids.map((id) => ({ id, label: labels.get(id) ?? id }));
}

/** 새 작업 주제 이름: <edit|layout>-<콘텐츠>-<월일> (브랜치 이름 꼴에 맞게 소문자·숫자·-만) */
export function newTopic(kind, id, date = new Date()) {
  const day = `${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const safe = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'content';
  return `${kind}-${safe}-${day}`;
}

/** `git worktree list --porcelain`에서 워크트리 폴더(home) 아래의 작업 브랜치: [{ topic, branch, path }] */
export function parseWorktrees(porcelain, home) {
  const base = resolve(home).toLowerCase();
  const list = [];
  for (const block of porcelain.split(/\r?\n\r?\n/)) {
    const path = /^worktree (.+)$/m.exec(block)?.[1];
    const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
    if (!path || !branch) continue;
    const full = resolve(path);
    if (!full.toLowerCase().startsWith(base + '\\') && !full.toLowerCase().startsWith(base + '/')) continue;
    list.push({ topic: full.slice(base.length + 1), branch, path: full });
  }
  return list;
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/**
 * 이어서 할 만한 워크트리: main에 아직 안 들어간 브랜치이거나, 커밋 안 한 변경이 남은 것.
 * 반영이 끝나고 남은 폴더(다른 세션의 것은 랜딩 에이전트가 지우지 않는다)와 막 만든 빈 워크트리는 뺀다.
 * `merged`: main에 든 브랜치 이름, `dirty(path)`: 커밋 안 한 변경이 있는지
 */
export function activeWorktrees(worktrees, merged, dirty) {
  return worktrees.filter((w) => !merged.has(w.branch) || dirty(w.path));
}

export function listWorktrees(mainRoot, home) {
  try {
    const all = parseWorktrees(git(['worktree', 'list', '--porcelain'], mainRoot), home);
    const merged = new Set(git(['branch', '--merged', 'main', '--format=%(refname:short)'], mainRoot).split(/\r?\n/).filter(Boolean));
    const dirty = (path) => {
      try {
        return git(['status', '--porcelain', '--untracked-files=no'], path).trim() !== '';
      } catch {
        return false;
      }
    };
    return activeWorktrees(all, merged, dirty);
  } catch {
    return [];
  }
}

/**
 * 작업 자리 고르기 목록. `{ label, topic }`이면 그 워크트리(없으면 `feature/<topic>`로 만든다), `{ label, view: true }`는 보기만.
 * 새 작업 이름의 워크트리가 이미 있으면 새 작업 줄을 빼고 이어서 줄로만 보인다.
 */
export function placeChoices({ kind, id, worktrees, date }) {
  const topic = newTopic(kind, id, date);
  const choices = [];
  if (!worktrees.some((w) => w.topic === topic)) choices.push({ label: `새 작업      feature/${topic}`, topic });
  for (const w of worktrees) choices.push({ label: `이어서       ${w.branch}`, topic: w.topic });
  choices.push({ label: '보기만       main (저장 안 됨)', view: true });
  return choices;
}

/** 번호 목록을 보이고 고른 것을 돌려준다. 하나뿐이면 묻지 않는다. 빈 입력은 1번 */
export async function askChoice(title, choices, { input = process.stdin, output = process.stdout } = {}) {
  if (choices.length === 1) return choices[0];
  const rl = createInterface({ input, output });
  try {
    output.write(`\n${title}\n`);
    choices.forEach((choice, i) => output.write(`  ${i + 1}) ${choice.label}\n`));
    for (;;) {
      const answer = (await rl.question('번호 (Enter = 1)> ')).trim();
      const n = answer === '' ? 1 : Number(answer);
      if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1];
      output.write(`1~${choices.length} 중에서 고릅니다\n`);
    }
  } finally {
    rl.close();
  }
}

/** 콘텐츠 목록 (편집기 또는 배치 앱) */
export function contentChoices(root, kind) {
  const contents = JSON.parse(readFileSync(join(root, 'src/home/contents.json'), 'utf8')).contents;
  if (kind === 'edit') return editChoices(contents);
  return layoutChoices(contents, layoutAppContents(readFileSync(join(root, 'src/lib/sceneObjects/index.ts'), 'utf8')));
}
