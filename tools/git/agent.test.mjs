// 랜딩 에이전트를 임시 저장소(원래 폴더 + 맨 원격)에서 처음부터 끝까지 돌려 본다.
// 서로 부딪히는 더미 브랜치들을 대기열에 넣고 rebase·자동 해결·중단·check·병합·push·잠금 넘기기를 본다.
// 테스트·빌드 실행기는 가짜로 바꾼다. 진짜 main·GitHub은 건드리지 않는다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { additionsOnly, enqueueTask } from './agent.mjs';
import { LAND_QUEUE, readQueue, readResult, stateDir, tryLock } from './state.mjs';
import { checkTask, startTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const folders = { contents: ['snake', 'meadow', 'pond'] };
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const commit = (root, file, text, message = `change ${file}`) => {
  write(root, file, text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', message], root);
};
const start = (branch) => startTask({ branch, cwd: mainRoot, log: quiet }).path;
const originLog = () => git(['log', '--first-parent', '--format=%s', 'origin/main']).split('\n');

let runs;
let runnerStatus;
const enqueue = (cwd, extra = {}) =>
  enqueueTask({
    cwd,
    runner: (args, where) => (runs.push({ args, cwd: where }), runnerStatus(args)),
    folders,
    assetsPending: () => [],
    checkPort: async () => false,
    cleanupMode: 'inline',
    pollMs: 10,
    log: quiet,
    ...extra,
  });

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  for (const file of ['src/content/snake/a.ts', 'src/content/meadow/a.ts', 'src/content/pond/a.ts', 'src/lib/x.ts']) write(mainRoot, file, 'one\n');
  write(mainRoot, 'docs/index.md', '# 색인\n\n- 처음\n');
  git(['add', '--', 'src', 'docs']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));
beforeEach(() => {
  runs = [];
  runnerStatus = () => 0;
});

describe('덧붙이기끼리의 충돌', () => {
  it('공통 조상 쪽이 빈 덩이만 있으면 덧붙이기다', () => {
    expect(additionsOnly('a\n<<<<<<< ours\n- A\n||||||| base\n=======\n- B\n>>>>>>> theirs\nb\n')).toBe(true);
    expect(additionsOnly('<<<<<<< ours\n- A\n||||||| base\n- 처음\n=======\n- B\n>>>>>>> theirs\n')).toBe(false);
    expect(additionsOnly('<<<<<<< ours\n- A\n=======\n- B\n>>>>>>> theirs\n')).toBe(false);
    expect(additionsOnly('충돌 없음\n')).toBe(false);
  });
});

describe('랜딩 에이전트', { timeout: 120_000 }, () => {
  it('문서 색인에 같은 자리 덧붙이기로 부딪힌 두 브랜치: 양쪽을 다 살려 차례로 반영한다', async () => {
    const a = start('docs/index-a');
    const b = start('feature/snake-b');
    commit(a, 'docs/index.md', '# 색인\n\n- 처음\n- A가 더함\n');
    commit(b, 'docs/index.md', '# 색인\n\n- 처음\n- B가 더함\n');
    commit(b, 'src/content/snake/a.ts', 'b\n');

    const first = await enqueue(a);
    expect(first).toMatchObject({ status: 'landed', branch: 'docs/index-a' });
    const second = await enqueue(b);
    expect(second).toMatchObject({ status: 'landed', resolved: ['docs/index.md'] });

    expect(git(['show', 'origin/main:docs/index.md'])).toBe('# 색인\n\n- 처음\n- A가 더함\n- B가 더함');
    // push하면 끝이다: main에는 병합 커밋만 쌓인다
    expect(originLog().slice(0, 2)).toEqual(["Merge branch 'feature/snake-b'", "Merge branch 'docs/index-a'"]);
    // gitflow를 안 돌리면 테스트는 병렬로, 문서만 바꾼 브랜치는 빌드를 건너뛴다
    expect(runs.map((run) => run.args)).toEqual([['run', 'test:only', 'shared'], ['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(existsSync(a) || existsSync(b)).toBe(false);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'origin/main']));
  });

  it('같은 코드 줄을 서로 바꾼 두 브랜치: 뒤의 것은 rebase를 되돌리고 양쪽 요약과 함께 멈춘다', async () => {
    const c = start('fix/pond-c');
    const d = start('fix/pond-d');
    commit(c, 'src/content/pond/a.ts', 'c\n', 'Pond from c');
    commit(d, 'src/content/pond/a.ts', 'd\n', 'Pond from d');
    const before = git(['rev-parse', 'HEAD'], d);

    expect((await enqueue(c)).status).toBe('landed');
    const pushed = git(['rev-parse', 'origin/main']);
    const result = await enqueue(d);
    expect(result).toMatchObject({ status: 'conflict', files: ['src/content/pond/a.ts'] });
    expect(result.message).toMatch(/main 쪽: \w+ Pond from c/);
    expect(result.message).toMatch(/브랜치 쪽: \w+ Pond from d/);
    expect(git(['rev-parse', 'HEAD'], d)).toBe(before);
    expect(git(['status', '--porcelain'], d)).toBe('');
    expect(git(['rev-parse', 'origin/main'])).toBe(pushed);
    expect(readQueue(stateDir(mainRoot), LAND_QUEUE)).toEqual([]);
    expect(existsSync(d)).toBe(true);
  });

  it('잠금을 쥔 에이전트가 있으면 넣기만 하고, 다음 에이전트가 대기열을 차례로 비운다', async () => {
    const e = start('feature/meadow-e');
    const f = start('feature/snake-f');
    commit(e, 'src/content/meadow/a.ts', 'e\n');
    commit(f, 'src/content/snake/a.ts', 'f\n');
    const dir = stateDir(mainRoot);
    const other = tryLock(join(dir, 'lock'), { branch: 'agent someone' });
    expect(await enqueue(e, { wait: false })).toEqual({ queued: true });
    expect(readQueue(dir, LAND_QUEUE).map((ticket) => ticket.branch)).toEqual(['feature/meadow-e']);
    other.release();

    expect(await enqueue(f)).toMatchObject({ status: 'landed', branch: 'feature/snake-f' });
    expect(readResult(dir, 'feature/meadow-e')).toMatchObject({ status: 'landed' });
    expect(originLog().filter((line) => line.startsWith('Merge')).slice(0, 2)).toEqual(["Merge branch 'feature/snake-f'", "Merge branch 'feature/meadow-e'"]);
    // e의 워크트리는 e의 세션이 결과를 볼 때 정리한다
    expect(existsSync(e)).toBe(true);
    expect(await enqueue(e)).toMatchObject({ status: 'landed', already: true });
    expect(existsSync(e)).toBe(false);
  });

  it('세션이 통과한 check가 rebase 뒤에도 그대로면 다시 돌리지 않는다', async () => {
    const j = start('feature/snake-j');
    commit(j, 'src/content/snake/a.ts', 'j\n');
    checkTask({ cwd: j, runner: () => 0, folders, assetsPending: () => [], log: quiet });
    expect(await enqueue(j)).toMatchObject({ status: 'landed' });
    expect(runs).toEqual([]);
  });

  it('뒤 브랜치가 기다리고 있으면 자기 것을 반영한 뒤 잠금을 넘긴다', async () => {
    const k = start('feature/snake-k');
    const m = start('feature/meadow-m');
    commit(k, 'src/content/snake/a.ts', 'k\n');
    commit(m, 'src/content/meadow/a.ts', 'm\n');
    const dir = stateDir(mainRoot);
    const other = tryLock(join(dir, 'lock'), { branch: 'agent someone' });
    const both = [enqueue(k), enqueue(m)];
    await new Promise((done) => setTimeout(done, 100));
    other.release();
    const [first, second] = await Promise.all(both);
    expect(first).toMatchObject({ status: 'landed' });
    expect(second).toMatchObject({ status: 'landed' });
    expect(originLog().filter((line) => line.startsWith('Merge')).slice(0, 2)).toEqual(["Merge branch 'feature/meadow-m'", "Merge branch 'feature/snake-k'"]);
  });

  it('check가 실패하면 push하지 않는다', async () => {
    const g = start('fix/lib-g');
    commit(g, 'src/lib/x.ts', 'broken\n');
    runnerStatus = (args) => (args.includes('test:only') ? 1 : 0);
    const pushed = git(['rev-parse', 'origin/main']);
    expect(await enqueue(g)).toMatchObject({ status: 'check-failed', message: expect.stringMatching(/테스트가 실패/) });
    expect(git(['rev-parse', 'origin/main'])).toBe(pushed);
  });
});
