// 랜딩 진행 상황과 병목 보기 (docs/dev/workflow/internals.md "랜딩 진행", M27).
// 랜딩 하나(브랜치 하나)가 지금 어느 단계에 있는지를 상태 폴더 `progress/<브랜치>.json`에 적는다.
//   미리 check(잠금 밖, enqueue한 세션): sync → tests → build
//   대기열: wait
//   에이전트(잠금 안): fetch → sync → rebase → check → merge → push
// 단계를 바꿀 때마다 앞 단계를 history에 닫아 넣는다. 랜딩이 끝나면(결과를 쓰면) 지운다.
// task:status·task:watch는 이것과 형상의 랜딩 기록(M25)에서 뽑은 평소 시간을 견줘 늦거나 멈춘 단계를 알리고,
// task:report는 랜딩 기록을 모아 단계별 시간과 병목을 보여 준다.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { RUN_LOG_DIR, pendingRuns } from './runLog.mjs';
import { branchSlug, isAlive, readJson, tryGit, writeJson } from './state.mjs';

/** 평소 기록이 모자랄 때(3건 미만) 늦었다고 보는 시간 */
export const SLOW_FALLBACK_MS = 10 * 60 * 1000;
/** 단계 이름 (보여 줄 때) */
const PHASE_NAMES = { precheck: '미리 check', queue: '대기열', agent: '에이전트' };

const progressDir = (dir) => join(dir, 'progress');
const progressPath = (dir, branch) => join(progressDir(dir), `${branchSlug(branch)}.json`);

export const readProgress = (dir, branch) => readJson(progressPath(dir, branch), null);
export const removeProgress = (dir, branch) => rmSync(progressPath(dir, branch), { force: true });

/** 모든 진행 기록 (시작 순) */
export function listProgress(dir) {
  let names = [];
  try {
    names = readdirSync(progressDir(dir)).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }
  return names
    .map((name) => readJson(join(progressDir(dir), name), null))
    .filter(Boolean)
    .sort((a, b) => a.began - b.began);
}

/**
 * 진행 기록기. set(phase, step, detail)은 앞 단계를 history에 닫고 새 단계를 연다. note(detail)는 지금 단계의 설명만 바꾼다.
 * fresh면 새 랜딩으로 시작하고, 아니면 앞 프로세스(enqueue한 세션)가 적은 history에 이어 쓴다. clear()는 기록을 지운다.
 */
export function progressTracker(dir, branch, { clock = () => Date.now(), pid = process.pid, fresh = false } = {}) {
  const earlier = fresh ? null : readProgress(dir, branch);
  // 이어 쓸 때는 앞 프로세스가 열어 둔 단계(보통 대기)도 이어받아, 다음 set이 그것을 닫는다
  const state = earlier
    ? { ...earlier, history: earlier.history ?? [] }
    : { branch, pid, began: clock(), history: [], phase: null, step: null, detail: null, since: null };
  const save = () => writeJson(progressPath(dir, branch), state);
  return {
    set(phase, step, detail = null) {
      const at = clock();
      if (state.phase) state.history.push({ phase: state.phase, step: state.step, ms: at - state.since });
      Object.assign(state, { pid, phase, step, detail, since: at });
      save();
    },
    note(detail) {
      if (!state.phase) return;
      state.detail = detail;
      save();
    },
    clear: () => removeProgress(dir, branch),
  };
}

// ---------- 평소 시간 ----------

/** 형상의 랜딩 기록(M25)과 아직 안 실린 기록. ref는 받아 둔 origin/main(없으면 main) */
export function readRunLog(mainRoot, dir) {
  const ref = tryGit(['rev-parse', '--verify', '-q', 'origin/main'], mainRoot) ? 'origin/main' : 'main';
  const files = (tryGit(['ls-tree', '--name-only', `${ref}:${RUN_LOG_DIR}`], mainRoot) ?? '').split('\n').filter((name) => name.endsWith('.jsonl'));
  const entries = [];
  for (const file of files.sort()) {
    const text = tryGit(['cat-file', 'blob', `${ref}:${RUN_LOG_DIR}/${file}`], mainRoot) ?? '';
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        entries.push(JSON.parse(line));
      } catch {
        // 깨진 줄은 건너뛴다
      }
    }
  }
  const seen = new Set(entries.map((entry) => entry.id));
  for (const { entry } of pendingRuns(dir)) if (!seen.has(entry.id)) entries.push(entry);
  return entries.sort((a, b) => Date.parse(a.started) - Date.parse(b.started));
}

/** 랜딩 기록 한 줄을 단계별 걸린 시간 [[`단계:세부`, ms]]로 */
export function entryDurations(entry) {
  const out = [];
  const pre = entry.precheck;
  if (pre?.mode === 'ran' && Number.isFinite(pre.ms)) {
    const tests = pre.tests ?? 0;
    const build = pre.build ?? 0;
    out.push(['precheck:sync', Math.max(0, pre.ms - tests - build)]);
    if (pre.tests !== undefined) out.push(['precheck:tests', tests]);
    if (pre.build !== undefined) out.push(['precheck:build', build]);
  }
  if (Number.isFinite(entry.waitMs)) out.push(['queue:wait', entry.waitMs]);
  for (const step of entry.steps ?? []) if (Number.isFinite(step.ms)) out.push([`agent:${step.step}`, step.ms]);
  return out;
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];

/** 단계별 평소 시간: { `단계:세부`: { n, median, p90, max, sum } } */
export function stepStats(entries) {
  const groups = {};
  for (const entry of entries) for (const [key, ms] of entryDurations(entry)) (groups[key] ??= []).push(ms);
  const stats = {};
  for (const [key, list] of Object.entries(groups)) {
    const sorted = list.sort((a, b) => a - b);
    stats[key] = { n: sorted.length, median: percentile(sorted, 0.5), p90: percentile(sorted, 0.9), max: sorted.at(-1), sum: sorted.reduce((a, b) => a + b, 0) };
  }
  return stats;
}

/** 이 단계가 평소보다 늦은지: 3건 넘게 모였으면 p90의 두 배와 p90+30초 중 큰 것을 넘을 때, 아니면 10분 */
export function isSlow(elapsed, stat) {
  if (!stat || stat.n < 3) return elapsed > SLOW_FALLBACK_MS;
  return elapsed > Math.max(stat.p90 * 2, stat.p90 + 30_000);
}

/** 47초, 3분 05초, 1시간 02분 */
export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 ${String(s % 60).padStart(2, '0')}초`;
  return `${Math.floor(m / 60)}시간 ${String(m % 60).padStart(2, '0')}분`;
}

const stepName = (phase, step) => `${PHASE_NAMES[phase] ?? phase} ${step}`;

// ---------- 지금 진행 ----------

/**
 * 진행 중인 랜딩을 사람이 읽는 줄로. 늦은 단계(평소보다 김)와 멈춘 단계(적던 프로세스가 없음)에 ⚠를 붙인다.
 * 대기열에 없는데 대기 중이라 적힌 기록은 남은 것이라 뺀다 (stale에 담아 돌려준다).
 * 돌려주는 것: { lines, warnings, stale: [브랜치] }
 */
export function progressReport({ progress, queue = [], lock = null, stats = {}, now = Date.now(), alive = isAlive }) {
  const lines = [];
  const warnings = [];
  const stale = [];
  const queued = queue.map((ticket) => ticket.branch);
  for (const item of progress) {
    // 번호표를 받기 직전에 적으므로 막 적은 것은 남겨 둔다
    if (item.phase === 'queue' && !queued.includes(item.branch) && now - item.since > 10_000) {
      stale.push(item.branch);
      continue;
    }
    const elapsed = now - item.since;
    const stat = stats[`${item.phase}:${item.step}`];
    const flags = [];
    if (item.phase !== 'queue' && !alive(item.pid)) flags.push(`⚠ 멈춤: 적던 프로세스(pid ${item.pid})가 없습니다`);
    else if (isSlow(elapsed, stat)) flags.push(`⚠ 늦음${stat?.n >= 3 ? ` (평소 중앙값 ${duration(stat.median)}, p90 ${duration(stat.p90)})` : ''}`);
    let where = stepName(item.phase, item.step);
    if (item.detail) where += ` (${item.detail})`;
    if (item.phase === 'queue') {
      const ahead = queued.slice(0, queued.indexOf(item.branch));
      where += ahead.length > 0 ? ` · 앞: ${ahead.join(', ')}` : lock ? ` · 에이전트: ${lock.branch}` : ' · 곧 차례';
    }
    const typical = !flags.length && stat?.n >= 3 ? ` (평소 ${duration(stat.median)})` : '';
    lines.push(`  ${item.branch}  ${where}  ${duration(elapsed)}째${typical}  전체 ${duration(now - item.began)}${flags.length ? `  ${flags.join(' ')}` : ''}`);
    if (item.history.length > 0) lines.push(`      지난 단계: ${item.history.map((h) => `${stepName(h.phase, h.step)} ${duration(h.ms)}`).join(' → ')}`);
    for (const flag of flags) warnings.push(`${item.branch}: ${stepName(item.phase, item.step)} ${duration(elapsed)}째 ${flag}`);
  }
  // 줄에 섰는데 진행 기록이 없는 것 (넣기만 한 차례 등)
  for (const branch of queued) {
    if (!progress.some((item) => item.branch === branch && !stale.includes(branch))) lines.push(`  ${branch}  대기열 (진행 기록 없음)`);
  }
  if (lock && !progress.some((item) => item.phase === 'agent')) {
    const idle = now - lock.at;
    lines.push(`  잠금: ${lock.branch} (pid ${lock.pid}, ${duration(idle)} 전 마지막으로 움직임)${alive(lock.pid) ? '' : '  ⚠ 주인 프로세스가 없습니다'}`);
  }
  return { lines, warnings, stale };
}

// ---------- 병목 보고 ----------

const REPORT_ORDER = ['precheck:sync', 'precheck:tests', 'precheck:build', 'queue:wait', 'agent:fetch', 'agent:sync', 'agent:rebase', 'agent:check', 'agent:merge', 'agent:push'];

/** 랜딩 하나가 세션을 붙잡은 전체 시간: 미리 check + 대기 + 처리 */
export const sessionMs = (entry) => (entry.precheck?.ms ?? 0) + (entry.waitMs ?? 0) + (entry.queued ? (entry.totalMs ?? 0) : 0);

/** 랜딩 기록을 모아 단계별 시간·결과·병목·느린 건을 줄로 */
export function bottleneckReport(entries, { slowest = 5 } = {}) {
  if (entries.length === 0) return ['랜딩 기록이 없습니다'];
  const lines = [];
  const counts = {};
  for (const entry of entries) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
  const day = (entry) => entry.started.slice(0, 10);
  lines.push(`랜딩 기록 ${entries.length}건 (${day(entries[0])} ~ ${day(entries.at(-1))}): ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  const retried = entries.filter((entry) => entry.retries > 0).length;
  if (retried > 0) lines.push(`main이 움직여 다시 한 랜딩: ${retried}건`);

  const stats = stepStats(entries);
  const keys = [...REPORT_ORDER.filter((key) => stats[key]), ...Object.keys(stats).filter((key) => !REPORT_ORDER.includes(key))];
  const total = keys.reduce((sum, key) => sum + stats[key].sum, 0) || 1;
  lines.push('', '단계별 걸린 시간 (건수, 중앙값, p90, 최대, 전체에서 차지한 몫):');
  const width = Math.max(...keys.map((key) => stepName(...key.split(':')).length));
  for (const key of keys) {
    const s = stats[key];
    const share = Math.round((s.sum / total) * 100);
    lines.push(`  ${stepName(...key.split(':')).padEnd(width)}  ${String(s.n).padStart(3)}건  ${duration(s.median).padStart(8)}  ${duration(s.p90).padStart(8)}  ${duration(s.max).padStart(8)}  ${String(share).padStart(3)}%  ${'█'.repeat(Math.round(share / 4))}`);
  }

  const lockKeys = keys.filter((key) => key.startsWith('agent:'));
  const lockTotal = lockKeys.reduce((sum, key) => sum + stats[key].sum, 0);
  const top = (list) => [...list].sort((a, b) => stats[b].sum - stats[a].sum)[0];
  lines.push('');
  if (keys.length > 0) lines.push(`세션 시간의 병목: ${stepName(...top(keys).split(':'))} (${Math.round((stats[top(keys)].sum / total) * 100)}%)`);
  if (lockKeys.length > 0 && lockTotal > 0) {
    // 잠금 안 시간이 뒤 차례를 기다리게 한다
    lines.push(`잠금 안 병목 (뒤 차례가 기다리는 시간): ${stepName(...top(lockKeys).split(':'))} (잠금 시간의 ${Math.round((stats[top(lockKeys)].sum / lockTotal) * 100)}%)`);
  }

  const ranked = [...entries].sort((a, b) => sessionMs(b) - sessionMs(a)).slice(0, slowest);
  lines.push('', `오래 걸린 ${ranked.length}건 (미리 check + 대기 + 처리):`);
  for (const entry of ranked) {
    const [key, ms] = entryDurations(entry).sort((a, b) => b[1] - a[1])[0] ?? ['-', 0];
    lines.push(`  ${entry.started.slice(0, 16).replace('T', ' ')}  ${entry.branch}  ${entry.status}  ${duration(sessionMs(entry))}  가장 긴 단계: ${key === '-' ? '-' : stepName(...key.split(':'))} ${duration(ms)}${entry.precheck?.plan ? `  테스트 ${entry.precheck.plan}` : ''}`);
  }
  return lines;
}
