import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_NAME } from './demo.mjs';
import { SHORTCUT_NAME, launchArgs, shortcutSpecs } from './launch.mjs';

describe('편집 환경 원클릭 실행기', () => {
  it('묻지 않고 메인 페이지를 연다. 이름을 주면 그 콘텐츠', () => {
    expect(launchArgs([])).toEqual(['home']);
    expect(launchArgs(['--no-open'])).toEqual(['home', '--no-open']);
    expect(launchArgs(['--topic', 'grass'])).toEqual(['home', '--topic', 'grass']);
    expect(launchArgs(['meadow'])).toEqual(['meadow']);
  });

  it('바로가기는 원래 폴더에서 node로 편집기와 PR 보기를 부른다', () => {
    const [edit, demo] = shortcutSpecs('D:/Repo', 'C:/node/node.exe');
    expect(edit).toMatchObject({ name: SHORTCUT_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(edit.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'launch.mjs')}"`);
    expect(demo).toMatchObject({ name: DEMO_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(demo.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'demo.mjs')}"`);
  });
});
