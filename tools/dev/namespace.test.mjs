import { describe, expect, it } from 'vitest';
import { namespaceOf, storageNamespace } from './namespace.mjs';

describe('브라우저 저장소 이름 공간 플러그인', () => {
  it('작업 브랜치만 이름 공간을 받는다', () => {
    expect(namespaceOf('feature/desk-clock')).toBe('feature--desk-clock');
    expect(namespaceOf(null)).toBe('');
  });

  it('개발 서버에서만, 테스트가 아닐 때만 붙는다', () => {
    const plugin = storageNamespace({ env: {} });
    expect(plugin.apply({}, { command: 'serve' })).toBe(true);
    expect(plugin.apply({}, { command: 'build' })).toBe(false);
    expect(storageNamespace({ env: { VITEST: 'true' } }).apply({}, { command: 'serve' })).toBe(false);
  });

  it('미리 보기 자리가 넘긴 브랜치를 내려 준다', () => {
    const plugin = storageNamespace({ env: { GAMEBLOG_BRANCH: 'fix/snake-speed' } });
    expect(plugin.config({})).toEqual({ define: { 'import.meta.env.VITE_GAMEBLOG_NAMESPACE': '"fix--snake-speed"' } });
    expect(storageNamespace({ env: { GAMEBLOG_BRANCH: 'main' } }).config({ root: '/nowhere' }).define['import.meta.env.VITE_GAMEBLOG_NAMESPACE']).toBe('""');
  });
});
