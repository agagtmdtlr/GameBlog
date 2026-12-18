import { describe, expect, it } from 'vitest';
import { DemoError } from './demo.mjs';
import { busyPort, parseViewArgs, pendingFiles } from './buildView.mjs';

describe('빌드 보기 원클릭 실행기', () => {
  it('인자는 --no-open만 받는다', () => {
    expect(parseViewArgs([])).toEqual({ open: true });
    expect(parseViewArgs(['--no-open'])).toEqual({ open: false });
    expect(() => parseViewArgs(['188'])).toThrow(DemoError);
  });

  it('커밋 안 된 파일 이름을 읽는다', () => {
    expect(pendingFiles(' M src/content/home/handheld/tuning.json\nM  layout.json\n')).toEqual(['src/content/home/handheld/tuning.json', 'layout.json']);
    expect(pendingFiles('')).toEqual([]);
  });

  it('4173이 쓰이면 제 창만 다시 열고, PR 보기나 다른 서버면 멈춘다', () => {
    expect(busyPort({ kind: 'local', url: 'http://localhost:4173/' }, true)).toBe('http://localhost:4173/');
    expect(() => busyPort({ kind: 'pr', number: 12 }, true)).toThrow('#12');
    expect(() => busyPort({}, false)).toThrow('다른 서버');
  });
});
