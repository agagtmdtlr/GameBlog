// 빌드 보기 원클릭 실행기: npm run view -- [--no-open] (바로가기 `GameBlog 빌드 보기`가 이것을 부른다)
// (docs/dev/environments.md "빌드 보기")
// 이 폴더(바로가기면 원래 폴더)를 지금 모습 그대로 배포본과 같은 빌드로 띄워 브라우저로 연다 (2026-12-18 사용자 요청).
// 편집기에서 저장만 하고 아직 main에 반영하지 않은 값도 들어간다. 빌드라서 편집기가 없다.
// 떠 있는 동안 창에서 Enter로 다시 빌드한다 (값을 고친 뒤). 창을 닫으면 서버가 꺼진다.
// 포트는 PR 보기와 같은 4173이다 (R2 CORS). 둘은 같은 기록 파일(demo.json)의 `kind`로 서로를 알아본다.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { git, isAlive, readJson, writeJson } from '../git/state.mjs';
import { TaskError, context, portInUse } from '../git/task.mjs';
import { DEMO_NAME, DEMO_PORT, DemoError, build, viteBin } from './demo.mjs';
import { openBrowser, waitForPort } from './edit.mjs';
import { waitEnter } from './menu.mjs';

/** 바로가기 이름 (파일 이름은 `<이름>.lnk`) */
export const VIEW_NAME = 'GameBlog 빌드 보기';

const fail = (message) => {
  throw new DemoError(message);
};

/** 명령 인자: { open } */
export function parseViewArgs(argv) {
  const options = { open: true };
  for (const arg of argv) {
    if (arg === '--no-open') options.open = false;
    else fail(`모르는 인자: ${arg}. 사용법: npm run view -- [--no-open]`);
  }
  return options;
}

/** `git status --porcelain`에서 커밋 안 된 파일들 (편집기 값 파일 등) */
export function pendingFiles(status) {
  return status
    .split('\n')
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
}

/** 4173이 이미 쓰이고 있을 때: 이 도구의 창이면 그 주소, 아니면 까닭과 함께 멈춘다 */
export function busyPort(record, alive) {
  if (!alive) fail(`포트 ${DEMO_PORT}를 다른 서버(gameblog-production 등)가 쓰고 있습니다. 그 서버를 끄고 다시 엽니다`);
  if (record.kind !== 'local') fail(`${DEMO_NAME} 창(#${record.number})이 포트 ${DEMO_PORT}를 쓰고 있습니다. 그 창을 닫고 다시 엽니다`);
  return record.url;
}

export async function view({ argv = [], log = console.log } = {}) {
  const options = parseViewArgs(argv);
  // 바로가기가 어디서 부르든 이 파일이 든 폴더(원래 폴더 또는 워크트리)를 빌드한다
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { dir } = context(root);
  const recordPath = join(dir, 'demo.json');
  const url = `http://localhost:${DEMO_PORT}/`;

  if (await portInUse(DEMO_PORT)) {
    const record = readJson(recordPath, null);
    const open = busyPort(record ?? {}, isAlive(record?.pid));
    log('이미 열린 빌드 보기 창이 있어 그 화면을 엽니다. 다시 빌드는 그 창에서 Enter');
    if (options.open) openBrowser(open);
    return;
  }

  let server = null;
  const stopServer = async () => {
    const child = server;
    server = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const gone = new Promise((done) => child.once('exit', done));
    child.kill();
    await gone;
  };
  const quit = async () => {
    await stopServer();
    rmSync(recordPath, { force: true });
    process.exit(process.exitCode ?? 0);
  };
  // SIGHUP: Windows에서 창을 닫을 때
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, quit);

  let opened = false;
  const show = async () => {
    await stopServer();
    const branch = git(['branch', '--show-current'], root) || '(브랜치 없음)';
    log(`\n${root}  ${branch} [${git(['rev-parse', '--short', 'HEAD'], root)}]`);
    const pending = pendingFiles(git(['status', '--porcelain', '--untracked-files=no'], root));
    if (pending.length > 0) log(`커밋 안 된 변경도 넣습니다:\n${pending.map((file) => `  ${file}`).join('\n')}`);
    build(root, log);
    const child = spawn(process.execPath, [viteBin(root), 'preview', '--port', String(DEMO_PORT), '--strictPort', '--logLevel', 'error'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
    server = child;
    child.on('exit', () => {
      if (server === child) log('서버가 꺼졌습니다. Enter로 다시 띄웁니다');
    });
    await waitForPort(DEMO_PORT, child);
    writeJson(recordPath, { kind: 'local', pid: process.pid, url });
    log(`빌드 → ${url}  (다른 콘텐츠는 ${url}?content=<이름>)`);
    // 다시 빌드할 때는 탭을 또 열지 않는다: 열린 탭을 새로 고치면 된다
    if (options.open && !opened) openBrowser(url);
    opened = true;
  };

  await show().catch(async (error) => {
    await stopServer();
    if (!process.stdin.isTTY) throw error;
    console.error(error.message);
  });
  if (!process.stdin.isTTY) return; // 서버가 이 프로세스를 붙들고 있다
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', quit);
  const help = () => log('\nEnter: 다시 빌드 (그 뒤 브라우저 새로 고침) · 창 닫기: 끝');
  help();
  for await (const _line of rl) {
    await show().catch((error) => console.error(error.message));
    help();
  }
  await quit();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.title = VIEW_NAME;
  view({ argv: process.argv.slice(2) }).catch(async (error) => {
    console.error(error instanceof DemoError || error instanceof TaskError ? error.message : (error.stack ?? error));
    process.exitCode = 1;
    await waitEnter('\nEnter를 누르면 창을 닫습니다');
    process.exit();
  });
}
