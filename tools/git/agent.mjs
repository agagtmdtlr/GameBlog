// 랜딩 에이전트 (docs/dev/workflow.md "랜딩 에이전트"). npm run task:enqueue가 부른다.
// 세션은 브랜치를 대기열에 넣기만 한다. 반영 잠금(lock)이 비어 있으면 그 세션의 명령이 에이전트가 되어 대기열을 끝까지 비운다.
// 상주 프로세스는 없다 (M1, 2026-12-05 사용자 결정). 기다리는 세션은 자기 결과가 나올 때까지 몇 초마다 본다.
// 브랜치마다 (잠금 안에서, 하나씩):
//   1. fetch, 원래 폴더 main 따라잡기
//   2. 그 브랜치 워크트리에서 main 위로 rebase (task:sync의 병합 커밋이 있으면 먼저 커밋 하나로 접는다, M26). .md 파일에서 양쪽이 같은 자리에 줄을 덧붙이기만 한 충돌은 양쪽을 다 살려 풀고,
//      그 밖의 충돌이면 rebase를 되돌리고 양쪽 커밋 요약을 결과에 남긴다 (브랜치는 그대로)
//   3. check (바뀐 곳 테스트, build). rebase가 아무것도 안 바꿨고 세션이 같은 HEAD·main으로 통과했으면 다시 돌리지 않는다. 실패하면 멈춘다
//   4. origin/main에 --no-ff 병합 커밋을 원래 폴더 작업 파일 없이 만들어 push (mergeAndPush, M23). 종료 코드를 보고 다음 단계로 간다. 여기서 결과를 쓰고 다음 브랜치로 간다
//   check하는 동안이나 push하는 사이 main이 움직였으면(클라우드 PR 병합) 1부터 다시 한다 (최대 MAIN_MOVED_TRIES번)
// 결과는 브랜치마다 results/에 덮어쓰고, 실패 분석용으로 land.log에 한 줄씩 쌓는다
// push하면 끝이다. 배포 기다리기·배포된 사이트 스크린샷·랜딩 기록은 없앴다 (2026-12-09 사용자 결정: 확인은 세션이 로컬 미리 보기로 하고,
// 배포 실패는 CI가 막고 task:status·task:start가 알린다).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { branchAssetsPending } from '../assets/cli.mjs';
import { contentFolders } from '../test/projects.mjs';
import {
  LAND_QUEUE, appendLog, branchOf, git, leaveQueue, readQueue, readResult, readTasks, removeResult, takeTicket, topicOf,
  readCheck, touchLock, tryGit, tryLock, worktreesHome, writeCheck, writeResult,
} from './state.mjs';
import { keepRun, pendingRuns, runEntry, runRecorder } from './runLog.mjs';
import { progressTracker } from './progress.mjs';
import { checkCarries } from './scope.mjs';
import {
  FETCH_REUSE_MS, MainMovedError, TaskError, changedFiles, checkTask, cleanupTask, context, dirtyFiles, fetchOrigin, isAncestor, landingBase,
  mergeAndPush, portInUse, requireWorktree, revParse, syncMainFolder,
} from './task.mjs';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** main이 움직여 다시 하는 횟수의 끝 (처음 것 포함) */
export const MAIN_MOVED_TRIES = 3;
const short = (sha) => (sha ? sha.slice(0, 7) : '-');
const runId = () => Math.random().toString(36).slice(2, 10);

// ---------- rebase와 충돌 ----------

/**
 * diff3 꼴 병합 결과에서, 모든 충돌 덩이의 공통 조상(||||||| 아래) 쪽이 비었는지.
 * 비었으면 양쪽이 같은 자리에 줄을 덧붙이기만 한 것이라 둘 다 살리면 된다. 같은 줄을 서로 바꿨으면 false.
 */
export function additionsOnly(diff3) {
  let state = null;
  let hunks = 0;
  for (const line of diff3.split('\n')) {
    if (line.startsWith('<<<<<<<')) {
      state = 'ours';
      hunks++;
    } else if (state === 'ours' && line.startsWith('|||||||')) state = 'base';
    else if (state === 'ours' && line.startsWith('=======')) return false;
    else if (state === 'base' && line.startsWith('=======')) state = 'theirs';
    else if (state === 'theirs' && line.startsWith('>>>>>>>')) state = null;
    else if (state === 'base' && line.trim() !== '') return false;
  }
  return hunks > 0 && state === null;
}

/** 충돌한 파일의 단계(1 조상, 2 main 쪽, 3 브랜치 쪽) 내용. 없으면 '' */
function stageText(top, stage, file) {
  const result = spawnSync('git', ['show', `:${stage}:${file}`], { cwd: top, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : '';
}

/**
 * rebase 중 충돌한 .md 파일을, 덧붙이기끼리의 충돌이면 양쪽을 다 살려(main 쪽 다음 브랜치 쪽) 풀고 git add 한다.
 * 풀었으면 true, 손대지 않았으면 false.
 */
export function resolveMarkdown(top, file) {
  if (!/\.md$/i.test(file)) return false;
  const temp = mkdtempSync(join(tmpdir(), 'land-md-'));
  try {
    const [ours, base, theirs] = ['ours', 'base', 'theirs'].map((name) => join(temp, name));
    writeFileSync(ours, stageText(top, 2, file));
    writeFileSync(base, stageText(top, 1, file));
    writeFileSync(theirs, stageText(top, 3, file));
    const merge = (mode) => spawnSync('git', ['merge-file', '-p', mode, ours, base, theirs], { cwd: top, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const diff3 = merge('--diff3');
    if (diff3.status === null || diff3.status < 0 || !additionsOnly(diff3.stdout)) return false;
    const union = merge('--union');
    if (union.status !== 0) return false;
    writeFileSync(join(top, file), union.stdout);
    git(['add', '--', file], top);
    return true;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** 충돌 파일마다 양쪽(main 쪽, 브랜치 쪽)에서 그 파일을 바꾼 커밋 요약 */
export function conflictSummary(top, files, { mergeBase, main, branch }) {
  const side = (to, file) => {
    const out = tryGit(['log', '--format=%h %s', `${mergeBase}..${to}`, '--', file], top);
    return out ? out.split('\n').join(' / ') : '(없음)';
  };
  return files.map((file) => `${file}\n  main 쪽: ${side(main, file)}\n  브랜치 쪽: ${side(branch, file)}`).join('\n');
}

const rebaseInProgress = (top) => {
  const path = tryGit(['rev-parse', '--git-path', 'rebase-merge'], top);
  return path !== null && existsSync(resolve(top, path));
};

/**
 * `task:sync`로 main을 병합한 브랜치를, 마지막으로 합친 main(merge-base) 위의 커밋 하나로 접는다 (M26). 트리는 그대로다.
 * rebase는 병합 커밋을 버리고 원래 커밋을 다시 얹어 sync에서 푼 충돌을 되살리지만, 접은 커밋은 푼 결과를 담고 있어
 * 그 뒤 main이 같은 곳을 또 바꿨을 때만 부딪힌다. 메시지는 병합 아닌 커밋들의 것을 차례로 잇고, 작성자는 마지막 커밋의 것이다.
 * 병합 커밋이 없으면 null.
 */
export function linearizeSyncs(top, mergeBase) {
  const merges = git(['rev-list', '--merges', `${mergeBase}..HEAD`], top).split('\n').filter(Boolean);
  if (merges.length === 0) return null;
  const own = git(['rev-list', '--no-merges', '--reverse', `${mergeBase}..HEAD`], top).split('\n').filter(Boolean);
  const message = own.map((sha) => git(['log', '-1', '--format=%B', sha], top).trim()).join('\n\n') || 'Sync main';
  const [name, email, date] = own.length > 0 ? git(['log', '-1', '--format=%an%x00%ae%x00%aI', own.at(-1)], top).split('\0') : [];
  const author = name ? { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date } : {};
  const squashed = git(['commit-tree', 'HEAD^{tree}', '-p', mergeBase, '-F', '-'], top, { input: `${message}\n`, env: author });
  git(['reset', '--quiet', '--soft', squashed], top);
  return { merges: merges.length, commits: own.length };
}

/**
 * 워크트리의 브랜치를 main 위로 rebase 한다. sync 병합 커밋이 있으면 먼저 커밋 하나로 접는다 (`linearizeSyncs`, M26).
 * 돌려주는 것: { rebased, resolved: [자동으로 푼 파일], linearized } | { conflict: { files, summary } } (이때 rebase는 되돌려져 브랜치가 그대로다)
 */
export function rebaseBranch(top, main) {
  const head = revParse('HEAD', top);
  if (isAncestor(main, head, top)) return { rebased: false, resolved: [] };
  const mergeBase = git(['merge-base', main, head], top);
  const env = { GIT_EDITOR: 'true' };
  const resolved = new Set();
  const linearized = linearizeSyncs(top, mergeBase);
  // 접은 브랜치는 되돌릴 때 원래 커밋들로 돌려놓는다 (트리가 같아 작업 파일은 그대로다)
  const restore = () => linearized && git(['reset', '--quiet', '--soft', head], top);
  let done = tryGit(['rebase', '--quiet', '--empty=drop', main], top, { env }) !== null;
  for (let round = 0; !done && round < 500; round++) {
    if (!rebaseInProgress(top)) throw new TaskError(`rebase를 시작하지 못했습니다 (${top})`);
    const conflicted = (tryGit(['diff', '--name-only', '--diff-filter=U'], top) ?? '').split('\n').filter(Boolean);
    if (conflicted.length === 0) {
      // 충돌 없이 멈췄다 (비게 된 커밋 등): 이어서, 안 되면 건너뛴다.
      done = tryGit(['rebase', '--continue'], top, { env }) !== null || tryGit(['rebase', '--skip'], top, { env }) !== null;
      continue;
    }
    const hard = conflicted.filter((file) => !resolveMarkdown(top, file));
    if (hard.length > 0) {
      tryGit(['rebase', '--abort'], top);
      restore();
      return { conflict: { files: hard, summary: conflictSummary(top, hard, { mergeBase, main, branch: head }) } };
    }
    for (const file of conflicted) resolved.add(file);
    done = tryGit(['rebase', '--continue'], top, { env }) !== null;
  }
  if (!done) {
    tryGit(['rebase', '--abort'], top);
    restore();
    throw new TaskError('rebase를 마치지 못해 되돌렸습니다');
  }
  return { rebased: true, resolved: [...resolved], linearized };
}

// ---------- 브랜치 하나 ----------

/** 대기열의 브랜치 하나를 반영한다. 결과 { branch, status, message, … }. status: landed | already | conflict | check-failed | blocked */
async function landBranch(branch, options) {
  const { mainRoot, dir, log, step, note, now } = options;
  const result = (status, message, extra = {}) => ({ branch, status, message, at: now(), ...extra });
  const top = readTasks(dir)[branch]?.path ?? join(worktreesHome(mainRoot), topicOf(branch));
  if (!existsSync(top)) return result('blocked', `워크트리가 없습니다: ${top}`);
  if (branchOf(top) !== branch) return result('blocked', `워크트리(${top})가 ${branch}가 아닙니다`);
  const dirty = dirtyFiles(top);
  if (dirty.length > 0) return result('blocked', `커밋 안 한 변경이 있습니다: ${dirty.join(', ')}`);
  const ctx = { top, mainRoot, dir, branch };
  const resolved = new Set();

  for (let attempt = 1; ; attempt++) {
    const retries = attempt - 1;
    step('fetch', 'fetch', { attempt });
    // 시도마다 새로 받고, 그 시도의 check·병합은 이것을 쓴다. 기준은 origin/main이고, 원래 폴더 main은 맞춰 보기만 한다 (M23)
    fetchOrigin(mainRoot);
    step('sync', '원래 폴더 main 맞추기', { attempt });
    note({ ok: syncMainFolder(mainRoot, log) });
    const tip = landingBase(mainRoot);
    if (isAncestor(revParse('HEAD', top), tip, mainRoot)) return result('already', '이미 main에 들어 있습니다');

    step('rebase', `main(${short(tip)}) 위로 rebase`, { attempt, base: short(tip) });
    const before = revParse('HEAD', top);
    const rebase = rebaseBranch(top, tip);
    note({ conflict: Boolean(rebase.conflict), resolved: rebase.resolved?.length ?? 0, ...(rebase.linearized ? { linearized: rebase.linearized.merges } : {}) });
    if (rebase.linearized) log(`[${branch}] sync 병합 커밋 ${rebase.linearized.merges}개가 든 브랜치를 커밋 하나로 접어 rebase했습니다 (M26)`);
    if (rebase.conflict) {
      return result('conflict', `main과 부딪혀 rebase를 되돌렸습니다 (브랜치는 그대로). 이 워크트리에서 npm run task:sync로 풀고 다시 enqueue\n${rebase.conflict.summary}`, { files: rebase.conflict.files, retries });
    }
    if (rebase.resolved.length > 0) log(`[${branch}] 덧붙이기끼리 부딪힌 문서를 양쪽 다 살려 풀었습니다: ${rebase.resolved.join(', ')}`);
    for (const file of rebase.resolved) resolved.add(file);
    step('check', 'check (바뀐 곳 테스트, build)', { attempt });
    const carried = carryCheck({ dir, top, branch, before, tip, rebase, folders: options.folders, now, log });
    try {
      const record = checkTask({ cwd: top, serial: true, reuse: true, fetchMaxAgeMs: FETCH_REUSE_MS, runner: options.runner, folders: options.folders, assetsPending: options.assetsPending, onStep: options.substep, log });
      // ran: 여기서 돌림, reused: 같은 HEAD·main 기록, carried: rebase 앞 기록을 이어 씀 (M24)
      note({ mode: carried ? 'carried' : record.reused ? 'reused' : 'ran', plan: planText(record.plan), ...(record.reused ? {} : record.took) });
    } catch (error) {
      if (error instanceof TaskError) {
        note({ mode: 'ran', failed: true, ...(error.plan ? { plan: planText(error.plan) } : {}), ...(error.took ?? {}) });
        return result('check-failed', error.message, { resolved: [...resolved], retries });
      }
      throw error;
    }

    step('merge', 'main에 병합, push', { attempt });
    try {
      const merge = mergeAndPush(ctx, log, { fetchMaxAgeMs: FETCH_REUSE_MS, runs: pendingRuns(dir), step: (kind, detail) => step(kind, kind, { attempt, ...detail }) });
      return result('landed', `main ${short(merge)}에 반영했습니다`, { merge, resolved: [...resolved], retries });
    } catch (error) {
      if (!(error instanceof MainMovedError)) throw error;
      note({ moved: true });
      if (attempt >= MAIN_MOVED_TRIES) {
        return result('blocked', `${error.message}. ${MAIN_MOVED_TRIES}번 다시 했지만 그때마다 main이 움직였습니다. 조금 뒤 다시 enqueue`, { retries });
      }
      log(`[${branch}] ${error.message}. 새 main 위에서 다시 합니다 (${attempt + 1}/${MAIN_MOVED_TRIES})`);
    }
  }
}

/**
 * 세션(enqueue)이 rebase 전 HEAD로 통과한 check를 rebase 뒤 HEAD·새 main으로 옮겨 적는다 (M24).
 * 그사이 main이 브랜치와 닿지 않는 자리만 바꿨을 때만(`checkCarries`). 그러면 아래 check가 기록을 그대로 써서
 * 잠금 안에서 테스트를 다시 돌리지 않는다. 덧붙이기 문서를 자동으로 풀었으면 합친 꼴을 봐야 하니 옮기지 않는다.
 */
function carryCheck({ dir, top, branch, before, tip, rebase, folders, now, log }) {
  const prior = readCheck(dir, branch);
  if (!prior || prior.head !== before || prior.main === tip || rebase.resolved.length > 0) return false;
  const head = revParse('HEAD', top);
  const files = changedFiles(tip, head, top);
  const mainFiles = changedFiles(prior.main, tip, top);
  if (!checkCarries(files, mainFiles, folders)) {
    log(`[${branch}] 통과한 check 뒤 main이 이 브랜치와 닿는 곳을 바꿔(${mainFiles.length}개 파일) check를 다시 돌립니다`);
    return false;
  }
  writeCheck(dir, branch, { ...prior, head, main: tip, files, carried: { from: prior.main, mainFiles: mainFiles.length }, at: now() });
  log(`[${branch}] 통과한 check를 이어 씁니다: 그사이 main은 닿지 않는 곳만 바꿨습니다 (${mainFiles.length}개 파일)`);
  return true;
}

/**
 * 미리 check의 sync가 main을 깨끗이 합칠 수 있는지 (merge-tree로 작업 파일 없이 본다).
 * 부딪히면 미리 check를 건너뛰고 에이전트에게 맡긴다: 에이전트의 rebase가 덧붙이기 문서를 풀거나 양쪽 요약을 남긴다
 */
function mergesCleanly(ctx) {
  const base = landingBase(ctx.mainRoot);
  if (isAncestor(base, 'HEAD', ctx.top)) return true;
  return tryGit(['merge-tree', '--write-tree', '--no-messages', base, 'HEAD'], ctx.top) !== null;
}

/** 테스트 범위를 짧은 글로: 'all' | 'snake' | 'gitflow+shared' | 'none' */
export function planText(plan) {
  if (!plan) return null;
  return plan.kind === 'only' ? plan.names.join('+') : plan.kind;
}

/** land.log 한 줄: 브랜치, 결과, 다시 한 횟수, 메시지 첫 줄과 충돌 파일 */
export function landLogLine(result) {
  const parts = [result.branch, result.status];
  if (result.retries) parts.push(`retries=${result.retries}`);
  // 단계별 걸린 시간(초): 어디서 늦었는지 나중에 본다 (2026-12-12, 15분 지연 분석)
  if (result.timings) parts.push(`took=${Object.entries(result.timings).map(([key, ms]) => `${key}:${Math.round(ms / 1000)}s`).join(',')}`);
  if (result.files?.length) parts.push(`files=${result.files.join(',')}`);
  parts.push(String(result.message ?? '').split('\n')[0]);
  return parts.join(' ');
}

// ---------- 대기열 ----------

/**
 * 잠금을 쥔 채 대기열을 하나씩 처리한다. 처리한 결과들.
 * 자기 브랜치(owner)를 반영한 뒤 다음 차례가 기다리는 명령(wait)의 것이면 거기서 멈춘다: 그 명령이 잠금을 이어받고,
 * 이 명령은 정리하고 끝난다. 넣기만 한(--no-wait) 차례는 끝까지 대신 처리한다.
 */
async function drainQueue(options, owner) {
  const { dir, log, lockPath, now } = options;
  const results = [];
  for (;;) {
    const [ticket] = readQueue(dir, LAND_QUEUE);
    if (!ticket) return results;
    if (owner && readResult(dir, owner) && ticket.wait !== false) return results;
    const { branch } = ticket;
    const recorder = runRecorder(now);
    // 지금 단계 (M27): enqueue한 세션이 적은 미리 check·대기에 이어 쓴다
    const progress = progressTracker(dir, branch, { clock: now });
    const substep = (name, detail) => progress.note(detail ? `${name}: ${detail}` : name);
    const step = (kind, label, detail) => {
      recorder.start(kind, detail);
      progress.set('agent', kind, label === kind ? null : label);
      touchLock(lockPath, { branch: `agent ${branch}: ${label}` });
      log(`[${branch}] ${label}`);
    };
    let result;
    try {
      result = await landBranch(branch, { ...options, step, substep, note: recorder.note });
    } catch (error) {
      result = { branch, status: error instanceof TaskError ? 'blocked' : 'error', message: error.message, at: now() };
    }
    recorder.done();
    writeResult(dir, branch, result);
    // wait: 대기열에 들어와 이 에이전트가 집을 때까지
    result.timings = { wait: Math.max(0, recorder.began - (ticket.since ?? recorder.began)), ...recorder.timings() };
    appendLog(join(dir, 'land.log'), landLogLine(result));
    // 랜딩 기록 (M25): 다음 랜딩 커밋에 실린다
    keepRun(dir, runEntry({ id: runId(), branch, queuedAt: ticket.since, startedAt: recorder.began, endedAt: now(), result, precheck: ticket.precheck, steps: recorder.steps() }));
    leaveQueue(dir, branch, LAND_QUEUE);
    progress.clear();
    log(`[${branch}] ${result.status}: ${result.message}`);
    results.push(result);
  }
}

/**
 * npm run task:enqueue: 이 워크트리의 브랜치를 랜딩 대기열에 넣는다. 잠금이 비면 이 명령이 에이전트가 되어 대기열을 끝까지 비우고,
 * 다른 명령이 에이전트이면 `wait`일 때 자기 결과가 나올 때까지 기다린다 (그 에이전트가 죽으면 잠금이 풀려 이어받는다).
 * 결과가 landed면 이 워크트리를 정리한다. 돌려주는 것: 결과 | { queued: true }
 */
export async function enqueueTask({
  cwd = process.cwd(),
  wait = true,
  pollMs = 5000,
  timeoutMs = 3 * 60 * 60 * 1000,
  runner,
  folders = contentFolders(),
  assetsPending = (root, branch) => branchAssetsPending({ root, branch }),
  checkPort = portInUse,
  cleanupMode = 'auto',
  precheck = true,
  now = () => Date.now(),
  log = console.log,
} = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const lockPath = join(ctx.dir, 'lock');
  const cleanup = () => cleanupTask(ctx, { checkPort, mode: cleanupMode, deleteBranch: 'merged', log });
  const agent = { mainRoot: ctx.mainRoot, dir: ctx.dir, lockPath, runner, folders, assetsPending, now, log };
  if (isAncestor(revParse('HEAD', ctx.top), landingBase(ctx.mainRoot), ctx.mainRoot)) {
    log(`${ctx.branch}는 이미 main에 들어 있습니다. 정리만 합니다`);
    await cleanup();
    return { branch: ctx.branch, status: 'landed', already: true };
  }
  const dirty = dirtyFiles(ctx.top);
  if (dirty.length > 0) throw new TaskError(`커밋 안 한 변경이 있습니다: ${dirty.join(', ')}. 경로를 골라 커밋한 뒤 다시`);
  if (changedFiles(landingBase(ctx.mainRoot), 'HEAD', ctx.top).length === 0) throw new TaskError('main과 다른 변경이 없습니다');
  // 미리 check (M24): 줄에 서기 전에 이 세션이 잠금 밖에서 테스트·빌드를 끝낸다. 세션끼리 동시에 돌고,
  // 에이전트는 잠금 안에서 rebase·병합·push만 한다 (check는 기록을 이어 쓴다). 이미 줄에 있으면 에이전트가 이 워크트리를 만질 수 있어 건너뛴다
  const queued = readQueue(ctx.dir, LAND_QUEUE).some((item) => item.branch === ctx.branch);
  // 미리 check가 한 일과 걸린 시간 (랜딩 기록 M25). 대기열 표에 실어 에이전트가 기록에 넣는다
  let prechecked;
  // 지금 단계 (M27): 이미 줄에 있으면 에이전트가 적고 있을 수 있어 건드리지 않는다
  const progress = queued ? null : progressTracker(ctx.dir, ctx.branch, { clock: now, fresh: true });
  if (!precheck) prechecked = { mode: 'off' };
  else if (queued) prechecked = { mode: 'skipped', reason: 'queued' };
  else if (!mergesCleanly(ctx)) prechecked = { mode: 'skipped', reason: 'conflict' };
  else {
    log('미리 check (잠금 밖, 바뀐 곳 테스트·빌드)');
    const began = now();
    try {
      const record = checkTask({ cwd: ctx.top, serial: true, reuse: true, runner, folders, assetsPending, onStep: (name, detail) => progress.set('precheck', name, detail), log });
      prechecked = { mode: record.reused ? 'reused' : 'ran', plan: planText(record.plan), ms: now() - began, ...(record.reused ? {} : record.took) };
    } catch (error) {
      if (!(error instanceof TaskError)) throw error;
      const ended = now();
      const failed = { mode: 'ran', failed: true, ms: ended - began, ...(error.plan ? { plan: planText(error.plan) } : {}), ...(error.took ?? {}) };
      const result = { branch: ctx.branch, status: 'check-failed', message: error.message, at: ended };
      // 줄에 서지 않았지만 기록은 남긴다: 대기·단계 없이 미리 check만
      keepRun(ctx.dir, runEntry({ id: runId(), branch: ctx.branch, queuedAt: null, startedAt: began, endedAt: ended, result, precheck: failed, steps: [] }));
      progress.clear();
      log(`결과: 반영하지 않았습니다 (check-failed). ${error.message}`);
      return result;
    }
  }
  removeResult(ctx.dir, ctx.branch);
  // 번호표보다 먼저 적는다: 번호표를 받자마자 다른 에이전트가 집어 'agent'로 고쳐 쓸 수 있다
  progress?.set('queue', 'wait');
  const ticket = takeTicket(ctx.dir, ctx.branch, { ...LAND_QUEUE, path: ctx.top, wait, precheck: prechecked, now: now() });
  log(`랜딩 대기열 ${ticket.position + 1}번째에 넣었습니다${ticket.ahead.length > 0 ? ` (앞: ${ticket.ahead.join(', ')})` : ''}`);
  const started = now();
  for (;;) {
    const found = readResult(ctx.dir, ctx.branch);
    if (found) {
      if (found.status === 'landed' || found.status === 'already') {
        log(`결과: ${found.message}`);
        await cleanup();
        return { ...found, status: 'landed' };
      }
      log(`결과: 반영하지 않았습니다 (${found.status}). ${found.message}`);
      return found;
    }
    const lock = tryLock(lockPath, { branch: `agent ${ctx.branch}` });
    if (lock.release) {
      try {
        // 대기열에서 빠졌는데 결과도 없으면 (다른 명령이 지웠다) 다시 넣는다.
        if (!readQueue(ctx.dir, LAND_QUEUE).some((item) => item.branch === ctx.branch) && !readResult(ctx.dir, ctx.branch)) {
          takeTicket(ctx.dir, ctx.branch, { ...LAND_QUEUE, path: ctx.top, wait, now: now() });
        }
        log('랜딩 에이전트가 되어 대기열을 비웁니다');
        await drainQueue(agent, ctx.branch);
      } finally {
        lock.release();
      }
      continue;
    }
    if (!wait) {
      log(`${lock.holder?.branch ?? '다른 에이전트'}가 대기열을 처리하는 중이라 그쪽이 반영합니다. 결과는 npm run task:status, 기다리려면 npm run task:enqueue`);
      return { queued: true };
    }
    if (now() - started > timeoutMs) {
      log(`${Math.round(timeoutMs / 60_000)}분을 기다렸지만 결과가 없습니다. npm run task:status로 보고 다시 npm run task:enqueue`);
      return { queued: true };
    }
    await sleep(pollMs);
  }
}
