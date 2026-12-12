import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { dropRuns, isRunLogFile, keepRun, pendingRuns, runEntry, runLogFile, runRecorder, treeWithRuns } from './runLog.mjs';

const base = mkdtempSync(join(tmpdir(), 'runlog-test-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

describe('runRecorder', () => {
  it('단계마다 걸린 시간과 자세히를 모은다', () => {
    let t = 1_000;
    const recorder = runRecorder(() => t);
    recorder.start('fetch', { attempt: 1 });
    t += 2_000;
    recorder.start('check', { attempt: 1 });
    recorder.note({ mode: 'ran', tests: 200 });
    t += 240_000;
    recorder.start('fetch', { attempt: 2 });
    t += 1_000;
    expect(recorder.done()).toBe(243_000);
    expect(recorder.steps()).toEqual([
      { step: 'fetch', attempt: 1, ms: 2_000 },
      { step: 'check', attempt: 1, mode: 'ran', tests: 200, ms: 240_000 },
      { step: 'fetch', attempt: 2, ms: 1_000 },
    ]);
    expect(recorder.timings()).toEqual({ fetch: 3_000, check: 240_000, total: 243_000 });
  });
});

describe('기록 파일', () => {
  it('달마다 한 파일, 기록 폴더만 기록 파일이다', () => {
    expect(runLogFile(Date.parse('2026-12-31T23:59:00Z'))).toBe('logs/landing/2026-12.jsonl');
    expect(isRunLogFile('logs/landing/2026-12.jsonl')).toBe(true);
    expect(isRunLogFile('docs/logs/landing.md')).toBe(false);
  });

  it('끝난 기록을 두고, 트리의 달 파일에 덧붙이고, 실은 것을 지운다', () => {
    const repo = join(base, 'repo');
    git(['init', '-q', repo], base);
    git(['config', 'core.autocrlf', 'false'], repo);
    const dir = join(base, 'state');
    const entry = (id, started, ended) =>
      runEntry({ id, branch: `fix/${id}`, queuedAt: started - 500, startedAt: started, endedAt: ended, result: { status: 'landed', message: 'ok\n둘째 줄', merge: 'abc' }, precheck: { mode: 'ran', ms: 10 }, steps: [{ step: 'fetch', ms: 5 }] });
    const nov = Date.parse('2026-11-30T23:00:00Z');
    const dec = Date.parse('2026-12-01T01:00:00Z');
    keepRun(dir, entry('b', dec, dec + 100));
    keepRun(dir, entry('a', nov, nov + 100));
    const runs = pendingRuns(dir);
    expect(runs.map((run) => run.entry.id)).toEqual(['a', 'b']);
    expect(runs[0].entry).toMatchObject({ v: 1, waitMs: 500, totalMs: 100, message: 'ok', merge: 'abc' });

    const empty = git(['write-tree'], repo);
    expect(treeWithRuns(repo, empty, [])).toBe(empty);
    const first = treeWithRuns(repo, empty, runs.map((run) => run.entry));
    const second = treeWithRuns(repo, first, [entry('c', dec + 200, dec + 300)]);
    expect(git(['show', `${second}:logs/landing/2026-11.jsonl`], repo).split('\n').map((line) => JSON.parse(line).id)).toEqual(['a']);
    expect(git(['show', `${second}:logs/landing/2026-12.jsonl`], repo).split('\n').map((line) => JSON.parse(line).id)).toEqual(['b', 'c']);
    // 작업 파일·색인은 그대로
    expect(git(['status', '--porcelain'], repo)).toBe('');

    dropRuns(dir, runs.map((run) => run.name));
    expect(pendingRuns(dir)).toEqual([]);
  });
});
