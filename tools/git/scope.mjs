// 바뀐 파일로 테스트 범위와 다시 테스트 생략 여부를 정한다 (docs/analysis/gitFlow.md "check", M4).
// 게임·콘텐츠 폴더 하나만 → test:only <이름>, 함께 쓰는 코드·폴더 밖 파일 → test:only shared,
// 여러 곳·테스트 설정 → npm test. 문서만 바꿨으면 폴더 밖 파일이라 shared다.
// 병합 대기열 도구(tools/git/)는 느린 자기 프로젝트(gitflow)가 있어, 바꾸면 gitflow와 shared를 돌린다.

/** 테스트 설정으로 보는 파일: 바뀌면 전부 돌린다 */
const TEST_CONFIG = [/^vite\.config\.ts$/, /^tools\/test\//, /^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/];

/** 파일 하나의 자리: 'docs' | 'config' | 'gitflow' | 'shared' | 'game:<이름>' | 'content:<이름>' */
export function areaOf(file, { games, contents }) {
  if (file.startsWith('docs/')) return 'docs';
  if (TEST_CONFIG.some((pattern) => pattern.test(file))) return 'config';
  if (file.startsWith('tools/git/')) return 'gitflow';
  const game = /^src\/games\/([^/]+)\//.exec(file);
  if (game && games.includes(game[1])) return `game:${game[1]}`;
  const content = /^src\/content\/([^/]+)\//.exec(file);
  if (content && content[1] !== 'common' && contents.includes(content[1])) return `content:${content[1]}`;
  return 'shared';
}

const projectName = (area) => (area.includes(':') ? area.slice(area.indexOf(':') + 1) : area);

/** 돌릴 테스트: { kind: 'none' } | { kind: 'only', names: [이름] } | { kind: 'all' } */
export function testPlan(files, folders) {
  if (files.length === 0) return { kind: 'none' };
  const areas = new Set(files.map((file) => areaOf(file, folders)));
  if (areas.has('config')) return { kind: 'all' };
  const code = [...areas].filter((area) => area !== 'docs');
  if (code.length === 0) return { kind: 'only', names: ['shared'] };
  // tools/git는 리소스 도구(tools/assets)와 서로 불러 쓴다
  if (areas.has('gitflow')) return code.every((area) => area === 'gitflow' || area === 'shared') ? { kind: 'only', names: ['gitflow', 'shared'] } : { kind: 'all' };
  if (code.length === 1) return { kind: 'only', names: [projectName(code[0])] };
  return { kind: 'all' };
}

/**
 * check 뒤 main이 움직였을 때 다시 테스트하지 않아도 되는지 (M4).
 * 어느 쪽도 함께 쓰는 코드·테스트 설정을 바꾸지 않았고, 서로 다른 게임·콘텐츠 폴더이거나 한쪽이 문서만 바꿨으면 된다.
 */
export function canSkipRetest(ours, theirs, folders) {
  const areasOf = (files) => new Set(files.map((file) => areaOf(file, folders)));
  const [o, t] = [areasOf(ours), areasOf(theirs)];
  for (const areas of [o, t]) if (areas.has('shared') || areas.has('config') || areas.has('gitflow')) return false;
  const code = (areas) => [...areas].filter((area) => area !== 'docs');
  const [oc, tc] = [code(o), code(t)];
  if (oc.length === 0 || tc.length === 0) return true;
  return !oc.some((area) => tc.includes(area));
}

/**
 * 바뀐 게임·콘텐츠 폴더 가운데 `src/home/contents.json`의 `updated`를 고치지 않은 것 [{ folder, id }] (check의 알림).
 * `before`·`after`는 main과 HEAD의 contents.json (없으면 null), `idOf(type, folder)`는 그 폴더의 게임·씬 id.
 * 테스트 파일만 바뀐 폴더는 뺀다. contents.json에 없는 콘텐츠(목록에 안 올린 것)도 뺀다.
 */
export function contentsToRefresh(files, folders, { before, after, idOf }) {
  if (!after) return [];
  const areas = new Set(files.filter((file) => !/\.test\.[cm]?[jt]s$/.test(file)).map((file) => areaOf(file, folders)));
  const updatedOf = (list, kind, id) => list?.contents?.find((item) => item.open?.[kind] === id)?.updated;
  return [...areas].flatMap((area) => {
    const [type, folder] = area.split(':');
    if (type !== 'game' && type !== 'content') return [];
    const kind = type === 'game' ? 'game' : 'scene';
    const id = idOf(type, folder);
    const now = updatedOf(after, kind, id);
    return now !== undefined && now === updatedOf(before, kind, id) ? [{ folder, id }] : [];
  });
}
