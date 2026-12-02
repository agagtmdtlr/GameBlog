import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { setRun } from '../git/overlay.mjs';
import { SlotError, slotCommand } from './slot.mjs';

const base = mkdtempSync(join(tmpdir(), 'slot-'));
const dir = join(base, 'state');
const worktree = join(base, 'wt');
mkdirSync(join(dir, 'preview'), { recursive: true });
mkdirSync(join(worktree, 'node_modules/vite/bin'), { recursive: true });
writeFileSync(join(worktree, 'node_modules/vite/bin/vite.js'), '');
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('미리 보기 자리 실행기', () => {
  it('빈 자리·없는 워크트리·잘못된 번호는 안내하고 멈춘다', () => {
    expect(() => slotCommand({ dir, n: 0 })).toThrow(SlotError);
    expect(() => slotCommand({ dir, n: 2 })).toThrow(/task:preview/);
    writeFileSync(join(dir, 'preview/3.lock'), JSON.stringify({ branch: 'fix/gone', worktree: join(base, 'gone') }));
    expect(() => slotCommand({ dir, n: 3 })).toThrow(/워크트리가 없습니다/);
  });

  it('워크트리의 vite를 자리 포트로, 오버레이 기록을 붙여 띄운다', () => {
    writeFileSync(join(dir, 'preview/1.lock'), JSON.stringify({ branch: 'feature/desk-clock', worktree }));
    setRun(dir, 'feature/desk-clock', 'launch', { args: ['--open', '--port', '9999'], env: { DEBUG: 'overlay', KEEP: 'overlay' } });
    const plan = slotCommand({ dir, n: 1, env: { KEEP: 'shell' }, extra: ['--host'], node: 'node' });
    expect(plan.command).toBe('node');
    expect(plan.cwd).toBe(worktree);
    expect(plan.args).toEqual([join(worktree, 'node_modules/vite/bin/vite.js'), '--open', '--port', '9999', '--host', '--port', '5181', '--strictPort']);
    expect(plan.env).toEqual({ DEBUG: 'overlay', KEEP: 'shell', GAMEBLOG_BRANCH: 'feature/desk-clock' });
  });
});
