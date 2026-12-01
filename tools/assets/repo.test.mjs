// 저장소 전체 검사 (테스트 프로젝트 `repo`). `npm run test:only <이름>`도 늘 함께 돌린다 (tools/test/only.mjs).
// 게임·콘텐츠 하나만 바꾼 작업도 리소스 파일이나 확정 안 한 초안을 병합하지 못하게 한다.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILE_TYPES, draftIds, readManifest } from './manifest.mjs';

/** git에 두지 않는 리소스 확장자: 실행 리소스 전부와 흔한 원본 형식 */
const BINARY = new Set([...Object.keys(FILE_TYPES).filter((ext) => ext !== 'gltf'), 'blend', 'fbx', 'obj', 'psd', 'tga', 'tif', 'tiff']);

describe('저장소 전체', () => {
  it('git에 리소스 파일이 없다 (R2에 두고 assets/manifest.json에 적는다)', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }).split('\n');
    const binaries = tracked.filter((path) => BINARY.has(path.split('.').pop()?.toLowerCase() ?? ''));
    expect(binaries).toEqual([]);
  });

  it('목록에 확정 안 한 초안이 없다 (npm run assets:promote -- <이름>)', () => {
    expect(draftIds(readManifest())).toEqual([]);
  });

  it('index.html이 리소스 공개 주소에 미리 연결한다', () => {
    const { baseUrl } = readManifest();
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(baseUrl).not.toBe('');
    expect(html).toContain(`<link rel="preconnect" href="${new URL(baseUrl).origin}" crossorigin />`);
  });
});
