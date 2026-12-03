import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkTool, splitCommand, toPath } from './guardTool.mjs';

const mainRoot = resolve('/repo/GameBlog');
const wt = resolve('/repo/GameBlog-wt/topic');
const linked = new Set([join(wt, 'node_modules')]);
const options = { mainRoot, isJunction: (path) => linked.has(path) };
const bash = (command, cwd = mainRoot) => checkTool({ tool_name: 'Bash', tool_input: { command }, cwd }, options);
const edit = (file_path, cwd = mainRoot, tool_name = 'Edit') => checkTool({ tool_name, tool_input: { file_path }, cwd }, options);

describe('도구 가드', () => {
  it('명령 나누기', () => {
    expect(splitCommand(`cd "a b" && git commit -m 'x; y' | cat; ls\nnpm i`)).toEqual([['cd', 'a b'], ['git', 'commit', '-m', 'x; y'], ['cat'], ['ls'], ['npm', 'i']]);
    expect(toPath('x', mainRoot)).toBe(join(mainRoot, 'x'));
  });

  it.each([
    ['git add -A', mainRoot],
    ['git add .', wt],
    ['git -C ../GameBlog-wt/topic add --all', mainRoot],
    ['git commit -m x', mainRoot],
    ['git merge --no-ff feature/x', mainRoot],
    ['git status && git checkout -- .claude/launch.json', mainRoot],
    ['git -c core.x=1 pull', mainRoot],
    ['cd .. && cd GameBlog && git reset --hard', mainRoot],
    [`git -C ${mainRoot} push origin main`, wt],
    ['GAMEBLOG_LAND=1 git merge x', wt],
    ['$env:GAMEBLOG_LAND = "1"', wt],
    ['npm install', wt],
    ['npm i -D three', wt],
    [`git worktree remove ${wt}`, mainRoot],
  ])('막는다: %s', (command, cwd) => {
    expect(bash(command, cwd)).toBeTypeOf('string');
  });

  it.each([
    ['git status', mainRoot],
    ['git log --oneline -5 && git diff', mainRoot],
    ['git worktree add ../GameBlog-wt/x -b feature/x main', mainRoot],
    ['git fetch origin', mainRoot],
    ['git stash list', mainRoot],
    ['git add src/a.ts docs/b.md', wt],
    ['git commit -m "git add -A 금지"', wt],
    [`cd ${wt} && git commit -m x`, mainRoot],
    [`git -C ${wt} merge main`, mainRoot],
    ['npm run task:land', wt],
    ['npm install', mainRoot],
    ['npm test', wt],
    ['git worktree remove ../GameBlog-wt/other', mainRoot],
    ['echo GAMEBLOG_LANDING', mainRoot],
  ])('둔다: %s', (command, cwd) => {
    expect(bash(command, cwd)).toBeNull();
  });

  it('원래 폴더 안 파일은 고치지 않는다 (리소스 브랜치 자리는 제외)', () => {
    expect(edit(join(mainRoot, 'src/main.ts'))).toMatch(/task:start/);
    expect(edit('docs/README.md', mainRoot, 'Write')).toMatch(/docs\/README.md/);
    expect(checkTool({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(mainRoot, 'a.ipynb') }, cwd: mainRoot }, options)).toBeTypeOf('string');
    expect(edit(join(mainRoot, '.assets/local/@feature--x/a.png'))).toBeNull();
    expect(edit(join(wt, 'src/main.ts'))).toBeNull();
    expect(edit(resolve('/elsewhere/notes.md'))).toBeNull();
    expect(checkTool({ tool_name: 'Read', tool_input: { file_path: join(mainRoot, 'a') }, cwd: mainRoot }, options)).toBeNull();
  });

  it('저장소 밖이면 막지 않는다', () => {
    expect(checkTool({ tool_name: 'Bash', tool_input: { command: 'git commit -m x' }, cwd: mainRoot }, { mainRoot: null })).toBeNull();
  });

  it('.claude/launch.json은 어느 워크트리에서도 손으로 고치지 않는다', () => {
    expect(edit(join(wt, '.claude/launch.json'), wt)).toMatch(/task:overlay/);
    expect(edit(join(wt, '.claude/settings.json'), wt)).toBeNull();
  });
});
