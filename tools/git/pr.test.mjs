// task:pr를 임시 저장소(원래 폴더 + 맨 원격)와 가짜 gh로 돌려 본다. 가짜 gh는 PR 목록·상태를 흉내 내고,
// "병합"은 pr.yml처럼 원격 main에 --no-ff 병합 커밋을 push한다. 진짜 GitHub은 건드리지 않는다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jobState, prTask, prText } from './pr.mjs';
import { readCheck, stateDir } from './state.mjs';
import { startTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'pr-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const ci = join(base, 'ci');
const folders = { contents: ['snake', 'pond'] };
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const commit = (root, file, text, message = `change ${file}`) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', message], root);
};

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  commit(mainRoot, 'src/content/snake/a.ts', 'one\n', 'init');
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
  git(['clone', '-q', remote, ci], base);
  git(['config', 'user.name', 'ci'], ci);
  git(['config', 'user.email', 'ci@example.invalid'], ci);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

/** pr.yml이 하는 병합: 원격 main에 PR 머리를 --no-ff로 합쳐 push */
const ciMerge = (branch) => {
  git(['fetch', '-q', 'origin'], ci);
  git(['checkout', '-q', '--detach', 'origin/main'], ci);
  git(['merge', '-q', '--no-ff', '-m', `Merge branch '${branch}'`, `origin/${branch}`], ci);
  git(['push', '-q', 'origin', 'HEAD:refs/heads/main'], ci);
  git(['push', '-q', 'origin', '--delete', branch], ci);
  return git(['rev-parse', 'HEAD'], ci);
};

/** 가짜 gh. `outcome(pr, views)`가 view 때마다 PR을 고친다 */
function fakeGh(outcome) {
  const calls = [];
  let pr = null;
  let views = 0;
  const ok = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: '' });
  const gh = (args) => {
    calls.push(args);
    const [group, verb] = args;
    if (group !== 'pr') return { status: 1, stdout: '', stderr: 'unknown' };
    if (verb === 'list') return ok(pr && pr.state === 'OPEN' ? [pr] : []);
    if (verb === 'create') {
      const branch = args[args.indexOf('--head') + 1];
      pr = { number: 7, url: 'https://example.invalid/pr/7', state: 'OPEN', isDraft: args.includes('--draft'), branch, headRefOid: git(['rev-parse', `refs/remotes/origin/${branch}`]), statusCheckRollup: [] };
      return ok(null);
    }
    if (verb === 'view') {
      outcome(pr, ++views);
      return ok(pr);
    }
    return { status: 1, stdout: '', stderr: 'unknown' };
  };
  return { gh, calls };
}

const run = (cwd, gh, extra = {}) =>
  prTask({ cwd, gh, folders, runner: () => 0, assetsPending: () => [], checkPort: async () => false, cleanupMode: 'inline', pollMs: 1, log: quiet, ...extra });

describe('task:pr', { timeout: 60_000 }, () => {
  it('push하고 PR을 열고, CI가 병합하면 워크트리·브랜치를 정리한다', async () => {
    const top = startTask({ branch: 'feature/pond-a', cwd: mainRoot, log: quiet }).path;
    commit(top, 'src/content/pond/a.ts', 'a\n', '연못을 더한다');
    const runner = [];
    const { gh, calls } = fakeGh((pr, views) => {
      if (views === 1) pr.statusCheckRollup = [{ name: 'land', status: 'IN_PROGRESS' }];
      if (views === 2) {
        const merge = ciMerge(pr.branch);
        Object.assign(pr, { state: 'MERGED', mergeCommit: { oid: merge } });
      }
    });
    const result = await run(top, gh, { runner: (args) => (runner.push(args), 0) });
    expect(result).toMatchObject({ status: 'landed', url: 'https://example.invalid/pr/7' });
    // 테스트·빌드는 CI에 맡긴다 (통과 기록도 남기지 않는다)
    expect(runner).toEqual([]);
    expect(readCheck(stateDir(mainRoot), 'feature/pond-a')).toBeNull();
    const create = calls.find((args) => args[1] === 'create');
    expect(create.slice(create.indexOf('--title'), create.indexOf('--title') + 2)).toEqual(['--title', '연못을 더한다']);
    expect(existsSync(top)).toBe(false);
    expect(git(['branch', '--list', 'feature/pond-a'])).toBe('');
    expect(git(['log', '-1', '--format=%s', 'origin/main'])).toBe("Merge branch 'feature/pond-a'");
  });

  it('초안은 열기만 하고, --test면 로컬에서도 테스트한다', async () => {
    const top = startTask({ branch: 'feature/snake-b', cwd: mainRoot, log: quiet }).path;
    commit(top, 'src/content/snake/b.ts', 'b\n');
    const runner = [];
    const { gh } = fakeGh(() => {
      throw new Error('초안은 기다리지 않는다');
    });
    const result = await run(top, gh, { draft: true, test: true, runner: (args) => (runner.push(args), 0) });
    expect(result).toMatchObject({ status: 'opened' });
    expect(runner).toEqual([['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(git(['rev-parse', 'origin/feature/snake-b'])).toBe(git(['rev-parse', 'HEAD'], top));
    expect(existsSync(top)).toBe(true);
  });

  it('CI가 실패하면 check-failed로 돌려주고 워크트리를 둔다', async () => {
    const top = startTask({ branch: 'fix/pond-c', cwd: mainRoot, log: quiet }).path;
    commit(top, 'src/content/pond/c.ts', 'c\n');
    const { gh } = fakeGh((pr) => {
      pr.statusCheckRollup = [{ name: 'land', status: 'COMPLETED', conclusion: 'FAILURE' }];
    });
    expect(await run(top, gh)).toMatchObject({ status: 'check-failed' });
    expect(existsSync(top)).toBe(true);
  });

  it('검사 작업이 안 나타나고 워크플로 실행이 실패로 끝났으면(워크플로 파일 오류) check-failed', async () => {
    const top = startTask({ branch: 'fix/pond-e', cwd: mainRoot, log: quiet }).path;
    commit(top, 'src/content/pond/e.ts', 'e\n');
    let t = 0;
    const { gh: prGh } = fakeGh(() => {});
    const gh = (args) =>
      args[0] === 'run' ? { status: 0, stdout: JSON.stringify([{ status: 'completed', conclusion: 'failure', url: 'https://example.invalid/run/1' }]), stderr: '' } : prGh(args);
    const result = await run(top, gh, { now: () => (t += 30_000) });
    expect(result).toMatchObject({ status: 'check-failed' });
    expect(result.message).toContain('https://example.invalid/run/1');
  });

  it('통과했는데 병합되지 않으면 오래 기다리지 않는다', async () => {
    const top = startTask({ branch: 'fix/pond-d', cwd: mainRoot, log: quiet }).path;
    commit(top, 'src/content/pond/d.ts', 'd\n');
    let t = 0;
    const { gh } = fakeGh((pr) => {
      pr.statusCheckRollup = [{ name: 'land', status: 'COMPLETED', conclusion: 'SUCCESS' }];
    });
    expect(await run(top, gh, { now: () => (t += 60_000), mergeGraceMs: 120_000 })).toMatchObject({ status: 'blocked' });
  });
});

describe('PR 글과 CI 상태', () => {
  it('검사 목록에서 pr.yml 작업을 찾는다', () => {
    expect(jobState({ statusCheckRollup: [] })).toBeNull();
    expect(jobState({ statusCheckRollup: [{ name: 'land', status: 'QUEUED' }] })).toBe('pending');
    expect(jobState({ statusCheckRollup: [{ name: 'land', status: 'COMPLETED', conclusion: 'SKIPPED' }] })).toBe('success');
    expect(jobState({ statusCheckRollup: [{ name: 'land', status: 'COMPLETED', conclusion: 'CANCELLED' }] })).toBe('failure');
  });

  it('커밋이 여럿이면 첫 커밋 제목 외 몇 개', () => {
    const top = startTask({ branch: 'docs/many', cwd: mainRoot, log: quiet }).path;
    commit(top, 'docs/a.md', 'a\n', '첫째');
    commit(top, 'docs/b.md', 'b\n', '둘째');
    const { title, body } = prText(top, git(['rev-parse', 'origin/main']), 'docs/many');
    expect(title).toBe('첫째 외 1개');
    expect(body).toContain('- 둘째');
  });
});
