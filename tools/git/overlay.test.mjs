import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { TARGETS, addPromote, effectiveRun, formatLaunch, overlaySlugs, pendingPromotes, promoteOverlay, readOverlay, removeOverlay, setRun } from './overlay.mjs';

const base = mkdtempSync(join(tmpdir(), 'overlay-'));
const dir = join(base, 'state');
const worktree = join(base, 'wt');
afterAll(() => rmSync(base, { recursive: true, force: true }));

const launch = { version: '0.0.1', configurations: [{ name: 'gameblog', runtimeExecutable: 'npm', port: 5173 }, { name: 'old', port: 1 }] };

describe('세션별 로컬 기록', () => {
  it('run 값은 브랜치마다 따로, 겹쳐 쓰기 차례대로', () => {
    setRun(dir, 'feature/a', 'launch', { args: ['--open'], env: { DEBUG: '1', MODE: 'x' } });
    setRun(dir, 'feature/a', 'launch', { env: { MODE: '' } });
    expect(readOverlay(dir, 'feature/a', 'launch').run).toEqual({ args: ['--open'], env: { DEBUG: '1' } });
    expect(readOverlay(dir, 'feature/b', 'launch').run).toEqual({ args: [], env: {} });
    expect(effectiveRun(dir, 'feature/a', 'launch', { args: ['--host'], env: { DEBUG: '2' } })).toEqual({ args: ['--open', '--host'], env: { DEBUG: '2' } });
    expect(effectiveRun(dir, null, 'launch')).toEqual({ args: [], env: {} });
    expect(overlaySlugs(dir)).toEqual(['feature--a']);
    setRun(dir, 'feature/a', 'launch', { clear: true });
    expect(existsSync(join(dir, 'overlay/feature--a/launch.json'))).toBe(false);
    expect(() => readOverlay(dir, 'feature/a', 'nope')).toThrow(/기록할 수 없는/);
  });

  it('promote는 병합 전에 워크트리의 버전 파일에 반영하고 기록에서 뺀다', () => {
    mkdirSync(join(worktree, '.claude'), { recursive: true });
    writeFileSync(join(worktree, '.claude/launch.json'), formatLaunch(launch));
    addPromote(dir, 'feature/a', 'launch', { name: 'wt-extra', runtimeExecutable: 'node', port: 5190 });
    addPromote(dir, 'feature/a', 'launch', { name: 'old', remove: true });
    setRun(dir, 'feature/a', 'launch', { args: ['--open'] });
    expect(pendingPromotes(dir, 'feature/a')).toEqual([{ target: 'launch', file: '.claude/launch.json', count: 2 }]);
    expect(promoteOverlay(dir, 'feature/a', worktree)).toEqual(['.claude/launch.json']);
    const after = JSON.parse(readFileSync(join(worktree, '.claude/launch.json'), 'utf8'));
    expect(after.configurations.map((entry) => entry.name)).toEqual(['gameblog', 'wt-extra']);
    expect(pendingPromotes(dir, 'feature/a')).toEqual([]);
    expect(readOverlay(dir, 'feature/a', 'launch').run.args).toEqual(['--open']);
    removeOverlay(dir, 'feature/a');
    expect(overlaySlugs(dir)).toEqual([]);
  });

  it('launch 반영은 이름 없는 항목을 받지 않는다', () => {
    expect(() => TARGETS.launch.apply(formatLaunch(launch), [{ port: 1 }])).toThrow(/name/);
  });
});
