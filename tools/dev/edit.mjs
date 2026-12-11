// 편집기 한 줄 실행기: npm run edit -- [콘텐츠] [--topic <주제>] [--view] [--no-open]
// (docs/tools/editor.md "실행하기", docs/dev/environments.md)
// 콘텐츠를 주지 않고 터미널에서 돌리면 번호 메뉴(`menu.mjs`)로 ① 콘텐츠 ② 작업 자리(원래 폴더에서 --topic·--view가 없을 때)를 고른다.
// 개발 서버를 띄우고(이미 떠 있으면 그대로 쓴다) 브라우저에 콘텐츠 편집기 주소(`?content=<id>&edit`)를 연다.
//   - 작업 워크트리에서: 미리 보기 자리(포트 25180)를 받아 그 워크트리의 서버를 띄운다. 저장은 그 워크트리 tuning.json에.
//   - 원래 폴더에서 --topic <주제>: 워크트리 `feature/<주제>`를 만들거나(있으면 그대로) 그 워크트리에서 위와 같이.
//   - 원래 폴더에서 --view(또는 메뉴의 "보기만", 메뉴 없이 --topic 없음): 원래 폴더 서버(포트 25173)로 보기만 한다 (저장은 M9로 거절).
// 작업 워크트리 서버를 띄우기 전에 최신 main을 받는다 (`resume.mjs`, 원래 폴더 보기만은 main 빨리 감기).
// 이 명령이 띄운 서버는 Ctrl+C로 끄고, 받은 미리 보기 자리도 그때 돌려준다.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TaskError, context, portInUse, startTask } from '../git/task.mjs';
import { BRANCH_PATTERN, PREVIEW_IDLE_MS, PREVIEW_PORT, claimPreview, releasePreview, touchPreview, worktreesHome } from '../git/state.mjs';
import { askChoice, contentChoices, listWorktrees, placeChoices } from './menu.mjs';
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

/** 명령 인자: { id, topic, view, open }. 콘텐츠를 안 주면 id는 null (메뉴로 고르거나 메인 페이지) */
export function parseArgs(argv) {
  const options = { id: null, topic: null, view: false, open: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') options.open = false;
    else if (arg === '--view') options.view = true;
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
  if (options.topic && options.view) fail('--topic과 --view는 함께 쓰지 않습니다');
  if (inMain && options.topic) ctx = context(worktreeFor(ctx, options.topic, log));
  else if (!inMain && (options.topic || options.view)) fail('--topic·--view는 원래 폴더에서 씁니다. 워크트리에서는 빼고 돌립니다');

  if (ctx.branch === 'main' || !ctx.branch) {
    catchUpView(ctx, { log });
    log(`원래 폴더(main) 서버 → 보기만 합니다. 저장하려면 메뉴에서 작업 자리를 고르거나 --topic <주제>로 엽니다`);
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
 * 콘텐츠를 안 줬으면 번호 메뉴로 고른다 (터미널이 아니면 메인 페이지). 원래 폴더에서 작업 자리(--topic·--view)도 안 줬으면
 * 새 작업·있는 워크트리·보기만 중에 고른다. 메뉴 없이(터미널 아님) 원래 폴더면 지금처럼 보기만.
 */
async function chooseMissing(options, kind, interactive) {
  const ctx = context(process.cwd());
  if (options.id === null) {
    const items = contentChoices(ctx.top, kind).map((item) => ({ ...item, label: `${item.label}  (${item.id})` }));
    options.id = interactive ? (await askChoice('어느 콘텐츠를 열까요?', items)).id : HOME_ID;
  }
  const inMain = ctx.branch === 'main' || !ctx.branch;
  if (!inMain || options.topic || options.view || !interactive) return;
  const worktrees = listWorktrees(ctx.mainRoot, worktreesHome(ctx.mainRoot));
  const place = await askChoice('어디서 열까요? (저장은 작업 워크트리에서만 됩니다)', placeChoices({ kind, id: options.id, worktrees }));
  if (place.view) options.view = true;
  else options.topic = place.topic;
}

/**
 * 편집기(또는 배치 앱)를 연다. `target`을 주면 주소와 여는 방법을 바꾼다 (배치 앱 `tools/dev/layout.mjs`).
 * `target.url(port, root, id)`: 열 주소, `target.open(url)`: 여는 방법, `target.label`: 알림에 쓸 이름
 */
export async function editTask({ argv = [], log = console.log, target = null, interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) } = {}) {
  const options = parseArgs(argv);
  await chooseMissing(options, target ? 'layout' : 'edit', interactive);
  const server = await plan(options, log);
  const url = target ? target.url(server.port, server.root, options.id) : editUrl(server.port, editQuery(readContents(server.root), options.id));
  const open = () => {
    log(`${target?.label ?? '편집기'} → ${url}`);
    if (options.open) (target?.open ?? openBrowser)(url);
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
