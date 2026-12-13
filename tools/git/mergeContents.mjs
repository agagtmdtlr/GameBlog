// 메인 페이지 콘텐츠 목록(src/content/home/contents.json) 병합 드라이버 (docs/rules.md "병렬 작업", docs/dev/workflow.md M29).
// 콘텐츠를 고친 세션은 모두 자기 항목의 `updated`를 고치고(CLAUDE.md "콘텐츠·리소스") 새 콘텐츠는 배열 끝에 붙어, 줄 병합이 잦게 부딪힌다.
// 항목을 콘텐츠 id(`open.content`, 없으면 `title`)별로, 칸별로 3방향 병합한다. 양쪽이 같은 항목의 `updated`를 고쳤으면 늦은 시각을 쓴다.
// 같은 항목의 다른 칸을 서로 다르게 바꿨을 때만 충돌로 남긴다 (이쪽 값을 둔다).
// 등록: .gitattributes의 `src/content/home/contents.json merge=home-contents`와 tools/git/setup.mjs가 넣는 git 설정.
//   git이 부르는 꼴: node tools/git/mergeContents.mjs %O %A %B   (%A에 결과를 쓴다. 충돌이면 1로 끝난다)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeValue(base, ours, theirs) {
  if (same(ours, theirs)) return { value: ours };
  if (same(base, ours)) return { value: theirs };
  if (same(base, theirs)) return { value: ours };
  return { value: ours, conflict: true };
}

const keyOf = (entry) => entry?.open?.content ?? entry?.title;
const byKey = (list) => new Map((list ?? []).map((entry) => [keyOf(entry), entry]));

/** 항목 하나를 칸별로 병합. 한쪽이 지웠고 다른 쪽이 안 고쳤으면 지운다 */
function mergeEntry(key, base, ours, theirs, conflicts) {
  if (!ours || !theirs) {
    const result = mergeValue(base, ours, theirs);
    if (result.conflict) conflicts.push(`contents.${key}`);
    return result.value;
  }
  const merged = {};
  for (const field of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    let result = mergeValue(base?.[field], ours[field], theirs[field]);
    if (result.conflict && field === 'updated') result = { value: [ours[field], theirs[field]].sort().at(-1) };
    if (result.conflict) conflicts.push(`contents.${key}.${field}`);
    if (result.value !== undefined) merged[field] = result.value;
  }
  return merged;
}

/** { merged, conflicts }. 항목 순서는 이쪽 순서, 저쪽에만 있는 새 항목은 뒤에 */
export function mergeContents(base, ours, theirs) {
  const conflicts = [];
  const merged = {};
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    if (key === 'contents') {
      const [b, o, t] = [byKey(base?.contents), byKey(ours.contents), byKey(theirs.contents)];
      merged.contents = [];
      for (const id of new Set([...o.keys(), ...t.keys()])) {
        const value = mergeEntry(id, b.get(id), o.get(id), t.get(id), conflicts);
        if (value !== undefined) merged.contents.push(value);
      }
      continue;
    }
    const result = mergeValue(base?.[key], ours[key], theirs[key]);
    if (result.conflict) conflicts.push(key);
    if (result.value !== undefined) merged[key] = result.value;
  }
  return { merged, conflicts };
}

/** 한 줄 꼴: { "a": 1, "b": { "c": "d" } } */
function inline(value) {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (value && typeof value === 'object') {
    const fields = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`);
    return fields.length > 0 ? `{ ${fields.join(', ')} }` : '{}';
  }
  return JSON.stringify(value);
}

/** 저장소의 contents.json 꼴로 쓴다: 항목마다 칸 한 줄씩, 칸 안의 객체는 한 줄 */
export function formatContents(doc) {
  const top = Object.entries(doc).map(([key, value]) => {
    if (key !== 'contents' || !Array.isArray(value)) return `  ${JSON.stringify(key)}: ${inline(value)}`;
    const entries = value.map((entry) => `    {\n${Object.entries(entry).map(([field, item]) => `      ${JSON.stringify(field)}: ${inline(item)}`).join(',\n')}\n    }`);
    return `  "contents": [\n${entries.join(',\n')}\n  ]`;
  });
  return `{\n${top.join(',\n')}\n}\n`;
}

function main([basePath, oursPath, theirsPath]) {
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  let result;
  try {
    result = mergeContents(read(basePath), read(oursPath), read(theirsPath));
  } catch (error) {
    console.error(`contents.json 병합 드라이버: 파일을 읽지 못해 손으로 병합합니다 (${error.message})`);
    return 1;
  }
  writeFileSync(oursPath, formatContents(result.merged));
  if (result.conflicts.length === 0) return 0;
  console.error(`contents.json: 두 브랜치가 같은 항목을 다르게 바꿨습니다: ${result.conflicts.join(', ')}. 지금 파일에는 이쪽 값이 들어 있습니다. 쓸 쪽을 고르고 git add 합니다.`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
