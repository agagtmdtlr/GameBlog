import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BRANCH_PATTERN, branchSlug, claimSlot, leaveQueue, listSlots, readQueue, releaseSlot, slotOf, takeTicket, topicOf, tryLock, worktreesHome } from './state.mjs';

const dir = mkdtempSync(join(tmpdir(), 'gitstate-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('이름', () => {
  it('브랜치 이름 꼴', () => {
    for (const ok of ['feature/desk-clock', 'fix/a', 'docs/x1-y2']) expect(BRANCH_PATTERN.test(ok), ok).toBe(true);
    for (const bad of ['main', 'feature/Desk', 'feat/x', 'feature/a/b', 'feature/-x', 'feature/x-']) expect(BRANCH_PATTERN.test(bad), bad).toBe(false);
    expect(branchSlug('feature/desk-clock')).toBe('feature--desk-clock');
    expect(topicOf('feature/desk-clock')).toBe('desk-clock');
    expect(worktreesHome(join('D:', 'AgentD', 'GameBlog'))).toBe(join('D:', 'AgentD', 'GameBlog-wt'));
  });
});

describe('잠금', () => {
  it('둘 중 하나만 잡는다', () => {
    const path = join(dir, 'lock-a');
    const first = tryLock(path, { branch: 'feature/a' });
    const second = tryLock(path, { branch: 'feature/b' });
    expect(first.release).toBeTypeOf('function');
    expect(second.holder).toMatchObject({ branch: 'feature/a', pid: process.pid });
    first.release();
    expect(existsSync(path)).toBe(false);
    tryLock(path).release();
  });

  it('죽은 프로세스·오래된 잠금은 치우고 잡는다', () => {
    const dead = join(dir, 'lock-dead');
    writeFileSync(dead, JSON.stringify({ branch: 'feature/old', pid: 2 ** 31 - 2, at: Date.now() }));
    const lock = tryLock(dead, { branch: 'feature/new' });
    expect(lock.release).toBeTypeOf('function');
    lock.release();

    const old = join(dir, 'lock-old');
    writeFileSync(old, JSON.stringify({ pid: process.pid, at: 0 }));
    expect(tryLock(old, {}, { staleMs: 1000, now: 10_000 }).release).toBeTypeOf('function');
  });
});

describe('번호표', () => {
  it('먼저 온 차례대로, 떠나면 다음 차례', () => {
    expect(takeTicket(dir, 'feature/a', { now: 1 })).toEqual({ position: 0, ahead: [] });
    expect(takeTicket(dir, 'feature/b', { now: 2 })).toEqual({ position: 1, ahead: ['feature/a'] });
    expect(takeTicket(dir, 'feature/b', { now: 3 }).position).toBe(1);
    leaveQueue(dir, 'feature/a');
    expect(takeTicket(dir, 'feature/b', { now: 4 }).position).toBe(0);
    expect(readQueue(dir).map((ticket) => ticket.branch)).toEqual(['feature/b']);
  });

  it('오래 안 본 번호표는 버린다', () => {
    takeTicket(dir, 'feature/c', { now: 5 });
    expect(takeTicket(dir, 'feature/d', { now: 10_000, expireMs: 100 })).toEqual({ position: 0, ahead: [] });
  });
});

describe('미리 보기 자리', () => {
  it('브랜치마다 하나, 다 차면 null', () => {
    const worktree = dir;
    const first = claimSlot(dir, 'feature/s1', worktree);
    expect(first).toMatchObject({ n: 1, port: 5181 });
    expect(claimSlot(dir, 'feature/s1', worktree).n).toBe(1);
    for (let i = 2; i <= 6; i++) expect(claimSlot(dir, `feature/s${i}`, worktree).n).toBe(i);
    expect(claimSlot(dir, 'feature/s7', worktree)).toBeNull();
    releaseSlot(dir, 'feature/s3');
    expect(claimSlot(dir, 'feature/s7', worktree)).toMatchObject({ n: 3, port: 5183 });
    expect(slotOf(dir, 'feature/s7').n).toBe(3);
    expect(listSlots(dir).every((slot) => !slot.free)).toBe(true);
  });

  it('워크트리가 사라진 자리는 다시 준다', () => {
    const other = mkdtempSync(join(tmpdir(), 'gitstate2-'));
    claimSlot(other, 'feature/gone', join(other, 'missing'));
    expect(claimSlot(other, 'feature/next', other).n).toBe(1);
    rmSync(other, { recursive: true, force: true });
  });
});
