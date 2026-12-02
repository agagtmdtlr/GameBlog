import { describe, expect, it } from 'vitest';
import { STORAGE_NAMESPACE, databaseName, storageKey } from './namespace';

describe('브라우저 저장소 이름 공간', () => {
  it('이름 공간이 없으면(배포본·main 서버·테스트) 열쇠가 그대로다', () => {
    expect(STORAGE_NAMESPACE).toBe('');
    expect(storageKey('gameblog.handheldIndex')).toBe('gameblog.handheldIndex');
    expect(databaseName('gameblog')).toBe('gameblog');
  });

  it('작업 브랜치 서버는 열쇠 앞에 브랜치를 붙인다', () => {
    expect(storageKey('gameblog.tuning.meadow', 'feature--desk-clock')).toBe('gameblog.@feature--desk-clock.tuning.meadow');
    expect(storageKey('other', 'fix--x')).toBe('@fix--x.other');
    expect(databaseName('gameblog', 'feature--desk-clock')).toBe('gameblog@feature--desk-clock');
  });
});
