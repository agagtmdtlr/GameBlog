import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { bottleneckReport, duration, entryDurations, isSlow, listProgress, progressReport, progressTracker, readProgress, stepStats } from './progress.mjs';

const base = mkdtempSync(join(tmpdir(), 'progress-test-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const entry = (id, { precheck = { mode: 'ran', ms: 70_000, tests: 60_000, build: 3_000 }, waitMs = 1_000, steps = [], status = 'landed' } = {}) => ({
  v: 1, id, branch: `fix/${id}`, status, retries: 0, queued: '2026-12-13T00:00:00.000Z', started: `2026-12-13T00:0${id.length}:00.000Z`,
  waitMs, totalMs: steps.reduce((sum, step) => sum + step.ms, 0), precheck, steps,
});

describe('progressTracker', () => {
  it('단계를 바꿀 때마다 앞 단계를 history에 닫고, 다른 프로세스가 이어 쓴다', () => {
    const dir = join(base, 'track');
    let t = 1_000;
    const session = progressTracker(dir, 'feature/a', { clock: () => t, pid: 11, fresh: true });
    session.set('precheck', 'sync');
    t += 5_000;
    session.set('precheck', 'tests', 'npm run test:only home');
    t += 60_000;
    session.set('queue', 'wait');
    t += 2_000;
    const agent = progressTracker(dir, 'feature/a', { clock: () => t, pid: 22 });
    agent.set('agent', 'check');
    agent.note('tests: npm run test:only home');
    expect(readProgress(dir, 'feature/a')).toMatchObject({
      branch: 'feature/a', pid: 22, began: 1_000, phase: 'agent', step: 'check', detail: 'tests: npm run test:only home', since: 68_000,
      history: [
        { phase: 'precheck', step: 'sync', ms: 5_000 },
        { phase: 'precheck', step: 'tests', ms: 60_000 },
        { phase: 'queue', step: 'wait', ms: 2_000 },
      ],
    });
    expect(listProgress(dir).map((item) => item.branch)).toEqual(['feature/a']);
    agent.clear();
    expect(listProgress(dir)).toEqual([]);
  });
});

describe('평소 시간', () => {
  it('기록 한 줄을 단계별 시간으로 나눈다', () => {
    expect(entryDurations(entry('a', { steps: [{ step: 'fetch', ms: 2_000 }, { step: 'push', ms: 6_000 }] }))).toEqual([
      ['precheck:sync', 7_000], ['precheck:tests', 60_000], ['precheck:build', 3_000], ['queue:wait', 1_000], ['agent:fetch', 2_000], ['agent:push', 6_000],
    ]);
    expect(entryDurations(entry('b', { precheck: { mode: 'skipped', reason: 'conflict' }, waitMs: null }))).toEqual([]);
  });

  it('중앙값·p90으로 늦었는지 본다', () => {
    const entries = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((s, i) => entry(String(i), { steps: [{ step: 'check', ms: s * 1000 }] }));
    const stats = stepStats(entries);
    expect(stats['agent:check']).toMatchObject({ n: 10, median: 50_000, p90: 90_000, max: 100_000 });
    expect(isSlow(180_000, stats['agent:check'])).toBe(false);
    expect(isSlow(181_000, stats['agent:check'])).toBe(true);
    expect(isSlow(9 * 60_000, undefined)).toBe(false);
    expect(isSlow(11 * 60_000, { n: 2, p90: 1_000 })).toBe(true);
  });

  it('시간을 짧게 쓴다', () => {
    expect(duration(47_400)).toBe('47초');
    expect(duration(185_000)).toBe('3분 05초');
    expect(duration(3_720_000)).toBe('1시간 02분');
  });
});

describe('progressReport', () => {
  const stats = { 'agent:check': { n: 5, median: 3_000, p90: 10_000, max: 12_000 } };
  const now = 1_000_000;
  const item = (branch, phase, step, { pid = 1, since = now - 5_000, history = [] } = {}) => ({ branch, pid, phase, step, detail: null, since, began: since - 1_000, history });

  it('늦은 단계와 멈춘 단계를 알리고, 대기열에서 빠진 대기 기록은 남은 것으로 본다', () => {
    const report = progressReport({
      progress: [
        item('feature/slow', 'agent', 'check', { since: now - 60_000, history: [{ phase: 'precheck', step: 'tests', ms: 7_000 }] }),
        item('feature/dead', 'precheck', 'tests', { pid: 99 }),
        item('feature/gone', 'queue', 'wait', { since: now - 60_000 }),
        item('feature/fresh', 'queue', 'wait', { since: now - 1_000 }),
        item('feature/next', 'queue', 'wait'),
      ],
      queue: [{ branch: 'feature/slow' }, { branch: 'feature/next' }, { branch: 'feature/quiet' }],
      lock: { branch: 'agent feature/slow: check', pid: 1, at: now },
      stats,
      now,
      alive: (pid) => pid !== 99,
    });
    expect(report.stale).toEqual(['feature/gone']);
    expect(report.warnings).toEqual([
      expect.stringMatching(/^feature\/slow: 에이전트 check 1분 00초째 ⚠ 늦음 \(평소 중앙값 3초, p90 10초\)/),
      expect.stringMatching(/^feature\/dead: 미리 check tests .*⚠ 멈춤: 적던 프로세스\(pid 99\)가 없습니다/),
    ]);
    const text = report.lines.join('\n');
    expect(text).toContain('지난 단계: 미리 check tests 7초');
    expect(text).toContain('feature/next  대기열 wait · 앞: feature/slow');
    expect(text).toContain('feature/quiet  대기열 (진행 기록 없음)');
    expect(text).not.toContain('feature/gone');
  });

  it('에이전트 진행 기록이 없으면 잠금을 보여 준다', () => {
    const report = progressReport({ progress: [], lock: { branch: 'agent feature/x: fetch', pid: 5, at: now - 2_000 }, now, alive: () => false });
    expect(report.lines).toEqual(['  잠금: agent feature/x: fetch (pid 5, 2초 전 마지막으로 움직임)  ⚠ 주인 프로세스가 없습니다']);
  });
});

describe('bottleneckReport', () => {
  it('결과 수, 단계별 시간, 병목, 오래 걸린 건을 보여 준다', () => {
    const lines = bottleneckReport([
      entry('a', { steps: [{ step: 'check', ms: 3_000 }, { step: 'push', ms: 6_000 }] }),
      entry('bb', { precheck: { mode: 'ran', ms: 700_000, tests: 690_000, build: 3_000, plan: 'all' }, steps: [{ step: 'check', ms: 200_000 }, { step: 'push', ms: 6_000 }] }),
      entry('ccc', { status: 'conflict', steps: [{ step: 'rebase', ms: 1_000 }] }),
    ]).join('\n');
    expect(lines).toContain('랜딩 기록 3건 (2026-12-13 ~ 2026-12-13): landed 2, conflict 1');
    expect(lines).toContain('세션 시간의 병목: 미리 check tests');
    expect(lines).toContain('잠금 안 병목 (뒤 차례가 기다리는 시간): 에이전트 check');
    expect(lines).toMatch(/오래 걸린 3건[^\n]*\n {2}2026-12-13 00:02 {2}fix\/bb {2}landed {2}15분 07초 {2}가장 긴 단계: 미리 check tests 11분 30초 {2}테스트 all/);
    expect(bottleneckReport([])).toEqual(['랜딩 기록이 없습니다']);
  });
});
