// 편집 환경 한 줄 실행기: npm run edit -- [콘텐츠] [--layout] [--topic <주제>] [--no-open]
// (docs/tools/editor.md "실행하기", docs/dev/environments.md)
// 셰이더 편집기와 배치 조정 앱을 이 명령 하나로 연다 (2026-12-14 사용자 요청 "하나로 합쳐줘", 전에는 `npm run layout`이 따로 있었다).
// 콘텐츠를 주지 않고 터미널에서 돌리면 번호 메뉴(`menu.mjs`) 하나로 콘텐츠와 화면(셰이더 편집기·배치 앱)을 고른다.
// 개발 서버를 띄우고(이미 떠 있으면 그대로 쓴다) 콘텐츠 편집기 주소(`?content=<id>&edit`)를 브라우저로,
// `--layout`이나 메뉴에서 배치 앱을 고르면 `layout.html?content=<id>`를 앱 창(`layout.mjs`)으로 연다.
//   - 원래 폴더에서(기본): 원래 폴더 서버(포트 25173). 값 파일을 저장하고 편집기의 "main에 반영"으로 바로 반영한다 (M22).
//   - 작업 워크트리에서: 미리 보기 자리(포트 25180)를 받아 그 워크트리의 서버를 띄운다. 저장은 그 워크트리 파일에, 반영은 커밋 뒤 task:enqueue.
//   - 원래 폴더에서 --topic <주제>: 코드도 같이 고칠 때. 워크트리 `feature/<주제>`를 만들거나(있으면 그대로) 그 워크트리에서 위와 같이.
// 서버를 띄우기 전에 최신 main을 받는다 (원래 폴더는 main 빨리 감기, 워크트리는 `resume.mjs`).
// 이 명령이 띄운 서버는 Ctrl+C로 끄고, 받은 미리 보기 자리도 그때 돌려준다.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TaskError, context, portInUse, startTask } from '../git/task.mjs';
import { BRANCH_PATTERN, PREVIEW_IDLE_MS, PREVIEW_PORT, claimPreview, releasePreview, touchPreview, worktreesHome } from '../git/state.mjs';
import { layoutUrl, openAppWindow } from './layout.mjs';
import { askChoice, contentChoices, readLayoutIds } from './menu.mjs';
import { catchUpView, resumeSync } from './resume.mjs';
import { SlotError, slotCommand } from './slot.mjs';

/** 원래 폴더 서버 포트 (.claude/launch.json `gameblog`) */
export const MAIN_PORT = 25173;
/** 메인 페이지(게임기 보기)를 고르는 이름 */
export const HOME_ID = 'home';

export class EditError extends Error {}
const fail = (message) => {
  throw new EditError(message);
};

/** 명령 인자: { id, layout, topic, open }. 콘텐츠를 안 주면 id는 null (메뉴로 고르거나 메인 페이지). `layout`은 배치 앱으로 열기 */
export function parseArgs(argv) {
  const options = { id: null, layout: false, topic: null, open: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') options.open = false;
    else if (arg === '--layout') options.layout = true;
    else if (arg === '--topic') options.topic = argv[++i] ?? fail('--topic 뒤에 주제를 씁니다 (예: --topic meadow-grass)');
    else if (arg.startsWith('--')) fail(`모르는 옵션: ${arg}`);
    else options.id = arg;
  }
  return options;
}

/** contents.json의 `open`에서 편집기 주소의 쿼리를 만든다. id가 없으면 고를 수 있는 이름과 함께 멈춘다 */
export function editQuery(contents, id) {
  if (id === HOME_ID) return '?edit';
  const entries = contents.map((content) => content.open).filter((open) => open?.content);
  const found = entries.find((open) => open.content === id);
  if (!found) {
    const ids = [HOME_ID, ...entries.map((open) => open.content)];
    fail(`모르는 콘텐츠: ${id}. 고를 수 있는 이름: ${ids.join(', ')}`);
  }
  return `?content=${found.content}&edit`;
}

export const editUrl = (port, query) => `http://localhost:${port}/${query}`;

/** 배치 앱에 올라간 콘텐츠인지 본다. 아니면 고를 수 있는 이름과 함께 멈춘다 */
export function checkLayoutId(ids, id) {
  if (!ids.includes(id)) fail(`배치 앱에 없는 콘텐츠: ${id}. 배치 앱으로 열 수 있는 이름: ${ids.join(', ')} (다른 콘텐츠는 --layout 없이 편집기로)`);
  return id;
}

function readContents(root) {
  return JSON.parse(readFileSync(join(root, 'src/content/home/contents.json'), 'utf8')).contents;
}

/** 브라우저로 주소 열기. 셸을 거치지 않아 주소의 &가 깨지지 않는다 */
export function openBrowser(url) {
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).unref();
}

async function waitForPort(port, child, { timeoutMs = 60_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (child.exitCode !== null) fail(`개발 서버가 뜨지 못하고 끝났습니다 (종료 코드 ${child.exitCode})`);
    if (await portInUse(port)) return;
    await new Promise((done) => setTimeout(done, 300));
  }
  fail(`${timeoutMs / 1000}초 안에 포트 ${port}에 서버가 뜨지 않았습니다`);
}

/** 원래 폴더에서 --topic이면 워크트리를 만들거나 찾아 그 경로를 돌려준다 */
function worktreeFor(ctx, topic, log) {
  const branch = `feature/${topic}`;
  if (!BRANCH_PATTERN.test(branch)) fail('주제는 소문자·숫자·-로 씁니다 (예: --topic meadow-grass)');
  const path = join(worktreesHome(ctx.mainRoot), topic);
  if (existsSync(path)) {
    log(`있는 워크트리를 씁니다: ${path}`);
    return path;
  }
  return startTask({ branch, cwd: ctx.mainRoot, log }).path;
}

/** 서버를 띄울 계획: { port, cwd, start(), stop() } */
async function plan(options, log) {
  let ctx = context(process.cwd());
  const inMain = ctx.branch === 'main' || !ctx.branch;
  if (inMain && options.topic) ctx = context(worktreeFor(ctx, options.topic, log));
  else if (!inMain && options.topic) fail('--topic은 원래 폴더에서 씁니다. 워크트리에서는 빼고 돌립니다');

  if (ctx.branch === 'main' || !ctx.branch) {
    catchUpView(ctx, { log });
    log('원래 폴더(main) 서버 → 값을 저장하고, 다 고쳤으면 편집기의 "main에 반영"을 누릅니다');
    return {
      port: MAIN_PORT,
      root: ctx.top,
      spawnServer: () =>
        spawn(process.execPath, [join(ctx.top, 'node_modules/vite/bin/vite.js'), '--port', String(MAIN_PORT), '--strictPort'], { cwd: ctx.top, stdio: 'inherit' }),
      release: () => {},
    };
  }

  const running = await portInUse(PREVIEW_PORT);
  const result = claimPreview(ctx.dir, ctx.branch, ctx.top, { running });
  if (result.waiting !== undefined) {
    const who = result.owner ? `${result.owner.branch}가 쓰는 중 (${running ? '서버 켜짐' : `서버 꺼짐, ${PREVIEW_IDLE_MS / 60_000}분 지나면 넘겨받음`})` : '먼저 온 브랜치가 있음';
    fail(`미리 보기 자리를 받지 못했습니다: ${who}. 기다리는 ${result.waiting + 1}번째입니다. 조금 뒤 다시`);
  }
  if (result.took) log(`${result.took}의 자리를 넘겨받았습니다`);
  // 최신 main 받기 (resume.mjs). 이 워크트리 서버가 떠 있으면 열린 편집기가 옛 값을 다시 저장할 수 있어 받지 않는다.
  if (running) log('이 워크트리 서버가 이미 떠 있어 최신 main을 받지 않습니다. 받으려면 그 서버를 Ctrl+C로 끄고 다시 엽니다');
  else resumeSync(ctx, { log });
  if (!existsSync(join(ctx.top, 'node_modules/vite/bin/vite.js'))) {
    releasePreview(ctx.dir, ctx.branch);
    fail(`이 워크트리에 node_modules가 없습니다 (의존성이 main과 다름). ${ctx.top}에서 npm ci 뒤 다시 엽니다`);
  }
  log(`${ctx.branch} (${ctx.top}) → 저장은 이 워크트리의 tuning.json에`);
  return {
    port: PREVIEW_PORT,
    root: ctx.top,
    spawnServer: () => {
      const command = slotCommand({ dir: ctx.dir });
      touchPreview(ctx.dir, ctx.branch);
      return spawn(command.command, command.args, { cwd: command.cwd, env: command.env, stdio: 'inherit' });
    },
    release: () => releasePreview(ctx.dir, ctx.branch),
  };
}

/**
 * 콘텐츠를 안 줬으면 번호 메뉴 하나로 콘텐츠와 화면을 고른다 (`--layout`이면 배치 앱 콘텐츠만).
 * 터미널이 아니면 묻지 않고 메인 페이지 (`--layout`이 없으면 셰이더 편집기).
 */
async function chooseMissing(options, interactive) {
  if (options.id !== null) return;
  if (!interactive) {
    options.id = HOME_ID;
    return;
  }
  const items = contentChoices(context(process.cwd()).top, options.layout ? 'layout' : 'all').map((item) => ({ ...item, label: `${item.label}  (${item.id})` }));
  const picked = await askChoice('무엇을 열까요?', items);
  options.id = picked.id;
  options.layout = picked.mode === 'layout';
}

/** 셰이더 편집기(브라우저) 또는 배치 앱(앱 창)을 연다 */
export async function editTask({ argv = [], log = console.log, interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) } = {}) {
  const options = parseArgs(argv);
  await chooseMissing(options, interactive);
  if (options.layout) checkLayoutId(readLayoutIds(context(process.cwd()).top), options.id);
  const server = await plan(options, log);
  const url = options.layout ? layoutUrl(server.port, options.id) : editUrl(server.port, editQuery(readContents(server.root), options.id));
  const open = () => {
    log(`${options.layout ? '배치 앱' : '편집기'} → ${url}`);
    if (options.open) (options.layout ? (address) => openAppWindow(address, openBrowser) : openBrowser)(url);
  };

  if (await portInUse(server.port)) {
    log(`포트 ${server.port}에 서버가 이미 떠 있어 그대로 씁니다`);
    open();
    return;
  }

  const child = server.spawnServer();
  let stopping = false;
  let up = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
  };
  // SIGHUP: Windows에서 창(바로가기 `npm run launch` 창 포함)을 닫을 때. 받지 않으면 node가 바로 끝나 자리를 돌려주지 못한다.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, () => stop(signal === 'SIGINT' ? signal : 'SIGTERM'));
  child.on('exit', (code) => {
    // 서버가 뜨지 못했으면(포트를 남이 쥠 등) 자리는 그대로 둔다: 떠 있는 서버가 이 브랜치 것일 수 있다.
    if (up) server.release();
    log(up ? '개발 서버를 껐습니다' + (server.port === PREVIEW_PORT ? ', 미리 보기 자리를 돌려주었습니다' : '') : '개발 서버가 뜨지 못했습니다');
    process.exit(code ?? 0);
  });
  try {
    await waitForPort(server.port, child);
    up = true;
  } catch (error) {
    stop('SIGTERM');
    throw error;
  }
  open();
  log('끝내려면 Ctrl+C 또는 이 창을 닫습니다');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  editTask({ argv: process.argv.slice(2) }).catch((error) => {
    const known = error instanceof EditError || error instanceof TaskError || error instanceof SlotError;
    console.error(known ? error.message : (error.stack ?? error));
    process.exitCode = 1;
  });
}
