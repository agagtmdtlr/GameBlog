/** 빌드가 넣어 주는 그림 코드 파일 해시 (`vite.config.ts`의 `define`, `tools/dev/resourceHash.mjs`) */
declare const __RESOURCE_SOURCE_HASH__: string;

/** 캐시 형식이 바뀌면 올린다 (저장 방식·부호기를 고칠 때) */
const FORMAT = 1;

/** 그림 코드 해시(빌드)와 인자로 키를 만든다. 코드나 인자가 하나라도 바뀌면 키가 달라진다 */
export function resourceKey(...params: readonly unknown[]): string {
  const code = typeof __RESOURCE_SOURCE_HASH__ === 'string' ? __RESOURCE_SOURCE_HASH__ : 'nohash';
  return `${FORMAT}.${code}.${JSON.stringify(params)}`;
}
