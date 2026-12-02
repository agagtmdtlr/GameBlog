// .claude/launch.json 병합 드라이버 (docs/analysis/gitFlow.md, M10).
// 여러 브랜치가 미리 보기 항목을 반영(promote)하면 configurations 배열 한 곳에 붙어 줄 병합이 충돌한다.
// 항목 이름(name)별로 3방향 병합해, 같은 이름을 서로 다르게 바꾼 경우만 충돌로 남긴다.
// 등록: .gitattributes의 `.claude/launch.json merge=launch-config`와 tools/git/setup.mjs가 넣는 git 설정.
//   git이 부르는 꼴: node tools/git/mergeLaunch.mjs %O %A %B   (%A에 결과를 쓴다. 충돌이면 1로 끝난다)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatLaunch } from './overlay.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeValue(base, ours, theirs) {
  if (same(ours, theirs)) return { value: ours };
  if (same(base, ours)) return { value: theirs };
  if (same(base, theirs)) return { value: ours };
  return { value: ours, conflict: true };
}

const byName = (json) => new Map((json?.configurations ?? []).map((entry) => [entry.name, entry]));

/** { merged, conflicts: ['version', 'configurations.gameblog', ...] }. 순서는 우리 쪽 순서, 새 이름은 뒤에 */
export function mergeLaunches(base, ours, theirs) {
  const conflicts = [];
  const merged = {};
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    if (key === 'configurations') continue;
    const result = mergeValue(base?.[key], ours[key], theirs[key]);
    if (result.conflict) conflicts.push(key);
    if (result.value !== undefined) merged[key] = result.value;
  }
  const [b, o, t] = [byName(base), byName(ours), byName(theirs)];
  const names = [...new Set([...o.keys(), ...t.keys(), ...b.keys()])];
  merged.configurations = [];
  for (const name of names) {
    const result = mergeValue(b.get(name), o.get(name), t.get(name));
    if (result.conflict) conflicts.push(`configurations.${name}`);
    if (result.value !== undefined) merged.configurations.push(result.value);
  }
  return { merged, conflicts };
}

function main([basePath, oursPath, theirsPath]) {
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  let result;
  try {
    result = mergeLaunches(read(basePath), read(oursPath), read(theirsPath));
  } catch (error) {
    console.error(`.claude/launch.json 병합 드라이버: 파일을 읽지 못해 손으로 병합합니다 (${error.message})`);
    return 1;
  }
  writeFileSync(oursPath, formatLaunch(result.merged));
  if (result.conflicts.length === 0) return 0;
  console.error(`.claude/launch.json: 두 브랜치가 같은 항목을 다르게 바꿨습니다: ${result.conflicts.join(', ')}. 지금 파일에는 이쪽 값이 들어 있습니다. 쓸 쪽을 고르고 git add 합니다.`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
