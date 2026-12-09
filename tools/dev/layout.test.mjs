import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appArgs, appBrowser, appProfile, layoutUrl } from './layout.mjs';

describe('배치 앱 실행기', () => {
  it('layout.html에 콘텐츠 이름을 붙여 연다', () => {
    expect(layoutUrl(25180, 'home')).toBe('http://localhost:25180/layout.html?content=home');
  });

  it('Edge를 먼저, 없으면 Chrome, 둘 다 없으면 null', () => {
    const env = { ProgramFiles: 'C:/PF', 'ProgramFiles(x86)': 'C:/PF86', LOCALAPPDATA: 'C:/L' };
    const edge = join('C:/PF86', 'Microsoft/Edge/Application/msedge.exe');
    const chrome = join('C:/PF', 'Google/Chrome/Application/chrome.exe');
    expect(appBrowser({ platform: 'win32', env, exists: (p) => p === edge || p === chrome })).toBe(edge);
    expect(appBrowser({ platform: 'win32', env, exists: (p) => p === chrome })).toBe(chrome);
    expect(appBrowser({ platform: 'win32', env, exists: () => false })).toBeNull();
  });

  it('앱 창은 저장소 밖의 따로 된 프로필로 연다', () => {
    expect(appProfile('C:/Users/u')).toBe(join('C:/Users/u', '.gameblog', 'layout-app'));
    expect(appArgs('http://x/', 'P')).toEqual(['--app=http://x/', '--user-data-dir=P', '--no-first-run', '--no-default-browser-check']);
  });
});
