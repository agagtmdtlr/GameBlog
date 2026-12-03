import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPreviewStart, lastPreviewCommand, shouldRelease } from './guardPreview.mjs';

const mainRoot = resolve('/repo/GameBlog');
const wt = resolve('/repo/GameBlog-wt/topic');
const other = resolve('/repo/GameBlog-wt/other');
const call = (command, cwd = mainRoot, name = 'Bash') =>
  JSON.stringify({ type: 'assistant', cwd, message: { content: [{ type: 'tool_use', name, input: { command } }] } });
const user = JSON.stringify({ type: 'user', message: { content: 'npm run task:preview' } });

describe('미리 보기 자리 훅', () => {
  it('마지막 task:preview 명령과 그 폴더', () => {
    expect(lastPreviewCommand([user, 'not json'])).toBeNull();
    expect(lastPreviewCommand([call(`cd ${wt} && npm run task:preview`), call('git status')])).toEqual({ dir: wt, kind: 'claim' });
    expect(lastPreviewCommand([call('npm run task:preview', wt, 'PowerShell')])).toEqual({ dir: wt, kind: 'claim' });
    expect(lastPreviewCommand([call(`cd ${wt} && npm run task:preview`), call(`Set-Location ${wt}; npm run task:preview -- --release`)])).toEqual({ dir: wt, kind: 'release' });
    expect(lastPreviewCommand([call(`node ${join(mainRoot, 'tools/git/task.mjs')} preview`, other)])).toEqual({ dir: other, kind: 'claim' });
  });

  it('preview_start 앞: 이 세션이 받은 자리여야 한다', () => {
    const owner = { branch: 'feature/topic', worktree: wt };
    const claim = { dir: wt, kind: 'claim' };
    expect(checkPreviewStart({ owner, last: claim })).toBeNull();
    expect(checkPreviewStart({ owner: null, last: claim })).toMatch(/비었습니다/);
    expect(checkPreviewStart({ owner, last: null })).toMatch(/task:preview/);
    expect(checkPreviewStart({ owner, last: { dir: wt, kind: 'release' } })).toMatch(/task:preview/);
    expect(checkPreviewStart({ owner: { branch: 'feature/other', worktree: other }, last: claim })).toMatch(/feature\/other/);
  });

  it('preview_stop 뒤: 이 세션이 받은 자리만 돌려준다', () => {
    const owner = { branch: 'feature/topic', worktree: wt };
    expect(shouldRelease({ owner, last: { dir: wt, kind: 'claim' } })).toBe(true);
    expect(shouldRelease({ owner, last: { dir: other, kind: 'claim' } })).toBe(false);
    expect(shouldRelease({ owner, last: { dir: wt, kind: 'release' } })).toBe(false);
    expect(shouldRelease({ owner: null, last: { dir: wt, kind: 'claim' } })).toBe(false);
  });
});
