import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHORTCUT_NAME, TOOL_CHOICES, shortcutSpec } from './launch.mjs';

describe('편집 환경 원클릭 실행기', () => {
  it('셰이더 편집기를 먼저(Enter), 배치 앱을 다음에 묻는다', () => {
    expect(TOOL_CHOICES.map((choice) => choice.kind)).toEqual(['edit', 'layout']);
  });

  it('바로가기는 원래 폴더에서 node로 launch.mjs를 부른다', () => {
    const spec = shortcutSpec('D:/Repo', 'C:/node/node.exe');
    expect(spec).toMatchObject({ name: SHORTCUT_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(spec.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'launch.mjs')}"`);
  });
});
