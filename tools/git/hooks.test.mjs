// .githooks: 로컬 main은 GAMEBLOG_LAND=1인 git만(reference-transaction), 원격 main은 GAMEBLOG_PUSH_MAIN=1인 push만(pre-push) 바꾼다.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const hooks = fileURLToPath(new URL('../../.githooks', import.meta.url));
const base = realpathSync(mkdtempSync(join(tmpdir(), 'hooks-')));
const repo = join(base, 'repo');
const git = (args, env = {}) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GAMEBLOG_LAND: '', ...env } }).trim();
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('main 참조 훅', { timeout: 30_000 }, () => {
  it('손 커밋·리셋은 거절하고, 도구(GAMEBLOG_LAND=1)와 작업 브랜치는 둔다', () => {
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    git(['config', 'user.name', 'test']);
    git(['config', 'user.email', 'test@example.invalid']);
    git(['commit', '-q', '--allow-empty', '-m', 'init']);
    git(['config', 'core.hooksPath', hooks]);
    const before = git(['rev-parse', 'main']);
    expect(() => git(['commit', '-q', '--allow-empty', '-m', 'by hand'])).toThrow(/PR로 바꿉니다/);
    expect(git(['rev-parse', 'main'])).toBe(before);
    git(['commit', '-q', '--allow-empty', '-m', 'by land'], { GAMEBLOG_LAND: '1' });
    expect(() => git(['reset', '-q', '--hard', before])).toThrow(/PR로 바꿉니다/);
    git(['switch', '-q', '-c', 'feature/x']);
    git(['commit', '-q', '--allow-empty', '-m', 'on branch']);
    expect(() => git(['branch', '-f', 'main', 'feature/x'])).toThrow(/PR로 바꿉니다/);
    git(['branch', '-q', 'fix/y', 'main']);
    expect(git(['log', '-1', '--format=%s', 'main'])).toBe('by land');
  });

  it('원격 main으로 가는 push는 PR 워크플로·편집기 반영(GAMEBLOG_PUSH_MAIN=1)만 한다 (pre-push)', () => {
    const remote = join(base, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    git(['remote', 'add', 'origin', remote]);
    git(['push', '-q', 'origin', 'feature/x'], { GAMEBLOG_PUSH_MAIN: '' });
    expect(() => git(['push', '-q', 'origin', 'feature/x:main'], { GAMEBLOG_PUSH_MAIN: '' })).toThrow(/PR로 바꿉니다/);
    expect(() => git(['push', '-q', '--all', 'origin'], { GAMEBLOG_PUSH_MAIN: '' })).toThrow(/PR로 바꿉니다/);
    git(['push', '-q', 'origin', 'feature/x:main'], { GAMEBLOG_PUSH_MAIN: '1' });
    expect(git(['rev-parse', 'refs/remotes/origin/main'])).toBe(git(['rev-parse', 'feature/x']));
  });

  it('받아 온 origin/main으로 빨리 감기(git pull)는 둔다. 반쪽 상태(작업 파일만 새것, main은 옛것)가 남지 않는다', () => {
    git(['switch', '-q', 'main']);
    expect(git(['merge-base', '--is-ancestor', 'main', 'origin/main']) === '').toBe(true);
    git(['merge', '-q', '--ff-only', 'origin/main']);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'origin/main']));
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('');
    // origin/main이 아닌 곳으로는 여전히 거절
    git(['switch', '-q', 'feature/x']);
    git(['commit', '-q', '--allow-empty', '-m', 'not pushed']);
    git(['switch', '-q', 'main']);
    expect(() => git(['merge', '-q', '--ff-only', 'feature/x'])).toThrow(/PR로 바꿉니다/);
  });
});
