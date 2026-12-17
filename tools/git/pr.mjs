// npm run task:pr: 로컬 작업 브랜치를 PR로 반영한다 (docs/dev/workflow.md "PR로 반영", M28).
// 워크트리에서: 로컬에서만 되는 검사(sync, 세션별 기록, 리소스 시험 자리, updated 알림) → 브랜치 push → main으로 PR 열기(있으면 그대로)
// → CI(.github/workflows/pr.yml)가 main과 합친 꼴로 검사해 병합·배포할 때까지 기다림 → 병합되면 원래 폴더 main 맞추기, 워크트리 정리.
// 테스트·빌드는 CI가 npm test 전체로 돌린다 (Linux에서 30초 안팎, 로컬 Windows에서는 1~11분). 로컬에서도 돌리려면 --test.
// 병합 커밋·하나씩 병합·main이 움직였을 때 다시 하기는 pr.yml이 한다. 이 명령은 원격 main을 바꾸지 않는다.
import { spawnSync } from 'node:child_process';
import { contentFolders } from '../test/projects.mjs';
import { branchAssetsPending } from '../assets/cli.mjs';
import { git } from './state.mjs';
import { TaskError, checkTask, cleanupTask, context, dirtyFiles, fetchOrigin, isAncestor, mainTip, portInUse, refreshMainFolder, requireWorktree, revParse } from './task.mjs';

/** pr.yml의 작업 이름 (PR 검사 목록에서 찾는다) */
export const PR_JOB = 'land';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const FAILED = new Set(['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);

/** gh를 돌린다: { status, stdout, stderr } */
export function runGh(args, cwd) {
  const result = spawnSync('gh', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error) return { status: 1, stdout: '', stderr: result.error.message };
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

export function ghJson(gh, args, cwd) {
  const result = gh(args, cwd);
  if (result.status !== 0) throw new TaskError(`gh ${args.slice(0, 2).join(' ')}에 실패했습니다: ${result.stderr.trim() || result.stdout.trim()}`);
  return JSON.parse(result.stdout || 'null');
}

const PR_FIELDS = 'number,url,state,isDraft,headRefOid,mergeCommit,statusCheckRollup';

/** 이 브랜치의 열린 PR. 없으면 null */
export function findPr(gh, cwd, branch) {
  const list = ghJson(gh, ['pr', 'list', '--head', branch, '--base', 'main', '--state', 'open', '--json', PR_FIELDS, '--limit', '1'], cwd);
  return list?.[0] ?? null;
}

export const viewPr = (gh, cwd, number) => ghJson(gh, ['pr', 'view', String(number), '--json', PR_FIELDS], cwd);

/** PR 검사 목록에서 pr.yml 작업의 상태: 'pending' | 'success' | 'failure' | null(아직 없음) */
export function jobState(pr) {
  const job = (pr.statusCheckRollup ?? []).find((check) => check.name === PR_JOB);
  if (!job) return null;
  if (job.status !== 'COMPLETED') return 'pending';
  if (FAILED.has(job.conclusion)) return 'failure';
  return 'success';
}

/** 이 커밋에 대한 pr.yml의 가장 새 실행 { status, conclusion, url }. 없거나 gh가 실패하면 null */
export function latestRun(gh, cwd, sha) {
  try {
    const runs = ghJson(gh, ['run', 'list', '--workflow', 'pr.yml', '--commit', sha, '--limit', '1', '--json', 'status,conclusion,url'], cwd);
    return runs?.[0] ?? null;
  } catch {
    return null;
  }
}

/** PR 제목과 본문: 브랜치의 병합 아닌 커밋들 */
export function prText(top, base, branch) {
  const subjects = git(['log', '--no-merges', '--reverse', '--format=%s', `${base}..HEAD`], top).split('\n').filter(Boolean);
  const title = subjects.length === 1 ? subjects[0] : subjects.length > 1 ? `${subjects[0]} 외 ${subjects.length - 1}개` : branch;
  const body = [`로컬 세션 \`${branch}\` (npm run task:pr). CI가 main과 합친 꼴로 검사하고, 통과하면 병합·배포한다 (초안 제외).`, '', ...subjects.map((s) => `- ${s}`), '', '🤖 Generated with [Claude Code](https://claude.com/claude-code)'].join('\n');
  return { title, body };
}

/**
 * npm run task:pr [--draft] [--test] [--no-wait].
 * 돌려주는 것: { branch, status, url, … }. status: landed(병합됨) | opened(초안이거나 기다리지 않음) | check-failed | closed | blocked | waiting(시간 넘음)
 */
export async function prTask({
  cwd = process.cwd(),
  draft = false,
  test = false,
  wait = true,
  pollMs = 15_000,
  timeoutMs = 45 * 60 * 1000,
  mergeGraceMs = 2 * 60 * 1000,
  runLookupMs = 60 * 1000,
  gh = runGh,
  runner,
  folders = contentFolders(),
  assetsPending = (root, branch) => branchAssetsPending({ root, branch }),
  checkPort = portInUse,
  cleanupMode = 'auto',
  now = () => Date.now(),
  log = console.log,
} = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const result = (status, message, extra = {}) => ({ branch: ctx.branch, status, message, ...extra });
  /** 병합된 뒤: 원래 폴더 main을 맞추고(M31, 안 되면 알리고 넘어간다) 워크트리를 정리한다 */
  const cleanup = async () => {
    await refreshMainFolder(ctx, { checkPort, log });
    await cleanupTask(ctx, { checkPort, mode: cleanupMode, deleteBranch: 'merged', log });
  };
  const dirty = dirtyFiles(ctx.top);
  if (dirty.length > 0) throw new TaskError(`커밋 안 한 변경이 있습니다: ${dirty.join(', ')}. 경로를 골라 커밋한 뒤 다시`);
  fetchOrigin(ctx.mainRoot);
  if (isAncestor(revParse('HEAD', ctx.top), mainTip(ctx.mainRoot), ctx.mainRoot)) {
    log(`${ctx.branch}는 이미 main에 들어 있습니다. 정리만 합니다`);
    await cleanup();
    return result('landed', '이미 main에 들어 있습니다', { already: true });
  }

  // 로컬에서만 되는 검사. sync가 최신 main을 합치므로 CI의 병합은 보통 부딪히지 않는다
  const checked = checkTask({ cwd: ctx.top, tests: test, serial: true, reuse: true, runner, folders, assetsPending, log });
  const head = revParse('HEAD', ctx.top);
  try {
    git(['push', '--quiet', '-u', 'origin', `HEAD:refs/heads/${ctx.branch}`], ctx.top);
  } catch (error) {
    throw new TaskError(`브랜치를 push하지 못했습니다 (원격 브랜치가 갈라졌으면 git pull로 합친 뒤 다시): ${error.message.split('\n')[0]}`);
  }
  log(`push했습니다: ${ctx.branch} ${head.slice(0, 7)}`);

  let pr = findPr(gh, ctx.top, ctx.branch);
  if (!pr) {
    const { title, body } = prText(ctx.top, checked.main, ctx.branch);
    const created = gh(['pr', 'create', '--base', 'main', '--head', ctx.branch, '--title', title, '--body', body, ...(draft ? ['--draft'] : [])], ctx.top);
    if (created.status !== 0) throw new TaskError(`PR을 열지 못했습니다: ${created.stderr.trim()}`);
    pr = findPr(gh, ctx.top, ctx.branch);
    if (!pr) throw new TaskError('PR을 열었지만 찾지 못했습니다');
    log(`PR을 열었습니다${draft ? ' (초안: 검사만 하고 병합하지 않는다)' : ''}: ${pr.url}`);
  } else log(`열린 PR에 push했습니다${pr.isDraft ? ' (초안)' : ''}: ${pr.url}`);

  if (pr.isDraft) return result('opened', '초안 PR입니다. 사용자가 "검토 준비"로 바꾸면 CI가 검사해 병합·배포한다', { url: pr.url });
  if (!wait) return result('opened', 'CI가 검사해 병합한다. 결과는 npm run task:pr로 다시 기다리거나 PR에서 본다', { url: pr.url });

  log('CI(pr.yml)가 main과 합쳐 검사하고 병합하기를 기다립니다');
  const started = now();
  let passedAt = null;
  for (;;) {
    pr = viewPr(gh, ctx.top, pr.number);
    if (pr.state === 'MERGED') {
      const merge = pr.mergeCommit?.oid;
      log(`결과: main ${merge ? merge.slice(0, 7) : ''}에 반영됐습니다 (${pr.url})`);
      fetchOrigin(ctx.mainRoot);
      await cleanup();
      return result('landed', `main ${merge?.slice(0, 7) ?? ''}에 반영됐습니다`, { url: pr.url, merge });
    }
    if (pr.state === 'CLOSED') return result('closed', 'PR이 병합되지 않고 닫혔습니다', { url: pr.url });
    if (pr.isDraft) return result('opened', '초안 PR입니다. 사용자가 "검토 준비"로 바꾸면 병합된다', { url: pr.url });
    if (pr.headRefOid === head) {
      const state = jobState(pr);
      if (state === 'failure') {
        return result('check-failed', `CI가 실패했습니다. gh run view --log-failed로 원인을 보고(main과 부딪혔으면 npm run task:sync로 풀고) 고쳐 커밋한 뒤 다시 npm run task:pr`, { url: pr.url });
      }
      // 작업이 검사 목록에 안 나타나면 워크플로 실행을 직접 본다: 워크플로 파일 오류면 작업 없이 실패로 끝난다 (2026-12-13 첫 시험에서 겪음)
      if (state === null && now() - started > runLookupMs) {
        const run = latestRun(gh, ctx.top, head);
        if (run?.status === 'completed' && run.conclusion !== 'success') {
          return result('check-failed', `CI 워크플로가 작업을 시작하지 못하고 ${run.conclusion}로 끝났습니다 (워크플로 파일 오류 등). ${run.url}을 보고 사용자에게 알린다`, { url: pr.url });
        }
      }
      // 통과했는데 병합이 안 되면(그사이 PR에 다른 push, main이 세 번 움직임 등) 오래 기다리지 않는다
      if (state === 'success') passedAt ??= now();
      if (passedAt !== null && now() - passedAt > mergeGraceMs) return result('blocked', 'CI는 통과했지만 병합되지 않았습니다. PR과 CI 기록을 보고 사용자에게 알린다', { url: pr.url });
    }
    if (now() - started > timeoutMs) return result('waiting', `${Math.round(timeoutMs / 60_000)}분을 기다렸지만 끝나지 않았습니다. 다시 npm run task:pr로 기다린다`, { url: pr.url });
    await sleep(pollMs);
  }
}

/** main으로 가는 열린 PR 한 줄씩 (status용): 브랜치, 초안, CI 상태, 주소. gh가 없거나 실패하면 [] */
export function openPrLines(gh, cwd) {
  let list;
  try {
    list = ghJson(gh, ['pr', 'list', '--base', 'main', '--state', 'open', '--json', 'headRefName,isDraft,url,statusCheckRollup', '--limit', '30'], cwd) ?? [];
  } catch {
    return [];
  }
  const names = { pending: 'CI 도는 중', success: 'CI 통과', failure: 'CI 실패' };
  return list.map((pr) => `  ${pr.headRefName}  ${pr.isDraft ? '초안' : names[jobState(pr)] ?? 'CI 전'}  ${pr.url}`);
}
