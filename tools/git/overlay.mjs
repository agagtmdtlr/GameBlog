// 세션별 로컬 기록 (docs/analysis/gitFlow.md "세션별 로컬 기록", M7·M11).
// 원래 폴더에서 읽히는 버전 파일(지금은 .claude/launch.json)을 세션이 직접 고치지 않고,
// <git 공용 폴더>/gameblog/overlay/<브랜치>/<대상>.json에 적는다. 쓰는 쪽은 그 브랜치 세션 하나다.
//   run      이 세션 실행에만 쓰는 값. 실행기가 인자로 기록을 찾아 겹쳐 쓴다. 병합 때 버린다
//   promote  버전에 남길 변경. 병합 전에 워크트리의 버전 파일에 반영(promoteOverlay)하고 커밋한다
// 실행할 때 값의 차례: 명령 인자 > 환경 변수 > 브랜치 기록 > 버전 파일
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { branchSlug, readJson, writeJson } from './state.mjs';

/** launch.json은 앱과 같은 꼴(들여쓰기 2칸, 끝 줄바꿈)로 쓴다. 앱이 다시 써도 차이가 생기지 않는다 */
export const formatLaunch = (json) => `${JSON.stringify(json, null, 2)}\n`;

/**
 * 기록할 수 있는 대상. promote 항목을 버전 파일 내용에 반영하는 법을 함께 둔다.
 * launch: promote 항목은 { name, ...항목 } (더하거나 바꾸기) 또는 { name, remove: true } (빼기)
 */
export const TARGETS = {
  launch: {
    file: '.claude/launch.json',
    apply(text, items) {
      const json = JSON.parse(text);
      const configurations = [...(json.configurations ?? [])];
      for (const item of items) {
        if (typeof item?.name !== 'string' || item.name === '') throw new Error(`launch 항목에 name이 없습니다: ${JSON.stringify(item)}`);
        const index = configurations.findIndex((entry) => entry.name === item.name);
        if (item.remove) {
          if (index >= 0) configurations.splice(index, 1);
          continue;
        }
        if (index >= 0) configurations[index] = item;
        else configurations.push(item);
      }
      return formatLaunch({ ...json, configurations });
    },
  },
};

function targetOf(name) {
  const target = TARGETS[name];
  if (!target) throw new Error(`기록할 수 없는 대상: ${name} (${Object.keys(TARGETS).join(', ')})`);
  return target;
}

const branchDir = (dir, branch) => join(dir, 'overlay', branchSlug(branch));
const overlayPath = (dir, branch, name) => join(branchDir(dir, branch), `${name}.json`);

/** 브랜치 기록 하나: { run: { args, env }, promote: [] } */
export function readOverlay(dir, branch, name) {
  targetOf(name);
  const raw = readJson(overlayPath(dir, branch, name), {});
  return {
    run: { args: Array.isArray(raw.run?.args) ? raw.run.args : [], env: raw.run?.env && typeof raw.run.env === 'object' ? raw.run.env : {} },
    promote: Array.isArray(raw.promote) ? raw.promote : [],
  };
}

function writeOverlay(dir, branch, name, overlay) {
  const empty = overlay.run.args.length === 0 && Object.keys(overlay.run.env).length === 0 && overlay.promote.length === 0;
  const path = overlayPath(dir, branch, name);
  if (empty) rmSync(path, { force: true });
  else writeJson(path, overlay);
}

/** run 값을 고친다. clear면 비우고 시작한다. env 값이 빈 문자열이면 그 이름을 뺀다 */
export function setRun(dir, branch, name, { args = [], env = {}, clear = false } = {}) {
  const overlay = readOverlay(dir, branch, name);
  if (clear) overlay.run = { args: [], env: {} };
  overlay.run.args.push(...args);
  for (const [key, value] of Object.entries(env)) {
    if (value === '') delete overlay.run.env[key];
    else overlay.run.env[key] = String(value);
  }
  writeOverlay(dir, branch, name, overlay);
  return overlay;
}

/** 버전에 남길 변경을 적는다 */
export function addPromote(dir, branch, name, item) {
  const overlay = readOverlay(dir, branch, name);
  overlay.promote.push(item);
  writeOverlay(dir, branch, name, overlay);
  return overlay;
}

/** 아직 반영 안 한 promote: [{ target, file, count }] */
export function pendingPromotes(dir, branch) {
  return Object.keys(TARGETS)
    .map((name) => ({ target: name, file: TARGETS[name].file, count: readOverlay(dir, branch, name).promote.length }))
    .filter((item) => item.count > 0);
}

/** promote 항목을 워크트리의 버전 파일에 반영하고 기록에서 뺀다. 바꾼 파일(저장소 기준 경로) 목록 */
export function promoteOverlay(dir, branch, worktree) {
  const changed = [];
  for (const [name, target] of Object.entries(TARGETS)) {
    const overlay = readOverlay(dir, branch, name);
    if (overlay.promote.length === 0) continue;
    const path = join(worktree, target.file);
    const before = existsSync(path) ? readFileSync(path, 'utf8') : '{}';
    const after = target.apply(before, overlay.promote);
    if (after !== before) {
      writeFileSync(path, after);
      changed.push(target.file);
    }
    overlay.promote = [];
    writeOverlay(dir, branch, name, overlay);
  }
  return changed;
}

/** run 값을 겹쳐 쓴다: 명령 인자 > 환경 변수 > 브랜치 기록 */
export function effectiveRun(dir, branch, name, { args = [], env = {} } = {}) {
  const run = branch ? readOverlay(dir, branch, name).run : { args: [], env: {} };
  return { args: [...run.args, ...args], env: { ...run.env, ...env } };
}

export function removeOverlay(dir, branch) {
  rmSync(branchDir(dir, branch), { recursive: true, force: true });
}

/** 기록이 있는 브랜치 이름(폴더 이름 꼴) 목록 */
export function overlaySlugs(dir) {
  const root = join(dir, 'overlay');
  return existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name) : [];
}
