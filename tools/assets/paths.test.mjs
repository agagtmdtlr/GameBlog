import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO_ROOT, currentBranch, git, headBranch } from './paths.mjs';

const root = mkdtempSync(join(tmpdir(), 'paths-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('브랜치 읽기', () => {
  it('HEAD 파일을 읽은 답이 git과 같다', () => {
    // CI 체크아웃은 브랜치가 아닐 수 있다 (그때 git symbolic-ref는 실패하고 답은 'HEAD')
    let expected = 'HEAD';
    try {
      expected = git(['symbolic-ref', '--short', '-q', 'HEAD']);
    } catch {
      // 브랜치 아님
    }
    expect(headBranch(REPO_ROOT)).toBe(expected);
    expect(headBranch(join(REPO_ROOT, 'src', 'lib'))).toBe(headBranch(REPO_ROOT));
  });

  it('워크트리의 gitdir 파일을 따라가고, 브랜치가 아니면 HEAD', () => {
    const repo = join(root, 'repo');
    const gitDir = join(root, 'main.git', 'worktrees', 'repo');
    mkdirSync(repo, { recursive: true });
    mkdirSync(gitDir, { recursive: true });
    writeFileSync(join(repo, '.git'), `gitdir: ${gitDir}\n`);
    writeFileSync(join(gitDir, 'HEAD'), 'ref: refs/heads/fix/editor\n');
    expect(headBranch(join(repo))).toBe('fix/editor');
    expect(currentBranch(repo)).toBe('fix/editor');
    writeFileSync(join(gitDir, 'HEAD'), `${'a'.repeat(40)}\n`);
    expect(headBranch(repo)).toBe('HEAD');
    writeFileSync(join(gitDir, 'HEAD'), 'ref: refs/remotes/x\n');
    expect(headBranch(repo)).toBeUndefined();
  });
});
