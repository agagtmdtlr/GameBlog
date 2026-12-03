// 병합 대기열 CLI를 임시 저장소(원래 폴더 + 맨 원격)에서 돌려 본다. 테스트·빌드는 가짜 실행기로 바꾼다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addPromote } from './overlay.mjs';
import { readCheck, readPreview, readPreviewQueue, readQueue, readTasks, stateDir, takeTicket, tryLock } from './state.mjs';
import { TaskError, checkTask, dropTask, landTask, previewTask, startTask, syncTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'task-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const folders = { games: ['snake'], contents: ['meadow', 'garden', 'pond'] };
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
const land = (cwd) => landTask({ cwd, folders, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
const start = (branch) => startTask({ branch, cwd: mainRoot, log: quiet }).path;
const mainLog = () => git(['log', '--format=%s', 'origin/main']).split('\n');

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  for (const file of ['src/games/snake/a.ts', 'src/content/meadow/a.ts', 'src/content/garden/a.ts', 'src/content/pond/a.ts', 'src/lib/x.ts', 'docs/a.md']) write(mainRoot, file, 'one\n');
  git(['add', '--', 'src', 'docs']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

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
    commit(path, 'src/games/snake/a.ts', 'two\n');
    runs.length = 0;
    const record = check(path);
    expect(runs.map((item) => item.args)).toEqual([['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(record).toMatchObject({ branch: 'feature/start-only', files: ['src/games/snake/a.ts'], plan: { kind: 'only', names: ['snake'] } });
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

  it('land는 check가 없거나 커밋이 바뀌면 거절한다', async () => {
    const path = start('feature/no-check');
    commit(path, 'src/content/pond/a.ts', 'two\n');
    await expect(land(path)).rejects.toThrow(/check가 없습니다/);
    check(path);
    commit(path, 'src/content/pond/a.ts', 'three\n');
    await expect(land(path)).rejects.toThrow(/check가 없습니다/);
    await dropTask({ branch: 'feature/no-check', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
    expect(existsSync(path)).toBe(false);
    expect(git(['branch', '--list', 'feature/no-check'])).toBe('');
  });

  it('차례를 지키고, 서로 다른 폴더면 다시 테스트하지 않고 반영한다', async () => {
    const a = start('feature/meadow-a');
    const b = start('feature/garden-b');
    commit(a, 'src/content/meadow/a.ts', 'two\n');
    commit(b, 'src/content/garden/a.ts', 'two\n');
    check(a);
    check(b);
    const dir = stateDir(mainRoot);
    takeTicket(dir, 'feature/garden-b');
    expect(await land(a)).toEqual({ waiting: 1 });
    const result = await land(b);
    expect(result.merge).toBe(git(['rev-parse', 'main']));
    expect(existsSync(b)).toBe(false);
    expect(git(['branch', '--list', 'feature/garden-b'])).toBe('');
    // a의 check는 b가 들어오기 전 main 위였지만 garden과 meadow는 서로 다른 폴더다.
    expect((await land(a)).merge).toBeTruthy();
    expect(mainLog().slice(0, 2)).toEqual(["Merge branch 'feature/meadow-a'", "Merge branch 'feature/garden-b'"]);
    expect(readQueue(dir)).toEqual([]);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'origin/main']));
  });

  it('잠금을 다른 작업이 쥐면 기다리라고 하고 돌아온다', async () => {
    const path = start('feature/locked');
    commit(path, 'src/content/pond/a.ts', 'locked\n');
    check(path);
    const other = tryLock(join(stateDir(mainRoot), 'lock'), { branch: 'feature/someone' });
    expect(await land(path)).toEqual({ waiting: 'lock' });
    other.release();
    expect((await land(path)).merge).toBeTruthy();
  });

  it('check 뒤 함께 쓰는 코드가 main에 들어오면 check를 다시 하게 한다', async () => {
    const e = start('fix/lib-e');
    const f = start('fix/lib-f');
    commit(e, 'src/lib/e.ts', 'e\n');
    commit(f, 'src/lib/f.ts', 'f\n');
    check(e);
    check(f);
    await land(f);
    await expect(land(e)).rejects.toThrow(/task:check를 다시/);
    check(e);
    expect((await land(e)).merge).toBeTruthy();
  });

  it('sync는 main과 부딪히는 파일을 알려 주고 멈춘다', async () => {
    const g = start('fix/clash-g');
    const h = start('fix/clash-h');
    commit(g, 'docs/a.md', 'g\n');
    commit(h, 'docs/a.md', 'h\n');
    expect(syncTask({ cwd: g, log: quiet }).overlaps).toEqual([{ branch: 'fix/clash-h', files: ['docs/a.md'] }]);
    check(g);
    await land(g);
    expect(() => syncTask({ cwd: h, log: quiet })).toThrow(/docs\/a\.md/);
    expect(readFileSync(join(stateDir(mainRoot), 'conflicts.log'), 'utf8')).toMatch(/fix\/clash-h sync docs\/a\.md/);
    git(['merge', '--abort'], h);
    await dropTask({ branch: 'fix/clash-h', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
  });

  it('원래 폴더의 커밋 안 한 변경이 병합과 겹치면 멈추고, 안 겹치면 둔다', async () => {
    const path = start('fix/dirty-main');
    commit(path, 'src/content/pond/a.ts', 'dirty-branch\n');
    check(path);
    write(mainRoot, 'src/content/pond/a.ts', 'someone else\n');
    await expect(land(path)).rejects.toThrow(/겹칩니다/);
    git(['checkout', '--', 'src/content/pond/a.ts']);
    write(mainRoot, 'src/content/meadow/a.ts', 'someone else\n');
    expect((await land(path)).merge).toBeTruthy();
    expect(readFileSync(join(mainRoot, 'src/content/meadow/a.ts'), 'utf8')).toBe('someone else\n');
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
});
