// 작업 브랜치 개발 서버의 브라우저 저장소 이름 공간 (docs/analysis/gitFlow.md M13).
// 개발 서버를 띄울 때 브랜치를 정하고, 페이지에는 `import.meta.env.VITE_GAMEBLOG_NAMESPACE`로 내려 준다
// (`src/lib/storage/namespace.ts`가 읽는다). main 서버·빌드·테스트는 비워 둔다: 열쇠가 그대로다.
import { assetBranch } from '../assets/paths.mjs';
import { branchSlug } from '../git/state.mjs';

export const NAMESPACE_ENV = 'VITE_GAMEBLOG_NAMESPACE';

/** 브랜치 → 이름 공간. main·브랜치 아님이면 빈 문자열 */
export function namespaceOf(branch) {
  return branch ? branchSlug(branch) : '';
}

export function storageNamespace({ env = process.env } = {}) {
  return {
    name: 'gameblog-storage-namespace',
    apply: (_, { command }) => command === 'serve' && !env.VITEST,
    config(config) {
      const namespace = namespaceOf(assetBranch({ env, root: config.root ?? process.cwd() }));
      return { define: { [`import.meta.env.${NAMESPACE_ENV}`]: JSON.stringify(namespace) } };
    },
  };
}
