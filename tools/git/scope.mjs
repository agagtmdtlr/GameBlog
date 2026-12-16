// 바뀐 파일로 테스트 범위를 정한다 (docs/dev/workflow.md "check").
// 콘텐츠 폴더 하나만 → test:only <이름>, 함께 쓰는 코드·폴더 밖 파일 → test:only shared,
// 여러 곳·테스트 설정 → npm test. 문서만 바꿨으면 폴더 밖 파일이라 shared다.
// 작업 흐름 도구(tools/git/)는 느린 자기 프로젝트(gitflow)가 있어, 바꾸면 gitflow와 shared를 돌린다.
// 리소스 목록(assets/manifest.json)은 범위를 넓히지 않는다 (M26): 목록을 보는 검사는 늘 도는 repo와 build의 tsc다.

/** 테스트 설정으로 보는 파일: 바뀌면 전부 돌린다 */
const TEST_CONFIG = [/^vite\.config\.ts$/, /^tools\/test\//, /^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/];

/** 리소스 목록. 리소스를 확정하면 콘텐츠 코드와 함께 바뀐다 */
const ASSET_MANIFEST = 'assets/manifest.json';

/**
 * 파일 하나의 자리: 'docs' | 'assets' | 'config' | 'gitflow' | 'shared' | 'content:<이름>'.
 * 'assets'는 리소스 목록(M26): 이름을 글로 받는 곳은 저장소 검사 repo(초안·공개 주소)와 홈 미리 보기뿐이고,
 * 코드의 `assetUrl(이름)`은 목록에서 뽑은 타입이라 build의 tsc가 본다. 확정은 이름을 더하거나 파일만 바꾸고 지우지 않는다
 */
export function areaOf(file, { contents }) {
  if (file.startsWith('docs/')) return 'docs';
  if (file === ASSET_MANIFEST) return 'assets';
  if (TEST_CONFIG.some((pattern) => pattern.test(file))) return 'config';
  if (file.startsWith('tools/git/')) return 'gitflow';
  const content = /^src\/content\/([^/]+)\//.exec(file);
  if (content && contents.includes(content[1])) return `content:${content[1]}`;
  return 'shared';
}

const projectName = (area) => (area.includes(':') ? area.slice(area.indexOf(':') + 1) : area);

/** 돌릴 테스트: { kind: 'none' } | { kind: 'only', names: [이름] } | { kind: 'all' } */
export function testPlan(files, folders) {
  const areas = new Set(files.map((file) => areaOf(file, folders)));
  if (areas.size === 0) return { kind: 'none' };
  if (areas.has('config')) return { kind: 'all' };
  // 문서·리소스 목록은 따로 프로젝트를 더하지 않는다. 둘만 바꿨으면 shared(tools/assets·assetUrl 테스트가 든다)
  const code = [...areas].filter((area) => area !== 'docs' && area !== 'assets');
  if (code.length === 0) return { kind: 'only', names: ['shared'] };
  // tools/git는 리소스 도구(tools/assets)와 서로 불러 쓴다
  if (areas.has('gitflow')) return code.every((area) => area === 'gitflow' || area === 'shared') ? { kind: 'only', names: ['gitflow', 'shared'] } : { kind: 'all' };
  if (code.length === 1) return { kind: 'only', names: [projectName(code[0])] };
  return { kind: 'all' };
}

/**
 * 바뀐 게임·콘텐츠 폴더 가운데 `src/content/home/contents.json`의 `updated`를 고치지 않은 것 [{ folder, id }] (check의 알림).
 * `before`·`after`는 main과 HEAD의 contents.json (없으면 null), `idOf(type, folder)`는 그 폴더의 게임·씬 id.
 * 테스트 파일만 바뀐 폴더는 뺀다. contents.json에 없는 콘텐츠(목록에 안 올린 것)도 뺀다.
 */
export function contentsToRefresh(files, folders, { before, after, idOf }) {
  if (!after) return [];
  const areas = new Set(files.filter((file) => !/\.test\.[cm]?[jt]s$/.test(file)).map((file) => areaOf(file, folders)));
  const updatedOf = (list, kind, id) => list?.contents?.find((item) => item.open?.[kind] === id)?.updated;
  return [...areas].flatMap((area) => {
    const [type, folder] = area.split(':');
    if (type !== 'content') return [];
    const id = idOf(type, folder);
    const now = updatedOf(after, 'content', id);
    return now !== undefined && now === updatedOf(before, 'content', id) ? [{ folder, id }] : [];
  });
}
