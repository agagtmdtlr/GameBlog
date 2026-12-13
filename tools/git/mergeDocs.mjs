// 문서(.md) 병합 드라이버 (docs/rules.md "병렬 작업", docs/dev/workflow.md M29).
// 문서 색인·기능 문서는 여러 세션이 같은 자리(표 끝, 절 끝)에 줄을 덧붙여 자주 부딪힌다. 충돌 덩이마다 공통 조상 쪽이 비었으면
// (양쪽이 줄을 덧붙이기만 함) 이쪽 다음 저쪽 차례로 둘 다 살린다. 같은 줄을 서로 바꿨으면 보통 충돌로 남긴다.
// git 병합 드라이버라 로컬 task:sync, 랜딩 에이전트의 rebase, CI(pr.yml)의 병합 모두에서 같게 돈다.
// 등록: .gitattributes의 `*.md merge=docs-append`와 tools/git/setup.mjs가 넣는 git 설정.
//   git이 부르는 꼴: node tools/git/mergeDocs.mjs %O %A %B %L %P   (%A에 결과를 쓴다. 충돌이면 1로 끝난다)
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * diff3 꼴 병합 결과에서, 모든 충돌 덩이의 공통 조상(||||||| 아래) 쪽이 비었는지.
 * 비었으면 양쪽이 같은 자리에 줄을 덧붙이기만 한 것이라 둘 다 살리면 된다. 같은 줄을 서로 바꿨으면 false.
 */
export function additionsOnly(diff3) {
  let state = null;
  let hunks = 0;
  for (const line of diff3.split('\n')) {
    if (line.startsWith('<<<<<<<')) {
      state = 'ours';
      hunks++;
    } else if (state === 'ours' && line.startsWith('|||||||')) state = 'base';
    else if (state === 'ours' && line.startsWith('=======')) return false;
    else if (state === 'base' && line.startsWith('=======')) state = 'theirs';
    else if (state === 'theirs' && line.startsWith('>>>>>>>')) state = null;
    else if (state === 'base' && line.trim() !== '') return false;
  }
  return hunks > 0 && state === null;
}

/**
 * 세 파일을 병합한다: { text, conflict }. 덧붙이기끼리의 충돌은 이쪽 다음 저쪽으로 둘 다 살려 conflict: false.
 * 그 밖의 충돌은 diff3 꼴 표시를 담은 글과 conflict: true.
 */
export function mergeDocs(basePath, oursPath, theirsPath, { markerSize = 7, label = 'doc' } = {}) {
  const merge = (mode) =>
    spawnSync('git', ['merge-file', '-p', mode, `--marker-size=${markerSize}`, '-L', `${label} (이쪽)`, '-L', `${label} (공통 조상)`, '-L', `${label} (저쪽)`, oursPath, basePath, theirsPath], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  const diff3 = merge('--diff3');
  if (diff3.status === null || diff3.status < 0) throw new Error(diff3.stderr || 'git merge-file 실패');
  if (diff3.status === 0) return { text: diff3.stdout, conflict: false };
  if (additionsOnly(diff3.stdout)) {
    const union = merge('--union');
    if (union.status === 0) return { text: union.stdout, conflict: false, appended: true };
  }
  return { text: diff3.stdout, conflict: true };
}

function main([basePath, oursPath, theirsPath, markerSize, path]) {
  let result;
  try {
    result = mergeDocs(basePath, oursPath, theirsPath, { markerSize: Number(markerSize) || 7, label: path || 'doc' });
  } catch (error) {
    console.error(`문서 병합 드라이버: ${error.message}`);
    return 1;
  }
  writeFileSync(oursPath, result.text);
  if (result.appended) console.error(`${path}: 양쪽이 같은 자리에 덧붙인 줄을 둘 다 살렸습니다`);
  return result.conflict ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
