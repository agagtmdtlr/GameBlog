import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BRANCH_PATTERN, PREVIEW_IDLE_MS, branchSlug, claimPreview, leaveQueue, previewOf, readPreview, readPreviewQueue, readQueue, releasePreview,
  takeTicket, topicOf, touchPreview, tryLock, worktreesHome,
} from './state.mjs';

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

describe('미리 보기 자리 (하나, 쓰고 있으면 기다림)', () => {
  const fresh = () => mkdtempSync(join(tmpdir(), 'gitpreview-'));

  it('비었으면 받고, 주인이 다시 받아도 그대로, 다른 브랜치는 번호표를 받고 기다린다', () => {
    const state = fresh();
    const a = claimPreview(state, 'feature/a', state, { running: false, now: 1000 });
    expect(a).toMatchObject({ owner: { branch: 'feature/a', worktree: state, at: 1000, seen: 1000 }, took: null });
    expect(claimPreview(state, 'feature/a', state, { running: true, now: 2000 }).owner).toMatchObject({ branch: 'feature/a', at: 1000, seen: 2000 });
    const b = claimPreview(state, 'feature/b', state, { running: true, now: 3000 });
    expect(b).toMatchObject({ waiting: 0, ahead: [], owner: { branch: 'feature/a' } });
    expect(readPreviewQueue(state).map((ticket) => ticket.branch)).toEqual(['feature/b']);
    // land의 번호표와는 다른 줄이다
    expect(readQueue(state)).toEqual([]);
    expect(releasePreview(state, 'feature/a')).toMatchObject({ branch: 'feature/a' });
    expect(claimPreview(state, 'feature/b', state, { running: false, now: 4000 })).toMatchObject({ owner: { branch: 'feature/b' }, took: null });
    expect(readPreviewQueue(state)).toEqual([]);
    expect(previewOf(state, 'feature/b')).toMatchObject({ branch: 'feature/b' });
    expect(previewOf(state, 'feature/a')).toBeNull();
    rmSync(state, { recursive: true, force: true });
  });

  it('주인 서버가 꺼진 채 오래 지나면 넘겨받고, 켜진 것을 보면 다시 센다', () => {
    const state = fresh();
    claimPreview(state, 'feature/a', state, { running: false, now: 0 });
    expect(claimPreview(state, 'feature/b', state, { running: false, now: PREVIEW_IDLE_MS - 1 }).waiting).toBe(0);
    // 기다리는 쪽이 주인 서버가 켜진 것을 보면 그때부터 다시 센다
    expect(claimPreview(state, 'feature/b', state, { running: true, now: PREVIEW_IDLE_MS + 5 }).waiting).toBe(0);
    expect(readPreview(state).seen).toBe(PREVIEW_IDLE_MS + 5);
    expect(claimPreview(state, 'feature/b', state, { running: false, now: PREVIEW_IDLE_MS * 2 }).waiting).toBe(0);
    const took = claimPreview(state, 'feature/b', state, { running: false, now: PREVIEW_IDLE_MS * 2 + 10 });
    expect(took).toMatchObject({ owner: { branch: 'feature/b' }, took: 'feature/a' });
    rmSync(state, { recursive: true, force: true });
  });

  it('주인 워크트리가 없으면 바로 넘겨받는다', () => {
    const state = fresh();
    claimPreview(state, 'feature/gone', join(state, 'missing'), { running: false, now: 0 });
    expect(claimPreview(state, 'feature/next', state, { running: false, now: 1 })).toMatchObject({ owner: { branch: 'feature/next' }, took: 'feature/gone' });
    rmSync(state, { recursive: true, force: true });
  });

  it('자리가 나면 먼저 온 번호표부터 받는다', () => {
    const state = fresh();
    claimPreview(state, 'feature/a', state, { running: true, now: 0 });
    claimPreview(state, 'feature/b', state, { running: true, now: 1 });
    expect(claimPreview(state, 'feature/c', state, { running: true, now: 2 })).toMatchObject({ waiting: 1, ahead: ['feature/b'] });
    releasePreview(state, 'feature/a');
    expect(claimPreview(state, 'feature/c', state, { running: false, now: 3 })).toMatchObject({ waiting: 1, owner: null });
    expect(claimPreview(state, 'feature/b', state, { running: false, now: 4 }).owner.branch).toBe('feature/b');
    // 기다리다 그만두면(--release) 번호표도 버린다
    releasePreview(state, 'feature/c');
    expect(readPreviewQueue(state)).toEqual([]);
    rmSync(state, { recursive: true, force: true });
  });

  it('실행기가 띄우면 주인 기록의 seen만 고친다', () => {
    const state = fresh();
    claimPreview(state, 'feature/a', state, { running: false, now: 0 });
    touchPreview(state, 'feature/other', { now: 50 });
    expect(readPreview(state).seen).toBe(0);
    touchPreview(state, 'feature/a', { now: 60 });
    expect(readPreview(state)).toMatchObject({ branch: 'feature/a', at: 0, seen: 60 });
    rmSync(state, { recursive: true, force: true });
  });
});
