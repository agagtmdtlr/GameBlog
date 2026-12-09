// 배치 조정 앱 한 줄 실행기: npm run layout -- [콘텐츠] [--topic <주제>] [--view] [--no-open]
// 콘텐츠를 안 주면 편집기 실행기와 같은 번호 메뉴로 고른다 (`menu.mjs`).
// (docs/analysis/layoutApp.md)
// 편집기 실행기(`edit.mjs`)와 같이 서버를 띄우고(작업 워크트리면 미리 보기 자리, 원래 폴더에서 --topic이면 그 워크트리, 아니면 원래 폴더 서버로 보기 전용),
// `layout.html?content=<콘텐츠>`를 주소창 없는 앱 창(Edge, 없으면 Chrome의 --app)으로 연다. 둘 다 없으면 기본 브라우저로 연다.
// 앱 창은 저장소 밖 사용자 폴더의 따로 된 브라우저 프로필로 열어 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TaskError } from '../git/task.mjs';
import { EditError, editTask, openBrowser } from './edit.mjs';
import { SlotError } from './slot.mjs';

export const layoutUrl = (port, id) => `http://localhost:${port}/layout.html?content=${encodeURIComponent(id)}`;

/** 앱 창 프로필 폴더 (저장소 밖) */
export const appProfile = (home = homedir()) => join(home, '.gameblog', 'layout-app');

/** 앱 창을 열 수 있는 브라우저 (Edge → Chrome). 없으면 null */
export function appBrowser({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const candidates =
    platform === 'win32'
      ? [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA]
          .filter(Boolean)
          .flatMap((base) => [join(base, 'Microsoft/Edge/Application/msedge.exe'), join(base, 'Google/Chrome/Application/chrome.exe')])
      : platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome'];
  // Edge를 Chrome보다 먼저 (같은 폴더 안에서 둘 다 있으면 Edge)
  const ordered = [...candidates.filter((c) => /edge/i.test(c)), ...candidates.filter((c) => !/edge/i.test(c))];
  return ordered.find((path) => exists(path)) ?? null;
}

/** 앱 창 명령 인자 */
export const appArgs = (url, profile) => [`--app=${url}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check'];

function openAppWindow(url) {
  const browser = appBrowser();
  if (!browser) {
    console.log('Edge·Chrome을 찾지 못해 기본 브라우저로 엽니다');
    openBrowser(url);
    return;
  }
  spawn(browser, appArgs(url, appProfile()), { stdio: 'ignore', detached: true }).unref();
}

export function layoutTask({ argv = [], log = console.log, interactive } = {}) {
  return editTask({ argv, log, interactive, target: { label: '배치 앱', url: (port, _root, id) => layoutUrl(port, id), open: openAppWindow } });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  layoutTask({ argv: process.argv.slice(2) }).catch((error) => {
    const known = error instanceof EditError || error instanceof TaskError || error instanceof SlotError;
    console.error(known ? error.message : (error.stack ?? error));
    process.exitCode = 1;
  });
}
