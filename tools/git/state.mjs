// 병합 대기열이 모든 워크트리와 함께 보는 상태 (docs/analysis/gitFlow.md).
// 상태는 <git 공용 폴더>/gameblog/에 있다. git이 보지 않고, 어느 워크트리에서 열어도 같은 곳이다.
//   lock                 land 잠금            queue.json   대기 번호표
//   tasks.json           진행 중인 작업        checks/      check 통과 기록
//   preview/<n>.lock     미리 보기 자리 주인    overlay/     세션별 로컬 기록
//   conflicts.log        부딪힌 파일 기록       cleanup.log  뒷정리 기록
import { execFileSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** 작업 브랜치 이름 꼴 (CLAUDE.md "브랜치와 커밋") */
export const BRANCH_PATTERN = /^(feature|fix|docs)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** 미리 보기 자리 수와 첫 포트 (M8): wt-1 = 5181 … wt-6 = 5186 */
export const SLOT_COUNT = 6;
export const slotPort = (n) => 5180 + n;
/** land 잠금이 이보다 오래되면 주인이 죽은 것으로 본다 */
export const LOCK_STALE_MS = 10 * 60 * 1000;
/** 다시 오지 않은 번호표를 지우는 시간 */
export const TICKET_EXPIRE_MS = 15 * 60 * 1000;

/** 명령을 돌려 표준 출력(끝 공백 제외)을 돌려준다. 실패하면 stderr를 담은 예외 */
export function run(command, args, cwd, { env, input } = {}) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      input,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    }).trimEnd();
  } catch (error) {
    const detail = [error.stderr, error.stdout].map((text) => String(text ?? '').trim()).filter(Boolean).join('\n');
    const wrapped = new Error(`${command} ${args.join(' ')}: ${detail || error.message}`);
    wrapped.status = error.status;
    wrapped.stdout = String(error.stdout ?? '');
    throw wrapped;
  }
}

export const git = (args, cwd, options) => run('git', args, cwd, options);

/** 실패하면 null */
export function tryGit(args, cwd, options) {
  try {
    return git(args, cwd, options);
  } catch {
    return null;
  }
}

/** git 공용 폴더(원래 폴더의 .git) */
export const commonDir = (cwd) => git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
/** 원래 폴더 (main 체크아웃) */
export const mainRootOf = (cwd) => dirname(commonDir(cwd));
/** 이 작업 폴더의 맨 위 */
export const topLevel = (cwd) => resolve(git(['rev-parse', '--show-toplevel'], cwd));
/** 지금 브랜치. 브랜치가 아니면 null */
export const branchOf = (cwd) => tryGit(['symbolic-ref', '--short', '-q', 'HEAD'], cwd);
/** 워크트리를 두는 폴더: <원래 폴더>-wt (D:\AgentD\GameBlog → D:\AgentD\GameBlog-wt) */
export const worktreesHome = (mainRoot) => join(dirname(mainRoot), `${basename(mainRoot)}-wt`);
/** 브랜치 이름을 폴더·열쇠 이름으로: feature/desk-clock → feature--desk-clock */
export const branchSlug = (branch) => branch.replace(/\//g, '--');
/** 브랜치의 주제: feature/desk-clock → desk-clock */
export const topicOf = (branch) => branch.slice(branch.indexOf('/') + 1);

/** 상태 폴더 (<git 공용 폴더>/gameblog). 없으면 만든다 */
export function stateDir(cwd) {
  const dir = join(commonDir(cwd), 'gameblog');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/** 다 쓴 뒤 이름을 바꿔, 읽는 쪽이 반쯤 쓴 파일을 보지 않게 한다 */
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temp, path);
}

export function appendLog(path, line) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${new Date().toISOString()} ${line}\n`);
}

/** 프로세스가 살아 있는지 */
export function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/**
 * 있으면 실패하는 파일 만들기(`wx`)로 잠근다. 운영체제가 둘 중 하나만 성공하게 한다.
 * 잡으면 { release }, 남이 쥐고 있으면 { holder }. 주인이 죽었거나 staleMs를 넘긴 잠금은 치우고 다시 잡는다.
 */
export function tryLock(path, info = {}, { staleMs = LOCK_STALE_MS, now = Date.now() } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(path, 'wx');
      writeSync(fd, JSON.stringify({ ...info, pid: process.pid, at: now }));
      closeSync(fd);
      return { release: () => rmSync(path, { force: true }) };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = readJson(path, null);
    if (holder === null) {
      // 막 만들어 아직 쓰는 중일 수 있다. 잠깐 지나도 비어 있으면 버려진 것이다.
      let age = 0;
      try {
        age = now - statSync(path).mtimeMs;
      } catch {
        continue; // 그 사이 풀렸다
      }
      if (age < 5000) return { holder: { busy: true } };
    } else if (isAlive(holder.pid) && now - holder.at <= staleMs) {
      return { holder };
    }
    // 오래된 잠금: 이름을 바꿔 치운다. 이름 바꾸기는 하나만 성공한다.
    try {
      renameSync(path, `${path}.stale.${process.pid}`);
      rmSync(`${path}.stale.${process.pid}`, { force: true });
    } catch {
      // 다른 쪽이 먼저 치웠다
    }
  }
  return { holder: readJson(path, { busy: true }) };
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** 짧은 잠금을 잡고 fn을 돌린다 (번호표·작업 목록 고치기). timeoutMs 안에 못 잡으면 예외 */
export function withLock(path, fn, { timeoutMs = 10_000 } = {}) {
  const started = Date.now();
  for (;;) {
    const lock = tryLock(path, { short: true }, { staleMs: 30_000 });
    if (lock.release) {
      try {
        return fn();
      } finally {
        lock.release();
      }
    }
    if (Date.now() - started > timeoutMs) throw new Error(`${path} 잠금을 잡지 못했습니다`);
    pause(50);
  }
}

// ---------- 번호표 (M5) ----------

/** 번호표를 받거나(이미 있으면 갱신) 내 차례를 본다: { position, ahead } (position 0이 내 차례) */
export function takeTicket(dir, branch, { now = Date.now(), expireMs = TICKET_EXPIRE_MS } = {}) {
  return withLock(join(dir, 'queue.lock'), () => {
    const path = join(dir, 'queue.json');
    const queue = readJson(path, []).filter((ticket) => ticket.branch === branch || now - ticket.seen <= expireMs);
    let mine = queue.find((ticket) => ticket.branch === branch);
    if (mine) mine.seen = now;
    else queue.push((mine = { branch, since: now, seen: now }));
    writeJson(path, queue);
    const position = queue.indexOf(mine);
    return { position, ahead: queue.slice(0, position).map((ticket) => ticket.branch) };
  });
}

export function leaveQueue(dir, branch) {
  withLock(join(dir, 'queue.lock'), () => {
    const path = join(dir, 'queue.json');
    writeJson(path, readJson(path, []).filter((ticket) => ticket.branch !== branch));
  });
}

export const readQueue = (dir) => readJson(join(dir, 'queue.json'), []);

// ---------- 작업 목록 ----------

export const readTasks = (dir) => readJson(join(dir, 'tasks.json'), {});

export function updateTasks(dir, change) {
  return withLock(join(dir, 'tasks.lock'), () => {
    const path = join(dir, 'tasks.json');
    const tasks = readJson(path, {});
    change(tasks);
    writeJson(path, tasks);
    return tasks;
  });
}

// ---------- check 통과 기록 ----------

const checkPath = (dir, branch) => join(dir, 'checks', `${branchSlug(branch)}.json`);
export const readCheck = (dir, branch) => readJson(checkPath(dir, branch), null);
export const writeCheck = (dir, branch, record) => writeJson(checkPath(dir, branch), record);
export const removeCheck = (dir, branch) => rmSync(checkPath(dir, branch), { force: true });

// ---------- 미리 보기 자리 (M7, M8) ----------

const slotPath = (dir, n) => join(dir, 'preview', `${n}.lock`);
export const readSlot = (dir, n) => readJson(slotPath(dir, n), null);

/** 자리 주인 목록: [{ n, port, branch, worktree, at } | { n, port, free: true }] */
export function listSlots(dir) {
  return Array.from({ length: SLOT_COUNT }, (_, index) => {
    const n = index + 1;
    const owner = readSlot(dir, n);
    return owner ? { n, port: slotPort(n), ...owner } : { n, port: slotPort(n), free: true };
  });
}

/** 이 브랜치의 자리. 없으면 null */
export const slotOf = (dir, branch) => listSlots(dir).find((slot) => slot.branch === branch) ?? null;

/**
 * 자리를 받는다. 이미 가졌으면 그 자리, 아니면 비어 있는 첫 자리를 `wx`로 만든다.
 * 주인 워크트리가 디스크에 없는 자리는 버려진 것으로 보고 다시 준다. 빈 자리가 없으면 null.
 */
export function claimSlot(dir, branch, worktree, { now = Date.now() } = {}) {
  const mine = slotOf(dir, branch);
  if (mine) return mine;
  for (let n = 1; n <= SLOT_COUNT; n++) {
    const path = slotPath(dir, n);
    const owner = readSlot(dir, n);
    if (owner && owner.worktree && !existsSync(owner.worktree)) rmSync(path, { force: true });
    mkdirSync(dirname(path), { recursive: true });
    try {
      const fd = openSync(path, 'wx');
      writeSync(fd, JSON.stringify({ branch, worktree, at: now }));
      closeSync(fd);
      return { n, port: slotPort(n), branch, worktree, at: now };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  return null;
}

export function releaseSlot(dir, branch) {
  const slot = slotOf(dir, branch);
  if (slot) rmSync(slotPath(dir, slot.n), { force: true });
  return slot;
}
