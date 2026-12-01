// 업로드 키가 git과 배포 번들에 들어가지 않는지 검사한다.
// 키는 저장소 밖의 키 파일에 두고, 저장소에는 그 경로만 r2-keys-path.local에 적는다 (assets/README.md).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { KEYS_ENV, KEYS_PATH_FILE, REPO_ROOT, assertKeysFileOutsideGit, findKeysFile, r2Config } from './r2.mjs';

/** git이 이 경로를 무시하면 true */
function ignored(path) {
  try {
    execFileSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: REPO_ROOT });
    return true;
  } catch {
    return false;
  }
}

// 저장소 밖의 임시 폴더 (키 파일이 놓일 곳 흉내)
const outside = mkdtempSync(join(tmpdir(), 'gameblog-keys-'));
afterAll(() => rmSync(outside, { recursive: true, force: true }));

const KEYS = 'R2_ACCOUNT_ID=acc\nR2_ACCESS_KEY_ID=id\nR2_SECRET_ACCESS_KEY=secret\nR2_BUCKET=gameblog-assets\n';

describe('비밀값', () => {
  it('경로 파일과 혹시 모를 키 파일은 git이 무시한다', () => {
    for (const path of [KEYS_PATH_FILE, '.env', '.env.local', '.env.production', '.assets/x.png']) {
      expect(ignored(path), path).toBe(true);
    }
    expect(ignored('.env.example')).toBe(false);
  });

  it('키 파일이나 경로 파일이 git에 올라가 있지 않다', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n');
    const leaked = tracked.filter((path) => /(^|\/)(\.env(\.|$)|r2-keys)/.test(path) && !path.endsWith('.env.example'));
    expect(leaked).toEqual([]);
  });

  it('저장소 안의 키 파일은 거절한다', () => {
    expect(() => assertKeysFileOutsideGit(join(REPO_ROOT, '.env.local'))).toThrow(/git 작업 폴더/);
    expect(() => assertKeysFileOutsideGit(join(REPO_ROOT, 'assets', 'keys.env'))).toThrow(/git 작업 폴더/);
    expect(() => assertKeysFileOutsideGit(join(outside, 'r2-keys.env'))).not.toThrow();
  });

  it('키 파일은 환경 변수 → 이 폴더의 경로 파일 → 원래 저장소의 경로 파일 → 기본 위치 순서로 찾는다', () => {
    const keys = join(outside, 'r2-keys.env');
    const here = join(outside, 'here');
    const main = join(outside, 'main');
    mkdirSync(here);
    mkdirSync(main);
    const none = { env: {}, root: here, mainRoot: main, defaultFile: join(outside, 'missing.env') };

    expect(() => findKeysFile(none)).toThrow(/찾지 못했습니다/);
    writeFileSync(keys, KEYS);
    expect(findKeysFile({ ...none, defaultFile: keys })).toBe(keys);

    writeFileSync(join(main, KEYS_PATH_FILE), `# 원래 저장소의 경로 파일\n${join(outside, 'main.env')}\n`);
    expect(findKeysFile(none)).toBe(join(outside, 'main.env'));

    writeFileSync(join(here, KEYS_PATH_FILE), `"${keys}"\n`);
    expect(findKeysFile(none)).toBe(keys);

    expect(findKeysFile({ ...none, env: { [KEYS_ENV]: join(outside, 'env.env') } })).toBe(join(outside, 'env.env'));

    // 경로가 폴더면 그 안의 r2-keys.env
    writeFileSync(join(here, KEYS_PATH_FILE), `${outside}
`);
    expect(findKeysFile(none)).toBe(join(outside, 'r2-keys.env'));
  });

  it('키 파일의 값을 읽고 process.env는 건드리지 않는다', () => {
    const keys = join(outside, 'read.env');
    writeFileSync(keys, KEYS);
    expect(r2Config(keys)).toEqual({ accountId: 'acc', accessKeyId: 'id', secretAccessKey: 'secret', bucket: 'gameblog-assets', sourceBucket: '' });
    expect(process.env.R2_SECRET_ACCESS_KEY).toBeUndefined();

    writeFileSync(keys, 'R2_ACCOUNT_ID=acc\n');
    expect(() => r2Config(keys)).toThrow(/R2_ACCESS_KEY_ID/);
  });

  it('키 이름은 VITE_로 시작하지 않는다 (Vite는 VITE_ 값만 번들에 넣는다)', () => {
    expect(readFileSync(new URL('r2.mjs', import.meta.url), 'utf8')).not.toMatch(/VITE_/);
  });
});
