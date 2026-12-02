// 미리 보기 자리 실행기 (docs/analysis/gitFlow.md "미리 보기 자리").
// .claude/launch.json의 wt-1~wt-6이 원래 폴더에서 `node tools/dev/slot.mjs <n>`으로 부른다.
// 자리 n을 가진 워크트리(`npm run task:preview`로 받는다)에서 그 워크트리의 vite를 포트 5180+n으로 띄운다.
// 브랜치마다 다른 실행 설정은 파일이 아니라 실행할 때 정한다: 오버레이 기록(`npm run task:overlay`)의 인자·환경 변수를 붙이고,
// GAMEBLOG_BRANCH로 브랜치를 넘긴다 (리소스 브랜치 자리 M12, 브라우저 저장소 이름 공간 M13).
// 우선순위: 이 명령의 인자 > 이미 있는 환경 변수 > 오버레이 기록 > 버전 파일(launch.json).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { effectiveRun } from '../git/overlay.mjs';
import { SLOT_COUNT, readSlot, slotPort, stateDir } from '../git/state.mjs';

export class SlotError extends Error {}

/** 자리 n을 띄울 명령. 자리가 비었거나 워크트리가 없으면 SlotError */
export function slotCommand({ dir, n, env = process.env, extra = [], node = process.execPath }) {
  if (!Number.isInteger(n) || n < 1 || n > SLOT_COUNT) throw new SlotError(`자리 번호는 1~${SLOT_COUNT}: ${n}`);
  const owner = readSlot(dir, n);
  if (!owner) throw new SlotError(`wt-${n} 자리가 비었습니다. 작업 워크트리에서 npm run task:preview로 자리를 받은 뒤 preview_start {name: "wt-${n}"}`);
  if (!owner.worktree || !existsSync(owner.worktree)) throw new SlotError(`wt-${n}의 워크트리가 없습니다 (${owner.worktree}). 그 브랜치에서 npm run task:preview --release 하거나 npm run task:status`);
  const vite = join(owner.worktree, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(vite)) throw new SlotError(`${owner.worktree}에 vite가 없습니다. 그 워크트리에서 npm install (또는 npm run task:start가 만드는 node_modules 연결)`);
  const run = effectiveRun(dir, owner.branch, 'launch');
  const port = slotPort(n);
  return {
    command: node,
    // 자리 포트는 마지막에 둔다: 오버레이 기록이 포트를 바꾸지 못한다 (자리끼리 겹치지 않게).
    args: [vite, ...run.args, ...extra, '--port', String(port), '--strictPort'],
    cwd: owner.worktree,
    env: { ...run.env, ...env, GAMEBLOG_BRANCH: owner.branch },
    branch: owner.branch,
    port,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const plan = slotCommand({ dir: stateDir(process.cwd()), n: Number(process.argv[2]), extra: process.argv.slice(3) });
    console.log(`wt-${process.argv[2]}: ${plan.branch} (${plan.cwd}) → http://localhost:${plan.port}/`);
    const child = spawn(plan.command, plan.args, { cwd: plan.cwd, env: plan.env, stdio: 'inherit' });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => child.kill(signal === 'SIGBREAK' ? 'SIGTERM' : signal));
    child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
  } catch (error) {
    console.error(error instanceof SlotError ? error.message : error);
    process.exit(1);
  }
}
