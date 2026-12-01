// 업로드 키가 git과 배포 번들에 들어가지 않는지 검사한다 (docs/plans/assetStore.md "8").
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url);

/** git이 이 경로를 무시하면 true */
function ignored(path) {
  try {
    execFileSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: ROOT });
    return true;
  } catch {
    return false;
  }
}

describe('비밀값', () => {
  it('키 파일은 git이 무시한다', () => {
    for (const path of ['.env', '.env.local', '.env.production', '.env.production.local', '.assets/x.png']) {
      expect(ignored(path), path).toBe(true);
    }
    expect(ignored('.env.example')).toBe(false);
  });

  it('키 파일이 git에 올라가 있지 않다', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    expect(tracked.filter((path) => /(^|\/)\.env(\.|$)/.test(path) && !path.endsWith('.env.example'))).toEqual([]);
  });

  it('키 이름은 VITE_로 시작하지 않는다 (Vite는 VITE_ 값만 번들에 넣는다)', () => {
    const names = [...readFileSync(new URL('r2.mjs', import.meta.url), 'utf8').matchAll(/R2_[A-Z_]+/g)].map((m) => m[0]);
    expect(names.length).toBeGreaterThan(0);
    expect(readFileSync(new URL('r2.mjs', import.meta.url), 'utf8')).not.toMatch(/VITE_/);
  });
});
