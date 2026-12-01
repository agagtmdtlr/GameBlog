// assets/manifest.json 병합 드라이버 (docs/plans/assetEditing.md E7).
// 여러 세션이 각자 새 리소스를 더하면 이름 순으로 붙은 줄끼리 git의 줄 병합이 충돌한다.
// 리소스 이름별로 3방향 병합해, 같은 이름을 서로 다르게 바꾼 경우만 충돌로 남긴다.
// 등록: .gitattributes의 `assets/manifest.json merge=asset-manifest`와 tools/git/setup.mjs(npm의 prepare)가 넣는 git 설정.
//   git이 부르는 꼴: node tools/assets/mergeManifest.mjs %O %A %B   (%A에 결과를 쓴다. 충돌이면 1로 끝난다)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatManifest } from './manifest.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 값 하나의 3방향 병합. 충돌이면 conflict: true와 우리 쪽 값 */
function mergeValue(base, ours, theirs) {
  if (same(ours, theirs)) return { value: ours };
  if (same(base, ours)) return { value: theirs };
  if (same(base, theirs)) return { value: ours };
  return { value: ours, conflict: true };
}

/** 목록 셋을 병합한다: { merged, conflicts: ['assets.character', ...] } */
export function mergeManifests(base, ours, theirs) {
  const conflicts = [];
  const merged = { ...ours };
  for (const key of ['version', 'baseUrl']) {
    const result = mergeValue(base?.[key], ours[key], theirs[key]);
    merged[key] = result.value;
    if (result.conflict) conflicts.push(key);
  }
  for (const section of ['assets', 'sources']) {
    const out = {};
    const ids = new Set([...Object.keys(base?.[section] ?? {}), ...Object.keys(ours[section] ?? {}), ...Object.keys(theirs[section] ?? {})]);
    for (const id of ids) {
      const result = mergeValue(base?.[section]?.[id], ours[section]?.[id], theirs[section]?.[id]);
      if (result.conflict) conflicts.push(`${section}.${id}`);
      if (result.value !== undefined) out[id] = result.value;
    }
    merged[section] = out;
  }
  return { merged, conflicts };
}

function main([basePath, oursPath, theirsPath]) {
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  let result;
  try {
    result = mergeManifests(read(basePath), read(oursPath), read(theirsPath));
  } catch (error) {
    console.error(`assets/manifest.json 병합 드라이버: 목록을 읽지 못해 손으로 병합합니다 (${error.message})`);
    return 1;
  }
  writeFileSync(oursPath, formatManifest(result.merged));
  if (result.conflicts.length === 0) return 0;
  console.error(
    `assets/manifest.json: 두 브랜치가 같은 리소스를 다르게 바꿨습니다: ${result.conflicts.join(', ')}. ` +
      '지금 파일에는 이쪽 값이 들어 있습니다. 쓸 쪽을 고르고(필요하면 npm run assets:add·promote로 다시 올려) git add 합니다.',
  );
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
