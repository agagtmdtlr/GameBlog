// 배치 조정 앱 창 열기 (`npm run edit`이 배치 앱을 고르면 쓴다, docs/tools/layoutApp.md)
// `layout.html?content=<콘텐츠>`를 주소창 없는 앱 창(Edge, 없으면 Chrome의 --app)으로 연다. 둘 다 없으면 기본 브라우저로 연다.
// 앱 창은 저장소 밖 사용자 폴더의 따로 된 브라우저 프로필로 열어 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.
// 2026-12-14 사용자 요청("하나로 합쳐줘")으로 `npm run layout`을 없애고 실행은 `edit.mjs` 하나가 맡는다.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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

/** 앱 창으로 연다. Edge·Chrome이 없으면 `fallback(url)`(기본 브라우저) */
export function openAppWindow(url, fallback) {
  const browser = appBrowser();
  if (!browser) {
    console.log('Edge·Chrome을 찾지 못해 기본 브라우저로 엽니다');
    fallback(url);
    return;
  }
  spawn(browser, appArgs(url, appProfile()), { stdio: 'ignore', detached: true }).unref();
}
