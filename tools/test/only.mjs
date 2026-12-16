// 고른 테스트 프로젝트만 돌린다: npm run test:only <이름> [이름...] [--vitest 옵션...]
// 고른 프로젝트와 늘 도는 검사(계층 규칙 layers, 저장소 전체 검사 repo)를 돌린다. 모르는 이름이면 목록을 보여 주고 실패한다.
// `--`로 시작하는 인자는 vitest에 그대로 넘긴다 (task:pr --test는 gitflow를 --no-file-parallelism으로 직렬로 돌린다).
import { spawnSync } from 'node:child_process';
import { projectNames } from './projects.mjs';

const known = projectNames();
const argv = process.argv.slice(2);
const names = argv.filter((arg) => !arg.startsWith('--'));
const options = argv.filter((arg) => arg.startsWith('--'));
const unknown = names.filter((name) => !known.includes(name));
if (names.length === 0 || unknown.length > 0) {
  if (unknown.length > 0) console.error(`모르는 테스트 프로젝트: ${unknown.join(', ')}`);
  console.error(`사용법: npm run test:only <이름> [이름...] [--vitest 옵션...]\n이름: ${known.join(', ')}`);
  process.exit(1);
}
const args = ['run', ...[...names, 'layers', 'repo'].flatMap((name) => ['--project', name]), ...options];
const result = spawnSync('vitest', args, { stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
