// 랜딩 단계 기록 (docs/dev/workflow.md M25, docs/dev/workflow/internals.md "랜딩 기록").
// 랜딩 한 번(대기열의 브랜치 하나)마다 단계별 걸린 시간과 그 단계에서 일어난 일을 한 줄(JSON)로 남긴다.
// 끝난 기록은 먼저 이 저장소의 `.git/gameblog/runs/`에 한 파일씩 두고, 다음 랜딩이 병합 커밋을 지을 때
// `logs/landing/<YYYY-MM>.jsonl`에 덧붙여 같은 커밋으로 push한다 (따로 커밋하지 않는다). push가 끝나면 넣은 파일을 지운다.
// 그래서 기록은 형상(git)에 들어가되, 자기 랜딩의 기록은 다음 랜딩 커밋에 실린다 (push 시간까지 다 잰 뒤라서).
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, readJson, tryGit, writeJson } from './state.mjs';

/** 기록 파일이 있는 폴더 (저장소 기준) */
export const RUN_LOG_DIR = 'logs/landing';
/** 기록 한 줄의 꼴 번호. 칸을 바꾸면 올린다 */
export const RUN_LOG_VERSION = 1;

const runsDir = (dir) => join(dir, 'runs');

/** 그 시각(ms)의 기록 파일 경로: 달마다 한 파일 (UTC) */
export const runLogFile = (at) => `${RUN_LOG_DIR}/${new Date(at).toISOString().slice(0, 7)}.jsonl`;

/** 형상에 든 랜딩 기록 파일인지 (테스트 범위·check 이어 쓰기에서 뺀다) */
export const isRunLogFile = (file) => file.startsWith(`${RUN_LOG_DIR}/`);

/**
 * 단계 기록기. start(단계, 자세히)로 앞 단계를 닫고 새 단계를 연다. note(자세히)는 지금 단계에 칸을 더한다.
 * steps()는 [{ step, ms, …자세히 }], timings()는 단계별 합 { 단계: ms, …, total }
 */
export function runRecorder(clock = () => Date.now()) {
  const steps = [];
  const began = clock();
  let current = null;
  const close = () => {
    if (!current) return;
    current.ms = clock() - current.since;
    delete current.since;
    steps.push(current);
    current = null;
  };
  return {
    began,
    start(step, detail = {}) {
      close();
      current = { step, ...detail, since: clock() };
    },
    note(detail) {
      if (current) Object.assign(current, detail);
    },
    done() {
      close();
      return clock() - began;
    },
    steps: () => steps.map((item) => ({ ...item })),
    timings() {
      const sums = {};
      for (const { step, ms } of steps) sums[step] = (sums[step] ?? 0) + ms;
      return { ...sums, total: clock() - began };
    },
  };
}

/** 끝난 랜딩 하나를 기록 한 줄(객체)로: 결과와 단계들 */
export function runEntry({ id, branch, queuedAt, startedAt, endedAt, result, precheck, steps }) {
  const entry = {
    v: RUN_LOG_VERSION,
    id,
    branch,
    status: result.status,
    retries: result.retries ?? 0,
    queued: queuedAt ? new Date(queuedAt).toISOString() : null,
    started: new Date(startedAt).toISOString(),
    ended: new Date(endedAt).toISOString(),
    waitMs: queuedAt ? Math.max(0, startedAt - queuedAt) : null,
    totalMs: endedAt - startedAt,
    merge: result.merge ?? null,
    precheck: precheck ?? null,
    steps,
    message: String(result.message ?? '').split('\n')[0],
  };
  if (result.files?.length) entry.files = result.files;
  if (result.resolved?.length) entry.resolved = result.resolved;
  return entry;
}

/** 끝난 기록을 다음 랜딩 커밋을 기다리는 자리에 둔다 */
export function keepRun(dir, entry) {
  writeJson(join(runsDir(dir), `${entry.started.replace(/[:.]/g, '-')}-${entry.id}.json`), entry);
}

/** 기다리는 기록들 [{ name, entry }] (시작 순) */
export function pendingRuns(dir) {
  let names = [];
  try {
    names = readdirSync(runsDir(dir)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    return [];
  }
  return names.map((name) => ({ name, entry: readJson(join(runsDir(dir), name), null) })).filter((item) => item.entry);
}

/** 커밋에 실은 기록을 지운다 */
export function dropRuns(dir, names) {
  for (const name of names) rmSync(join(runsDir(dir), name), { force: true });
}

/**
 * 트리 `tree`에 기다리는 기록을 덧붙인 새 트리를 돌려준다 (작업 파일·원래 색인은 건드리지 않는다).
 * 기록마다 끝난 달의 파일에 한 줄씩 덧붙인다. 기록이 없으면 `tree` 그대로.
 */
export function treeWithRuns(cwd, tree, entries) {
  if (entries.length === 0) return tree;
  const byFile = new Map();
  for (const entry of entries) {
    const file = runLogFile(Date.parse(entry.ended));
    byFile.set(file, [...(byFile.get(file) ?? []), JSON.stringify(entry)]);
  }
  const temp = mkdtempSync(join(tmpdir(), 'runlog-'));
  const env = { GIT_INDEX_FILE: join(temp, 'index') };
  try {
    git(['read-tree', tree], cwd, { env });
    for (const [file, lines] of byFile) {
      const before = tryGit(['cat-file', 'blob', `${tree}:${file}`], cwd) ?? '';
      const text = `${before ? `${before}\n` : ''}${lines.join('\n')}\n`;
      const blob = git(['hash-object', '-w', '--stdin'], cwd, { input: text });
      git(['update-index', '--add', '--cacheinfo', `100644,${blob},${file}`], cwd, { env });
    }
    return git(['write-tree'], cwd, { env });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
