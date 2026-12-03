// 미리 보기 자리 훅 (docs/analysis/gitFlow.md "미리 보기 자리", "훅"). guardTool.mjs가 부른다.
// - preview_start {name: "preview"} 앞: 이 세션이 마지막으로 받은 자리(`task:preview`)가 지금 자리 주인의 워크트리가 아니면 막는다.
//   자리를 넘겨받은 뒤 옛 주인이 preview_start만 하면 남의 화면이 뜨기 때문이다.
// - preview_stop 뒤: 이 세션이 받은 자리면 돌려준다 (`task:preview -- --release`를 손으로 칠 필요가 없다).
// 세션이 어느 워크트리에서 자리를 받았는지는 훅 입력의 transcript_path(대화 기록 JSONL)에서 마지막 task:preview 명령을 찾아 안다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitCommand, toPath } from './guardTool.mjs';

const CLAIM = '워크트리에서 npm run task:preview로 자리를 받은 뒤 preview_start {name: "preview"}';

/** 명령 토막이 task:preview인지: null | 'claim' | 'release' */
function previewWord(words) {
  const isTask = words.includes('task:preview') || (words.includes('preview') && words.some((word) => /task\.mjs$/.test(word)));
  if (!isTask) return null;
  return words.includes('--release') ? 'release' : 'claim';
}

/**
 * 대화 기록 줄들에서 마지막 task:preview 명령을 찾는다: { dir, kind: 'claim'|'release' } | null.
 * `dir`은 그 명령이 돈 폴더 (기록의 cwd에서 cd·Set-Location을 따라간다).
 */
export function lastPreviewCommand(lines) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    const content = entry?.message?.content;
    if (entry?.type !== 'assistant' || !Array.isArray(content)) continue;
    for (let j = content.length - 1; j >= 0; j -= 1) {
      const block = content[j];
      if (block?.type !== 'tool_use' || (block.name !== 'Bash' && block.name !== 'PowerShell')) continue;
      let here = entry.cwd ?? process.cwd();
      let found = null;
      for (const words of splitCommand(String(block.input?.command ?? ''))) {
        const name = (words[0] ?? '').toLowerCase();
        if (name === 'cd' || name === 'set-location' || name === 'pushd' || name === 'sl') {
          const target = words.slice(1).find((word) => !word.startsWith('-'));
          if (target) here = toPath(target, here);
          continue;
        }
        const kind = previewWord(words);
        if (kind) found = { dir: here, kind };
      }
      if (found) return found;
    }
  }
  return null;
}

const samePath = (a, b) => {
  const norm = (path) => resolve(path).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
};

/** preview_start 앞: 막을 이유나 null. `owner`는 자리 주인 기록, `last`는 lastPreviewCommand 결과 */
export function checkPreviewStart({ owner, last }) {
  if (!owner) return `미리 보기 자리가 비었습니다. ${CLAIM}`;
  if (!last || last.kind === 'release') return `이 세션이 가진 미리 보기 자리가 없습니다. ${CLAIM}`;
  if (!owner.worktree || !samePath(owner.worktree, last.dir)) {
    return `미리 보기 자리 주인은 ${owner.branch}입니다 (이 세션이 받은 자리가 아님). ${CLAIM}. "N번째"로 끝나면 조금 뒤 다시`;
  }
  return null;
}

/** preview_stop 뒤 돌려줄 자리인지 */
export const shouldRelease = ({ owner, last }) => Boolean(owner && last?.kind === 'claim' && owner.worktree && samePath(owner.worktree, last.dir));

function readLines(path) {
  try {
    return readFileSync(path, 'utf8').split('\n');
  } catch {
    return null;
  }
}

/**
 * 훅 입력을 받아 처리한다. 돌려주는 것: { block: 이유 } | { note: Claude에게 알릴 말 } | null.
 * 대화 기록이나 상태를 읽지 못하면 막지 않는다.
 */
export async function handlePreviewHook(payload, mainRoot) {
  const tool = String(payload.tool_name ?? '');
  const start = tool.endsWith('preview_start');
  if (!start && !tool.endsWith('preview_stop')) return null;
  if (start && payload.tool_input?.name !== 'preview') return null;
  const lines = payload.transcript_path ? readLines(payload.transcript_path) : null;
  if (!lines || !mainRoot) return null;
  const { PREVIEW_PORT, readPreview, releasePreview, stateDir } = await import('./state.mjs');
  const dir = stateDir(mainRoot);
  const owner = readPreview(dir);
  const last = lastPreviewCommand(lines);
  if (start) {
    const reason = checkPreviewStart({ owner, last });
    return reason ? { block: reason } : null;
  }
  if (!shouldRelease({ owner, last })) return null;
  const { portInUse } = await import('./task.mjs');
  if (await portInUse(PREVIEW_PORT)) return { note: `미리 보기 서버가 아직 켜져 있어 자리(${owner.branch})를 돌려주지 않았습니다` };
  releasePreview(dir, owner.branch);
  return { note: `미리 보기 자리(${owner.branch})를 돌려주었습니다` };
}
