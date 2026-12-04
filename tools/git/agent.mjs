// 랜딩 에이전트 (docs/analysis/gitFlow.md "랜딩 에이전트"). npm run task:enqueue가 부른다.
// 세션은 브랜치를 대기열에 넣기만 한다. 반영 잠금(lock)이 비어 있으면 그 세션의 명령이 에이전트가 되어 대기열을 끝까지 비운다.
// 상주 프로세스는 없다 (M1, 2026-12-05 사용자 결정). 기다리는 세션은 자기 결과가 나올 때까지 몇 초마다 본다.
// 브랜치마다 (잠금 안에서, 하나씩):
//   1. fetch, 원래 폴더 main 따라잡기
//   2. 그 브랜치 워크트리에서 main 위로 rebase. .md 파일에서 양쪽이 같은 자리에 줄을 덧붙이기만 한 충돌은 양쪽을 다 살려 풀고,
//      그 밖의 충돌이면 rebase를 되돌리고 양쪽 커밋 요약을 결과에 남긴다 (브랜치는 그대로)
//   3. check (테스트 파일을 하나씩 돌리는 직렬 테스트, build). 실패하면 멈춘다
//   4. main에 --no-ff 병합, push (mergeAndPush). 종료 코드를 보고 다음 단계로 간다
//   5. 배포 워크플로를 gh run watch로 기다린다
//   6. 성공하면 배포된 사이트에서 브랜치가 건드린 콘텐츠를 Playwright로 열어 스크린샷 (git 밖 .git/gameblog/landing/)
//   7. docs/landing-log.md에 한 줄 ([skip ci] 커밋으로 push)
// 사이트에 문제가 보여도 main을 되돌리지 않고 결과·기록에 알리기만 한다 (2026-12-05 사용자 결정).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { branchAssetsPending } from '../assets/cli.mjs';
import { contentFolders } from '../test/projects.mjs';
import { areaOf } from './scope.mjs';
import {
  LAND_QUEUE, branchOf, branchSlug, git, leaveQueue, readJson, readQueue, readResult, readTasks, removeResult, takeTicket, topicOf,
  touchLock, tryGit, tryLock, worktreesHome, writeJson, writeResult,
} from './state.mjs';
import {
  LAND_ENV, TaskError, catchUpMain, changedFiles, checkTask, cleanupTask, contentIdOf, context, dirtyFiles, fetchOrigin, hasOrigin, isAncestor,
  mergeAndPush, portInUse, requireWorktree, revParse,
} from './task.mjs';

/** 배포 워크플로 파일 (.github/workflows/) */
export const DEPLOY_WORKFLOW = 'deploy.yml';
/** 랜딩 기록 (원래 폴더 기준) */
export const LANDING_LOG = 'docs/landing-log.md';
/** 세션이 워크트리에 써 두는 열어 볼 주소 파일 (git 무시) */
export const LANDING_FILE = '.landing.json';
/** 배포된 사이트 주소를 정하는 환경 변수 (없으면 gh api로 GitHub Pages 주소를 묻는다) */
export const SITE_URL_ENV = 'GAMEBLOG_SITE_URL';
/** 브랜치 하나에서 스크린샷을 찍을 주소 수 */
const MAX_PAGES = 3;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const short = (sha) => (sha ? sha.slice(0, 7) : '-');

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
 * 워크트리의 브랜치를 main 위로 rebase 한다.
 * 돌려주는 것: { rebased, resolved: [자동으로 푼 파일] } | { conflict: { files, summary } } (이때 rebase는 되돌려져 브랜치가 그대로다)
 */
export function rebaseBranch(top, main) {
  const head = revParse('HEAD', top);
  if (isAncestor(main, head, top)) return { rebased: false, resolved: [] };
  const mergeBase = git(['merge-base', main, head], top);
  const env = { GIT_EDITOR: 'true' };
  const resolved = new Set();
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
      return { conflict: { files: hard, summary: conflictSummary(top, hard, { mergeBase, main, branch: head }) } };
    }
    for (const file of conflicted) resolved.add(file);
    done = tryGit(['rebase', '--continue'], top, { env }) !== null;
  }
  if (!done) {
    tryGit(['rebase', '--abort'], top);
    throw new TaskError('rebase를 마치지 못해 되돌렸습니다');
  }
  return { rebased: true, resolved: [...resolved] };
}

// ---------- 배포된 사이트 ----------

/**
 * 스크린샷을 찍을 주소(사이트 기준 상대 주소, '?game=chess' 꼴). 차례:
 * 워크트리의 .landing.json({ "pages": [...] } 또는 { "page": "..." }) → 커밋 메시지의 `Landing-Page: <주소>` 줄 →
 * 바뀐 게임(?game=<id>)·씬(?scene=<id>) 폴더 → 메인 페이지('').
 */
export function landingPages({ top, base, folders }) {
  const file = join(top, LANDING_FILE);
  if (existsSync(file)) {
    const data = readJson(file, {});
    const pages = [data.pages ?? data.page].flat().filter((page) => typeof page === 'string');
    if (pages.length > 0) return pages.slice(0, MAX_PAGES);
  }
  const messages = tryGit(['log', '--format=%B', `${base}..HEAD`], top) ?? '';
  const trailers = [...messages.matchAll(/^Landing-Page:[ \t]*(\S*)[ \t]*$/gm)].map((match) => match[1]);
  if (trailers.length > 0) return [...new Set(trailers)].slice(0, MAX_PAGES);
  const pages = [];
  for (const area of new Set(changedFiles(base, 'HEAD', top).map((path) => areaOf(path, folders)))) {
    const [type, folder] = area.split(':');
    if (type === 'game') pages.push(`?game=${contentIdOf('game', folder, top)}`);
    if (type === 'content') pages.push(`?scene=${contentIdOf('content', folder, top)}`);
  }
  return pages.length > 0 ? pages.slice(0, MAX_PAGES) : [''];
}

/** 사이트 주소 + 상대 주소. 캐시를 피하려고 landing=<커밋>을 붙인다 */
export function pageUrl(site, page, sha) {
  const url = new URL(page, site);
  url.searchParams.set('landing', short(sha));
  return url.href;
}

/** 배포된 사이트 주소: GAMEBLOG_SITE_URL → 저장해 둔 값 → gh api (GitHub Pages). 모르면 null */
export function defaultSiteUrl({ mainRoot, dir }) {
  if (process.env[SITE_URL_ENV]) return process.env[SITE_URL_ENV];
  const saved = readJson(join(dir, 'site.json'), null);
  if (saved?.url) return saved.url;
  const result = spawnSync('gh', ['api', 'repos/{owner}/{repo}/pages', '--jq', '.html_url'], { cwd: mainRoot, encoding: 'utf8' });
  const url = result.status === 0 ? result.stdout.trim() : '';
  if (!url) return null;
  writeJson(join(dir, 'site.json'), { url });
  return url;
}

/** 머지 커밋의 배포 워크플로를 찾아 끝날 때까지 기다린다: { status: 'success' | 'failure' | … | 'missing' | 'skipped', url } */
export async function defaultWatchDeploy({ sha, mainRoot, log, pollMs = 5000, findTimeoutMs = 3 * 60_000 }) {
  if (spawnSync('gh', ['--version'], { encoding: 'utf8' }).status !== 0) return { status: 'skipped', message: 'gh가 없습니다' };
  const deadline = Date.now() + findTimeoutMs;
  let run = null;
  while (!run && Date.now() < deadline) {
    const list = spawnSync('gh', ['run', 'list', '--workflow', DEPLOY_WORKFLOW, '--commit', sha, '--json', 'databaseId,url', '-L', '1'], { cwd: mainRoot, encoding: 'utf8' });
    if (list.status === 0) run = JSON.parse(list.stdout || '[]')[0] ?? null;
    if (!run) await sleep(pollMs);
  }
  if (!run) return { status: 'missing', message: `${short(sha)}의 배포 워크플로를 ${findTimeoutMs / 1000}초 안에 찾지 못했습니다` };
  log(`배포 워크플로를 기다립니다: ${run.url}`);
  const watch = spawnSync('gh', ['run', 'watch', String(run.databaseId), '--exit-status', '--interval', '10'], { cwd: mainRoot, encoding: 'utf8' });
  const view = spawnSync('gh', ['run', 'view', String(run.databaseId), '--json', 'conclusion'], { cwd: mainRoot, encoding: 'utf8' });
  let conclusion = null;
  try {
    conclusion = JSON.parse(view.stdout || '{}').conclusion || null;
  } catch {
    // 아래에서 watch 종료 코드로 정한다
  }
  return { status: conclusion ?? (watch.status === 0 ? 'success' : 'failure'), url: run.url };
}

/** PNG가 거의 한 가지 색뿐인지 (빈 화면·검은 화면). 브라우저에서 줄여 그려 본다 */
async function isBlank(browser, png) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, 64, 64);
      const data = context.getImageData(0, 0, 64, 64).data;
      const min = [255, 255, 255];
      const max = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], data[i + k]);
          max[k] = Math.max(max[k], data[i + k]);
        }
      }
      return max.every((value, k) => value - min[k] < 8);
    }, png.toString('base64'));
  } finally {
    await page.close();
  }
}

/**
 * 배포된 주소를 Playwright(Chromium, 화면 없이)로 열어 스크린샷을 찍는다.
 * 문제(problems): 열리지 않음·HTTP 400 이상·페이지 오류(예외)·한 가지 색뿐인 화면. 콘솔 오류는 경고(warnings)로만 남긴다.
 */
export async function defaultCheckSite({ url, screenshot, settleMs = 5000 }) {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    return { ok: false, skipped: true, problems: ['playwright가 없습니다 (원래 폴더에서 npm install 뒤 npx playwright install chromium)'], warnings: [] };
  }
  // WebGL을 GPU 없이 그리게 한다.
  const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const problems = [];
  const warnings = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (error) => problems.push(`페이지 오류: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') warnings.push(message.text());
    });
    let response = null;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    } catch (error) {
      problems.push(`열지 못했습니다: ${error.message.split('\n')[0]}`);
    }
    if (response && response.status() >= 400) problems.push(`HTTP ${response.status()}`);
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(settleMs);
    mkdirSync(dirname(screenshot), { recursive: true });
    const png = await page.screenshot({ path: screenshot });
    if (await isBlank(browser, png)) problems.push('화면이 한 가지 색뿐입니다');
  } finally {
    await browser.close();
  }
  return { ok: problems.length === 0, problems: problems.slice(0, 5), warnings: warnings.slice(0, 5), screenshot };
}

// ---------- 랜딩 기록 ----------

const LOG_HEADER = `# 랜딩 기록

랜딩 에이전트(\`npm run task:enqueue\`, [analysis/gitFlow.md](analysis/gitFlow.md) "랜딩 에이전트")가 main에 반영할 때마다 한 줄을 덧붙인다. 스크린샷은 git 밖(원래 폴더의 \`.git/gameblog/landing/\`)에 있다.

| 시각 | 브랜치 | 커밋 | 배포(CI) | 사이트 | 스크린샷 |
|---|---|---|---|---|---|
`;

const cell = (text) => String(text ?? '-').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const stamp = (at) => {
  const date = new Date(at);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** 랜딩 기록 한 줄 */
export function landingRow({ at, branch, merge, deploy, site, screenshots }) {
  const siteText = site.skipped ? `확인 못 함: ${site.problems.join(', ') || '배포 실패'}` : site.ok ? '정상' : `문제: ${site.problems.join(', ')}`;
  return `| ${stamp(at)} | ${cell(branch)} | ${short(merge)} | ${cell(deploy.status)} | ${cell(siteText)} | ${cell(screenshots.join('<br>') || '-')} |`;
}

/** 원래 폴더의 main에 랜딩 기록 한 줄을 커밋하고 push한다 ([skip ci]: 배포를 다시 돌리지 않는다). 했으면 true */
export function appendLandingLog({ mainRoot, branch, row, log }) {
  if (dirtyFiles(mainRoot).includes(LANDING_LOG)) {
    log(`알림: 원래 폴더의 ${LANDING_LOG}에 커밋 안 한 변경이 있어 기록하지 않았습니다. 줄: ${row}`);
    return false;
  }
  const file = join(mainRoot, LANDING_LOG);
  const before = existsSync(file) ? readFileSync(file, 'utf8') : LOG_HEADER;
  const tip = revParse('main', mainRoot);
  writeFileSync(file, `${before.replace(/\n*$/, '\n')}${row}\n`);
  try {
    git(['add', '--', LANDING_LOG], mainRoot);
    git(['commit', '-q', '-m', `Log landing of ${branch} [skip ci]`, '--', LANDING_LOG], mainRoot, { env: LAND_ENV });
    if (hasOrigin(mainRoot)) git(['push', '--quiet', 'origin', 'main'], mainRoot, { env: LAND_ENV });
    return true;
  } catch (error) {
    tryGit(['reset', '-q', '--keep', tip], mainRoot, { env: LAND_ENV });
    if (tryGit(['checkout', tip, '--', LANDING_LOG], mainRoot) === null) rmSync(file, { force: true });
    tryGit(['reset', '-q', '--', LANDING_LOG], mainRoot);
    log(`알림: 랜딩 기록을 커밋·push하지 못해 되돌렸습니다 (${error.message.split('\n')[0]}). 줄: ${row}`);
    return false;
  }
}

// ---------- 브랜치 하나 ----------

/** 대기열의 브랜치 하나를 반영한다. 결과 { branch, status, message, … }. status: landed | already | conflict | check-failed | blocked */
async function landBranch(branch, options) {
  const { mainRoot, dir, log, step, now } = options;
  const result = (status, message, extra = {}) => ({ branch, status, message, at: now(), ...extra });
  const top = readTasks(dir)[branch]?.path ?? join(worktreesHome(mainRoot), topicOf(branch));
  if (!existsSync(top)) return result('blocked', `워크트리가 없습니다: ${top}`);
  if (branchOf(top) !== branch) return result('blocked', `워크트리(${top})가 ${branch}가 아닙니다`);
  const dirty = dirtyFiles(top);
  if (dirty.length > 0) return result('blocked', `커밋 안 한 변경이 있습니다: ${dirty.join(', ')}`);
  const ctx = { top, mainRoot, dir, branch };

  step('fetch, main 따라잡기');
  fetchOrigin(mainRoot);
  const tip = catchUpMain(mainRoot);
  if (isAncestor(revParse('HEAD', top), tip, mainRoot)) return result('already', '이미 main에 들어 있습니다');

  step(`main(${short(tip)}) 위로 rebase`);
  const rebase = rebaseBranch(top, tip);
  if (rebase.conflict) {
    return result('conflict', `main과 부딪혀 rebase를 되돌렸습니다 (브랜치는 그대로). 이 워크트리에서 npm run task:sync로 풀고 다시 enqueue\n${rebase.conflict.summary}`, { files: rebase.conflict.files });
  }
  if (rebase.resolved.length > 0) log(`[${branch}] 덧붙이기끼리 부딪힌 문서를 양쪽 다 살려 풀었습니다: ${rebase.resolved.join(', ')}`);

  step('check (직렬 테스트, build)');
  try {
    checkTask({ cwd: top, serial: true, runner: options.runner, folders: options.folders, assetsPending: options.assetsPending, log });
  } catch (error) {
    if (error instanceof TaskError) return result('check-failed', error.message, { resolved: rebase.resolved });
    throw error;
  }

  step('main에 병합, push');
  const merge = mergeAndPush(ctx, log);
  const pages = landingPages({ top, base: tip, folders: options.folders });

  step('배포 워크플로 기다리기');
  const deploy = await options.watchDeploy({ sha: merge, mainRoot, log });
  let site = { ok: false, skipped: true, problems: [], warnings: [] };
  const screenshots = [];
  if (deploy.status === 'success') {
    step('배포된 사이트 확인');
    const base = options.siteUrl({ mainRoot, dir });
    if (!base) site = { ok: false, skipped: true, problems: [`사이트 주소를 모릅니다 (${SITE_URL_ENV})`], warnings: [] };
    else {
      site = { ok: true, skipped: false, problems: [], warnings: [] };
      for (const [index, page] of pages.entries()) {
        const shot = join(dir, 'landing', `${branchSlug(branch)}-${short(merge)}${index > 0 ? `-${index}` : ''}.png`);
        const url = pageUrl(base, page, merge);
        const one = await options.checkSite({ url, screenshot: shot, log });
        if (existsSync(shot)) screenshots.push(relative(mainRoot, shot).split('\\').join('/'));
        site.ok &&= one.ok;
        site.skipped ||= Boolean(one.skipped);
        site.problems.push(...one.problems.map((problem) => (pages.length > 1 ? `${page || '/'}: ${problem}` : problem)));
        site.warnings.push(...one.warnings);
      }
    }
  }

  step('랜딩 기록');
  const at = now();
  const logged = appendLandingLog({ mainRoot, branch, row: landingRow({ at, branch, merge, deploy, site, screenshots }), log });
  const siteText = site.skipped ? '확인 못 함' : site.ok ? '정상' : `문제 (${site.problems.join(', ')})`;
  const message = `main ${short(merge)}에 반영했습니다. 배포 ${deploy.status}${deploy.url ? ` (${deploy.url})` : ''}, 사이트 ${siteText}`;
  return result('landed', message, { merge, deploy, site, pages, screenshots, resolved: rebase.resolved, logged });
}

// ---------- 대기열 ----------

/** 잠금을 쥔 채 대기열이 빌 때까지 하나씩 처리한다. 처리한 결과들 */
async function drainQueue(options) {
  const { dir, log, lockPath, now } = options;
  const results = [];
  for (;;) {
    const [ticket] = readQueue(dir, LAND_QUEUE);
    if (!ticket) return results;
    const { branch } = ticket;
    const step = (name) => {
      touchLock(lockPath, { branch: `agent ${branch}: ${name}` });
      log(`[${branch}] ${name}`);
    };
    let result;
    try {
      result = await landBranch(branch, { ...options, step });
    } catch (error) {
      result = { branch, status: error instanceof TaskError ? 'blocked' : 'error', message: error.message, at: now() };
    }
    writeResult(dir, branch, result);
    leaveQueue(dir, branch, LAND_QUEUE);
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
  watchDeploy = defaultWatchDeploy,
  checkSite = defaultCheckSite,
  siteUrl = defaultSiteUrl,
  checkPort = portInUse,
  cleanupMode = 'auto',
  now = () => Date.now(),
  log = console.log,
} = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const lockPath = join(ctx.dir, 'lock');
  const cleanup = () => cleanupTask(ctx, { checkPort, mode: cleanupMode, deleteBranch: 'merged', log });
  if (isAncestor(revParse('HEAD', ctx.top), 'main', ctx.mainRoot)) {
    log(`${ctx.branch}는 이미 main에 들어 있습니다. 정리만 합니다`);
    await cleanup();
    return { branch: ctx.branch, status: 'landed', already: true };
  }
  const dirty = dirtyFiles(ctx.top);
  if (dirty.length > 0) throw new TaskError(`커밋 안 한 변경이 있습니다: ${dirty.join(', ')}. 경로를 골라 커밋한 뒤 다시`);
  if (changedFiles('main', 'HEAD', ctx.top).length === 0) throw new TaskError('main과 다른 변경이 없습니다');
  removeResult(ctx.dir, ctx.branch);
  const ticket = takeTicket(ctx.dir, ctx.branch, { ...LAND_QUEUE, path: ctx.top, now: now() });
  log(`랜딩 대기열 ${ticket.position + 1}번째에 넣었습니다${ticket.ahead.length > 0 ? ` (앞: ${ticket.ahead.join(', ')})` : ''}`);
  const agent = { mainRoot: ctx.mainRoot, dir: ctx.dir, lockPath, runner, folders, assetsPending, watchDeploy, checkSite, siteUrl, now, log };
  const started = now();
  for (;;) {
    const result = readResult(ctx.dir, ctx.branch);
    if (result) {
      if (result.status === 'landed' || result.status === 'already') {
        log(`결과: ${result.message}`);
        await cleanup();
        return { ...result, status: 'landed' };
      }
      log(`결과: 반영하지 않았습니다 (${result.status}). ${result.message}`);
      return result;
    }
    const lock = tryLock(lockPath, { branch: `agent ${ctx.branch}` });
    if (lock.release) {
      try {
        // 대기열에서 빠졌는데 결과도 없으면 (다른 명령이 지웠다) 다시 넣는다.
        if (!readQueue(ctx.dir, LAND_QUEUE).some((item) => item.branch === ctx.branch) && !readResult(ctx.dir, ctx.branch)) {
          takeTicket(ctx.dir, ctx.branch, { ...LAND_QUEUE, path: ctx.top, now: now() });
        }
        log('랜딩 에이전트가 되어 대기열을 비웁니다');
        await drainQueue(agent);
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
