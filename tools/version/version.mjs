// 사이트 버전: 빌드한 커밋에서 버전을 정해 페이지와 `version.json`에 넣는다 (docs/lib/profiler.md "버전").
// 번호(`build`)는 main의 첫 부모 커밋 수라 main에 무엇이 들어갈 때마다 하나씩 는다. 얕은 clone이면 셀 수 없어 null이다.
import { execFileSync } from 'node:child_process';

/** 페이지에 내려 주는 열쇠 (`src/lib/profiler/version.ts`가 읽는다) */
export const VERSION_ENV = 'VITE_GAMEBLOG_VERSION';
/** 빌드 결과에 함께 내는 파일. 열린 페이지가 이것을 다시 받아 더 새 배포가 있는지 본다 */
export const VERSION_FILE = 'version.json';
/** "PR #N"을 찾을 때 거슬러 볼 첫 부모 커밋 수 */
const PR_SEARCH_DEPTH = 300;

/** 첫 부모 커밋 메시지들(`%B`를 NUL로 나눈 것)에서 가장 최근의 `PR #N`. pr.yml의 병합 커밋이 본문에 적는다. 없으면 null */
export function findPrNumber(log) {
  for (const body of log.split('\0')) {
    const match = /^PR #(\d+)\s*$/m.exec(body);
    if (match) return Number(match[1]);
  }
  return null;
}

/** git에서 읽은 값으로 버전을 만든다. `dev`는 개발 서버 */
export function makeVersion({ commit, time, shallow, count, log, dev }) {
  const build = !shallow && Number.isInteger(count) && count > 0 ? count : null;
  return { build, pr: log ? findPrNumber(log) : null, commit: commit || 'unknown', time: time || null, dev: Boolean(dev) };
}

/** 지금 폴더의 git HEAD로 버전을 읽는다. git이 없으면 커밋을 `unknown`으로 둔다 */
export function readVersion({ root = process.cwd(), dev = false } = {}) {
  const git = (...args) => {
    try {
      return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  return makeVersion({
    commit: git('rev-parse', '--short=7', 'HEAD'),
    time: git('log', '-1', '--format=%cI', 'HEAD'),
    shallow: git('rev-parse', '--is-shallow-repository') === 'true',
    count: Number(git('rev-list', '--first-parent', '--count', 'HEAD')),
    log: git('log', '--first-parent', `-n${PR_SEARCH_DEPTH}`, '--format=%B%x00', 'HEAD'),
    dev,
  });
}

/** 빌드와 개발 서버에 버전을 넣는 vite 플러그인. 빌드는 `version.json`도 낸다. 테스트(vitest)에서는 넣지 않는다 */
export function buildVersion({ env = process.env } = {}) {
  let version = null;
  return {
    name: 'gameblog-build-version',
    apply: () => !env.VITEST,
    config(config, { command }) {
      version = readVersion({ root: config.root ?? process.cwd(), dev: command === 'serve' });
      return { define: { [`import.meta.env.${VERSION_ENV}`]: JSON.stringify(JSON.stringify(version)) } };
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: VERSION_FILE, source: `${JSON.stringify(version)}\n` });
    },
  };
}
