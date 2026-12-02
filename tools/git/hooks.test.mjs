// .githooks/reference-transaction: main은 GAMEBLOG_LAND=1인 git만 바꾼다.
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
  it('손 커밋·리셋은 거절하고, 병합 대기열(GAMEBLOG_LAND=1)과 작업 브랜치는 둔다', () => {
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    git(['config', 'user.name', 'test']);
    git(['config', 'user.email', 'test@example.invalid']);
    git(['commit', '-q', '--allow-empty', '-m', 'init']);
    git(['config', 'core.hooksPath', hooks]);
    const before = git(['rev-parse', 'main']);
    expect(() => git(['commit', '-q', '--allow-empty', '-m', 'by hand'])).toThrow(/병합 대기열/);
    expect(git(['rev-parse', 'main'])).toBe(before);
    git(['commit', '-q', '--allow-empty', '-m', 'by land'], { GAMEBLOG_LAND: '1' });
    expect(() => git(['reset', '-q', '--hard', before])).toThrow(/병합 대기열/);
    git(['switch', '-q', '-c', 'feature/x']);
    git(['commit', '-q', '--allow-empty', '-m', 'on branch']);
    expect(() => git(['branch', '-f', 'main', 'feature/x'])).toThrow(/병합 대기열/);
    git(['branch', '-q', 'fix/y', 'main']);
    expect(git(['log', '-1', '--format=%s', 'main'])).toBe('by land');
  });
});
