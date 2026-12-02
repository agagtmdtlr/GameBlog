/**
 * 브라우저 저장소 열쇠의 이름 공간 (docs/analysis/gitFlow.md M13).
 * 브라우저 저장소(localStorage, sessionStorage, IndexedDB)는 출처(`localhost:<포트>`)마다 따로라,
 * 여러 세션이 같은 포트를 차례로 쓰면 앞 세션의 기록·위치·프리셋을 물려받는다.
 * 그래서 작업 브랜치의 개발 서버에서만 열쇠 앞에 브랜치 이름을 붙인다: `gameblog.@<브랜치>.<열쇠>`.
 * 이름은 개발 서버가 실행할 때 정한다 (`tools/dev/namespace.mjs`가 `VITE_GAMEBLOG_NAMESPACE`로 내려 준다).
 * 배포본과 원래 폴더(main) 개발 서버는 이름 공간이 비어 열쇠가 그대로다. 보는 사람의 기록 형식은 바뀌지 않는다.
 */

const fromServer: unknown = import.meta.env.VITE_GAMEBLOG_NAMESPACE;

/** 이 페이지의 이름 공간. 배포본·main 서버·테스트는 빈 문자열 */
export const STORAGE_NAMESPACE: string = import.meta.env.DEV && typeof fromServer === 'string' ? fromServer : '';

/** `gameblog.<열쇠>` → 이름 공간이 있으면 `gameblog.@<이름 공간>.<열쇠>` */
export function storageKey(key: string, namespace: string = STORAGE_NAMESPACE): string {
  if (!namespace) return key;
  const prefix = 'gameblog.';
  return key.startsWith(prefix) ? `${prefix}@${namespace}.${key.slice(prefix.length)}` : `@${namespace}.${key}`;
}

/** IndexedDB 이름 → 이름 공간이 있으면 `<이름>@<이름 공간>` */
export function databaseName(name: string, namespace: string = STORAGE_NAMESPACE): string {
  return namespace ? `${name}@${namespace}` : name;
}
