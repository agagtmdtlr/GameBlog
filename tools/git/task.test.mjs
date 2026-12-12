// 병합 대기열 CLI를 임시 저장소(원래 폴더 + 맨 원격)에서 돌려 본다. 테스트·빌드는 가짜 실행기로 바꾼다.
// 랜딩 에이전트의 rebase·충돌·대기열·배포 확인은 agent.test.mjs가 본다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enqueueTask } from './agent.mjs';
import { addPromote } from './overlay.mjs';
import { readCheck, readPreview, readPreviewQueue, readTasks, stateDir, updateTasks } from './state.mjs';
import { TaskError, checkTask, deployLine, dropTask, previewTask, startTask, sweepWorktrees, syncTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'task-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const folders = { contents: ['snake', 'meadow', 'garden', 'pond'] };
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const commit = (root, file, text) => {
  write(root, file, text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', `change ${file}`], root);
};
const runs = [];
const runner = (args, cwd) => (runs.push({ args, cwd }), 0);
const check = (cwd, extra = {}) => checkTask({ cwd, runner, folders, assetsPending: () => [], log: quiet, ...extra });
// 반영은 랜딩 에이전트(agent.mjs)가 한다 (agent.test.mjs가 따로 본다).
const land = (cwd) =>
  enqueueTask({
    cwd,
    runner,
    folders,
    assetsPending: () => [],
    checkPort: async () => false,
    cleanupMode: 'inline',
    pollMs: 10,
    log: quiet,
  });
const start = (branch) => startTask({ branch, cwd: mainRoot, log: quiet }).path;

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  for (const file of ['src/content/snake/a.ts', 'src/content/meadow/a.ts', 'src/content/garden/a.ts', 'src/content/pond/a.ts', 'src/lib/x.ts', 'docs/a.md']) write(mainRoot, file, 'one\n');
  git(['add', '--', 'src', 'docs']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('최근 배포 알림', () => {
  it('성공·진행 중은 그냥 보이고, 실패는 알린다', () => {
    expect(deployLine(null)).toBe(null);
    expect(deployLine({ sha: 'abcdef123', status: 'completed', conclusion: 'success', url: 'u' })).toBe('최근 배포: abcdef1 success');
    expect(deployLine({ sha: 'abcdef123', status: 'in_progress', conclusion: '', url: 'u' })).toBe('최근 배포: abcdef1 진행 중 (u)');
    expect(deployLine({ sha: 'abcdef123', status: 'completed', conclusion: 'failure', url: 'u' })).toMatch(/^알림: 최근 배포가 failure/);
  });
});

describe('병합 대기열', { timeout: 60_000 }, () => {
  it('start는 원래 폴더 옆 -wt에 워크트리를 만들고 이름 꼴을 지킨다', () => {
    expect(() => startTask({ branch: 'feature/Bad', cwd: mainRoot, log: quiet })).toThrow(TaskError);
    const path = start('feature/start-only');
    expect(path).toBe(join(`${mainRoot}-wt`, 'start-only'));
    expect(git(['symbolic-ref', '--short', 'HEAD'], path)).toBe('feature/start-only');
    expect(readTasks(stateDir(mainRoot))['feature/start-only'].path).toBe(path);
    expect(() => start('feature/start-only')).toThrow(/이미 있습니다/);
  });

  it('check는 바뀐 곳만 테스트하고 기록을 남긴다. 변경이 없으면 거절', () => {
    const path = join(`${mainRoot}-wt`, 'start-only');
    expect(() => check(path)).toThrow(/다른 변경이 없습니다/);
    commit(path, 'src/content/snake/a.ts', 'two\n');
    runs.length = 0;
    const record = check(path);
    expect(runs.map((item) => item.args)).toEqual([['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(record).toMatchObject({ branch: 'feature/start-only', files: ['src/content/snake/a.ts'], plan: { kind: 'only', names: ['snake'] } });
    expect(readCheck(stateDir(mainRoot), 'feature/start-only').head).toBe(git(['rev-parse', 'HEAD'], path));
  });

  it('check는 실패한 테스트·반영 안 한 기록·확정 안 한 리소스에서 멈춘다', () => {
    const path = join(`${mainRoot}-wt`, 'start-only');
    expect(() => check(path, { runner: () => 1 })).toThrow(/테스트가 실패/);
    expect(() => check(path, { assetsPending: () => ['preview/snake'] })).toThrow(/assets:promote/);
    expect(check(path, { assetsPending: () => ['preview/snake'], allowLocal: true }).branch).toBe('feature/start-only');
    addPromote(stateDir(mainRoot), 'feature/start-only', 'launch', { name: 'x' });
    expect(() => check(path)).toThrow(/task:overlay/);
  });

  it('drop은 워크트리와 브랜치를 지운다', async () => {
    const path = start('feature/no-check');
    commit(path, 'src/content/pond/a.ts', 'two\n');
    await dropTask({ branch: 'feature/no-check', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
    expect(existsSync(path)).toBe(false);
    expect(git(['branch', '--list', 'feature/no-check'])).toBe('');
  });

  it('sync는 main과 부딪히는 파일을 알려 주고 멈춘다', async () => {
    const g = start('fix/clash-g');
    const h = start('fix/clash-h');
    commit(g, 'docs/a.md', 'g\n');
    commit(h, 'docs/a.md', 'h\n');
    expect(syncTask({ cwd: g, log: quiet }).overlaps).toEqual([{ branch: 'fix/clash-h', files: ['docs/a.md'] }]);
    expect((await land(g)).status).toBe('landed');
    expect(() => syncTask({ cwd: h, log: quiet })).toThrow(/docs\/a\.md/);
    expect(readFileSync(join(stateDir(mainRoot), 'conflicts.log'), 'utf8')).toMatch(/fix\/clash-h sync docs\/a\.md/);
    git(['merge', '--abort'], h);
    await dropTask({ branch: 'fix/clash-h', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
  });

  it('원래 폴더의 커밋 안 한 변경은 반영을 막지 않는다: 병합은 원래 폴더 밖에서 하고, 겹치면 원래 폴더 main만 뒤처진 채 둔다 (M23)', async () => {
    const path = start('fix/dirty-main');
    commit(path, 'src/content/pond/a.ts', 'dirty-branch\n');
    write(mainRoot, 'src/content/pond/a.ts', 'someone else\n');
    const before = git(['rev-parse', 'main']);
    const result = await land(path);
    expect(result).toMatchObject({ status: 'landed' });
    expect(git(['rev-parse', 'main'], remote)).toBe(result.merge);
    expect(git(['show', `${result.merge}:src/content/pond/a.ts`])).toBe('dirty-branch');
    // 겹친 파일은 그대로, 원래 폴더 main은 뒤처진 채
    expect(readFileSync(join(mainRoot, 'src/content/pond/a.ts'), 'utf8')).toBe('someone else\n');
    expect(git(['rev-parse', 'main'])).toBe(before);
    git(['checkout', '--', 'src/content/pond/a.ts']);
    // 안 겹치면 원래 폴더 main도 따라온다
    const other = start('fix/dirty-main-2');
    commit(other, 'src/content/garden/a.ts', 'two\n');
    write(mainRoot, 'src/content/meadow/a.ts', 'someone else\n');
    const second = await land(other);
    expect(git(['rev-parse', 'main'])).toBe(second.merge);
    expect(readFileSync(join(mainRoot, 'src/content/meadow/a.ts'), 'utf8')).toBe('someone else\n');
    expect(readFileSync(join(mainRoot, 'src/content/pond/a.ts'), 'utf8').trim()).toBe('dirty-branch');
    git(['checkout', '--', 'src/content/meadow/a.ts']);
  });

  it('도구 밖에서 origin에 들어온 커밋은 원래 폴더의 main이 따라잡는다', async () => {
    const outside = join(base, 'outside');
    git(['clone', '-q', remote, outside], base);
    git(['config', 'user.name', 'test'], outside);
    git(['config', 'user.email', 'test@example.invalid'], outside);
    commit(outside, 'docs/outside.md', 'x\n');
    git(['push', '-q', 'origin', 'main'], outside);
    const path = start('docs/after-outside');
    expect(existsSync(join(path, 'docs/outside.md'))).toBe(true);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'main'], outside));
  });

  it('미리 보기 자리는 하나: 쓰고 있으면 기다리고, 돌려주거나 drop하면 다음 브랜치가 받는다', async () => {
    const a = start('feature/look-a');
    const b = start('feature/look-b');
    const preview = (cwd, running, extra = {}) => previewTask({ cwd, checkPort: async () => running, log: quiet, ...extra });
    const dir = stateDir(mainRoot);
    expect(await preview(a, false)).toMatchObject({ branch: 'feature/look-a', worktree: a });
    expect(await preview(b, true)).toMatchObject({ waiting: 0, owner: { branch: 'feature/look-a' } });
    expect(readPreviewQueue(dir).map((ticket) => ticket.branch)).toEqual(['feature/look-b']);
    await expect(preview(a, true, { release: true })).rejects.toThrow(/preview_stop/);
    // 서버가 켜져 있으면 drop도 정리를 미룬다
    expect(await dropTask({ branch: 'feature/look-a', cwd: mainRoot, force: true, checkPort: async () => true, cleanupMode: 'inline', log: quiet })).toBe(false);
    expect(await dropTask({ branch: 'feature/look-a', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet })).toBe(true);
    expect(readPreview(dir)).toBeNull();
    expect(await preview(b, false)).toMatchObject({ branch: 'feature/look-b' });
    expect(await preview(b, false, { release: true })).toMatchObject({ branch: 'feature/look-b' });
    expect(readPreview(dir)).toBeNull();
    await dropTask({ branch: 'feature/look-b', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
  });

  it('작업 목록에서 빠졌는데 남은 워크트리: 반영된 깨끗한 것만 치우고, 나머지는 알린다', () => {
    const done = start('feature/sweep-done');
    const dirty = start('feature/sweep-dirty');
    const ahead = start('feature/sweep-ahead');
    const busy = start('feature/sweep-busy');
    write(dirty, 'notes.txt', 'draft\n');
    commit(ahead, 'src/lib/sweep.ts', 'x\n');
    const dir = stateDir(mainRoot);
    updateTasks(dir, (tasks) => {
      for (const branch of ['feature/sweep-done', 'feature/sweep-dirty', 'feature/sweep-ahead']) delete tasks[branch];
    });
    const result = sweepWorktrees({ mainRoot, cwd: mainRoot, log: quiet });
    expect(result.removed).toEqual([done]);
    expect(existsSync(done)).toBe(false);
    expect(git(['branch', '--list', 'feature/sweep-done'])).toBe('');
    expect(result.kept.map((item) => item.path).sort()).toEqual([ahead, dirty].sort());
    // 작업 목록에 있는 것(busy)과 이 프로세스가 그 안에서 도는 것은 건드리지 않는다
    expect(existsSync(busy)).toBe(true);
    expect(sweepWorktrees({ mainRoot, cwd: dirty, log: quiet }).kept.map((item) => item.path)).toEqual([ahead]);
  });
});
