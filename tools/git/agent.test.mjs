// 랜딩 에이전트를 임시 저장소(원래 폴더 + 맨 원격)에서 처음부터 끝까지 돌려 본다.
// 서로 부딪히는 더미 브랜치들을 대기열에 넣고 rebase·자동 해결·중단·check·병합·push·잠금 넘기기를 본다.
// 테스트·빌드 실행기는 가짜로 바꾼다. 진짜 main·GitHub은 건드리지 않는다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAIN_MOVED_TRIES, additionsOnly, enqueueTask, landLogLine } from './agent.mjs';
import { pendingRuns, runLogFile } from './runLog.mjs';
import { listProgress } from './progress.mjs';
import { LAND_QUEUE, readQueue, readResult, stateDir, tryLock } from './state.mjs';
import { checkTask, dropTask, startTask, syncTask } from './task.mjs';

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
    // 테스트·빌드가 도는 그때 적힌 랜딩 진행 (M27)
    runner: (args, where) => (runs.push({ args, cwd: where, progress: listProgress(stateDir(where)).map(({ branch, phase, step, detail }) => ({ branch, phase, step, detail })) }), runnerStatus(args)),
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

/** 다른 곳(클라우드 PR 병합처럼)에서 원격 main에 커밋 하나를 올린다. 기본은 문서, `file`을 주면 그 파일 */
let pushes = 0;
const pushElsewhere = (file) => {
  const other = join(base, `elsewhere-${++pushes}`);
  git(['clone', '-q', '-b', 'main', remote, other], base);
  git(['config', 'user.name', 'cloud'], other);
  git(['config', 'user.email', 'cloud@example.invalid'], other);
  commit(other, file ?? `docs/cloud-${pushes}.md`, `클라우드 ${pushes}\n`, `Cloud PR ${pushes}`);
  git(['push', '-q', 'origin', 'main'], other);
};

describe('land.log 한 줄', () => {
  it('브랜치·결과·다시 한 횟수·충돌 파일·메시지 첫 줄', () => {
    expect(landLogLine({ branch: 'fix/a', status: 'landed', message: 'main abc에 반영했습니다', retries: 1 })).toBe('fix/a landed retries=1 main abc에 반영했습니다');
    expect(landLogLine({ branch: 'fix/b', status: 'conflict', message: '부딪혔습니다\nsrc/x.ts\n  main 쪽: …', files: ['src/x.ts'], retries: 0 })).toBe('fix/b conflict files=src/x.ts 부딪혔습니다');
  });
});

describe('land.log 시간 칸', () => {
  it('단계별 걸린 시간을 초로 적는다', () => {
    expect(landLogLine({ branch: 'fix/x', status: 'landed', message: 'ok', timings: { wait: 30_000, fetch: 2_000, check: 240_000, total: 245_000 } })).toBe(
      'fix/x landed took=wait:30s,fetch:2s,check:240s,total:245s ok',
    );
  });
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
    // gitflow를 안 돌리면 테스트는 병렬로, 문서만 바꾼 브랜치는 빌드를 건너뛴다.
    // b는 main(a)과 부딪혀 미리 check를 건너뛰고, 에이전트가 문서를 풀어 합친 꼴로 돌린다 (M24)
    expect(runs.map((run) => run.args)).toEqual([['run', 'test:only', 'shared'], ['run', 'test:only', 'snake'], ['run', 'build']]);
    // 지금 단계가 적힌다: a는 미리 check, b는 에이전트의 check. 끝나면 지운다
    expect(runs.map((run) => run.progress)).toEqual([
      [{ branch: 'docs/index-a', phase: 'precheck', step: 'tests', detail: 'npm run test:only shared' }],
      [{ branch: 'feature/snake-b', phase: 'agent', step: 'check', detail: 'tests: npm run test:only snake' }],
      [{ branch: 'feature/snake-b', phase: 'agent', step: 'check', detail: 'build: npm run build' }],
    ]);
    expect(listProgress(stateDir(mainRoot))).toEqual([]);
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

  it('대기열에 든 브랜치를 drop하면 번호표도 지운다', async () => {
    const q = start('feature/meadow-q');
    commit(q, 'src/content/meadow/q.ts', 'q\n');
    const dir = stateDir(mainRoot);
    const other = tryLock(join(dir, 'lock'), { branch: 'agent someone' });
    try {
      expect(await enqueue(q, { wait: false })).toEqual({ queued: true });
      expect(readQueue(dir, LAND_QUEUE).map((ticket) => ticket.branch)).toEqual(['feature/meadow-q']);
      await dropTask({ branch: 'feature/meadow-q', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
      expect(readQueue(dir, LAND_QUEUE)).toEqual([]);
      expect(existsSync(q)).toBe(false);
    } finally {
      other.release();
    }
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

  it('미리 check한 뒤 main이 닿지 않는 곳만 바꿨으면 에이전트는 테스트를 다시 돌리지 않는다 (M24)', async () => {
    const q = start('feature/snake-q');
    commit(q, 'src/content/snake/a.ts', 'q\n');
    let tests = 0;
    runnerStatus = (args) => {
      // 미리 check 도중 클라우드 PR(문서)이 병합된다
      if (args.includes('test:only') && ++tests === 1) pushElsewhere();
      return 0;
    };
    const result = await enqueue(q);
    expect(result).toMatchObject({ status: 'landed', retries: 0 });
    expect(tests).toBe(1);
    expect(originLog().slice(0, 2)).toEqual(["Merge branch 'feature/snake-q'", `Cloud PR ${pushes}`]);
  });

  /** 원격 main이 브랜치와 같은 파일을 바꿔, task:sync에서 충돌을 풀고 병합 커밋을 지은 워크트리 */
  const syncedOverConflict = (branch, file) => {
    const top = start(branch);
    commit(top, file, 'branch\n', `Change from ${branch}`);
    pushElsewhere(file);
    expect(() => syncTask({ cwd: top, log: quiet })).toThrow(/부딪혔습니다/);
    write(top, file, 'resolved\n');
    git(['add', '--', file], top);
    git(['commit', '-q', '--no-edit'], top);
    return top;
  };

  it('sync에서 푼 충돌은 main이 또 움직여도 되살아나지 않는다: 병합 커밋을 접어 rebase한다 (M26)', async () => {
    const file = 'src/content/pond/sync.ts';
    const u = syncedOverConflict('fix/pond-u', file);
    let tests = 0;
    runnerStatus = (args) => {
      // 미리 check 도중 클라우드 PR(문서)이 병합되어 에이전트가 rebase한다
      if (args.includes('test:only') && ++tests === 1) pushElsewhere();
      return 0;
    };
    const result = await enqueue(u);
    expect(result).toMatchObject({ status: 'landed', retries: 0 });
    expect(git(['show', `origin/main:${file}`])).toBe('resolved');
    // 브랜치 쪽은 병합 커밋 없이 원래 커밋 하나다 (메시지는 원래 커밋의 것)
    expect(git(['log', '--format=%s', 'origin/main^1..origin/main^2']).split('\n')).toEqual(['Change from fix/pond-u']);
    expect(tests).toBe(1);
  });

  it('접은 브랜치가 그래도 부딪히면 원래 커밋들로 되돌려 둔다 (M26)', async () => {
    const file = 'src/content/pond/sync2.ts';
    const v = syncedOverConflict('fix/pond-v', file);
    const before = git(['rev-parse', 'HEAD'], v);
    let tests = 0;
    runnerStatus = (args) => {
      // 미리 check 도중 main이 같은 파일을 또 바꾼다
      if (args.includes('test:only') && ++tests === 1) pushElsewhere(file);
      return 0;
    };
    const result = await enqueue(v);
    expect(result).toMatchObject({ status: 'conflict', files: [file] });
    expect(git(['rev-parse', 'HEAD'], v)).toBe(before);
    expect(git(['status', '--porcelain'], v)).toBe('');
  });

  it('check하는 동안 원격 main이 움직이면 새 main 위에서 다시 하고 반영한다', async () => {
    const n = start('feature/snake-n');
    commit(n, 'src/content/snake/a.ts', 'n\n');
    let tests = 0;
    runnerStatus = (args) => {
      if (args.includes('test:only')) {
        tests++;
        // 미리 check 도중 함께 쓰는 코드가 바뀌어 에이전트가 다시 돌리고, 그 도중 또 다른 PR(문서)이 병합된다
        if (tests === 1) pushElsewhere('src/lib/x.ts');
        if (tests === 2) pushElsewhere();
      }
      return 0;
    };
    const result = await enqueue(n);
    expect(result).toMatchObject({ status: 'landed', retries: 1 });
    // 두 번째 시도는 문서만 바뀌어 기록을 이어 쓴다
    expect(tests).toBe(2);
    expect(originLog().slice(0, 2)).toEqual(["Merge branch 'feature/snake-n'", `Cloud PR ${pushes}`]);
    const log = readFileSync(join(stateDir(mainRoot), 'land.log'), 'utf8').trim().split('\n');
    expect(log.at(-1)).toMatch(/ feature\/snake-n landed retries=1 took=\S+ main \w+에 반영했습니다$/);
  });

  it('main이 매번 움직이면 정해진 횟수만 다시 하고 blocked로 멈춘다', async () => {
    const p = start('feature/meadow-p');
    commit(p, 'src/content/meadow/a.ts', 'p\n');
    let tests = 0;
    runnerStatus = (args) => {
      if (args.includes('test:only')) {
        tests++;
        pushElsewhere('src/lib/x.ts');
      }
      return 0;
    };
    const result = await enqueue(p);
    expect(result).toMatchObject({ status: 'blocked', retries: MAIN_MOVED_TRIES - 1 });
    expect(result.message).toMatch(/main이 움직였습니다/);
    // 미리 check 한 번 + 시도마다 한 번 (함께 쓰는 코드가 바뀌어 이어 쓰지 못한다)
    expect(tests).toBe(MAIN_MOVED_TRIES + 1);
    expect(originLog()[0]).toBe(`Cloud PR ${pushes}`);
    expect(existsSync(p)).toBe(true);
  });

  it('랜딩마다 단계 기록을 남기고, 다음 랜딩의 병합 커밋에 실어 push한다 (M25)', async () => {
    const dir = stateDir(mainRoot);
    // 앞 테스트들의 기록은 이미 실렸거나 기다리는 중이다: 한 번 반영해 비운다
    const r = start('feature/pond-r');
    commit(r, 'src/content/pond/r.ts', 'r\n');
    expect(await enqueue(r)).toMatchObject({ status: 'landed' });
    const mine = pendingRuns(dir);
    expect(mine).toHaveLength(1);
    const entry = mine[0].entry;
    expect(entry).toMatchObject({ v: 1, branch: 'feature/pond-r', status: 'landed', retries: 0, precheck: { mode: 'ran', plan: 'pond' } });
    expect(entry.steps.map((item) => item.step)).toEqual(['fetch', 'sync', 'rebase', 'check', 'merge', 'push']);
    expect(entry.steps.find((item) => item.step === 'check')).toMatchObject({ mode: 'reused', attempt: 1 });
    expect(entry.steps.every((item) => Number.isInteger(item.ms) && item.ms >= 0)).toBe(true);

    const s = start('feature/meadow-s');
    commit(s, 'src/content/meadow/s.ts', 's\n');
    expect(await enqueue(s)).toMatchObject({ status: 'landed' });
    // r의 기록은 s의 병합 커밋에 실렸고, s의 기록이 다음을 기다린다
    const file = runLogFile(Date.parse(entry.ended));
    const lines = git(['show', `origin/main:${file}`]).split('\n').map((line) => JSON.parse(line));
    expect(lines.at(-1)).toMatchObject({ id: entry.id, branch: 'feature/pond-r' });
    expect(git(['diff', '--name-only', 'origin/main^1', 'origin/main'])).toContain(file);
    expect(pendingRuns(dir).map((item) => item.entry.branch)).toEqual(['feature/meadow-s']);
  });

  it('미리 check가 실패해도 기록을 남긴다', async () => {
    const dir = stateDir(mainRoot);
    const t = start('fix/lib-t');
    commit(t, 'src/lib/t.ts', 't\n');
    runnerStatus = (args) => (args.includes('test:only') ? 1 : 0);
    const before = pendingRuns(dir).length;
    expect(await enqueue(t)).toMatchObject({ status: 'check-failed' });
    const last = pendingRuns(dir).at(-1).entry;
    expect(pendingRuns(dir)).toHaveLength(before + 1);
    expect(last).toMatchObject({ branch: 'fix/lib-t', status: 'check-failed', queued: null, steps: [], precheck: { mode: 'ran', failed: true, plan: 'shared' } });
    expect(last.precheck.tests).toBeGreaterThanOrEqual(0);
  });
});
