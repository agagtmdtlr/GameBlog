import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILE_TYPES, ID_PATTERN, assetEntry, hashedFileName, readManifest, sha256, sourceEntry, validateManifest } from './manifest.mjs';

const bytes = new TextEncoder().encode('hello');
const HELLO = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';

const manifest = (patch = {}) => ({ version: 1, baseUrl: '', assets: {}, sources: {}, ...patch });

/** git에 두지 않는 리소스 확장자: 실행 리소스 전부와 흔한 원본 형식 */
const BINARY = new Set([...Object.keys(FILE_TYPES).filter((ext) => ext !== 'gltf'), 'blend', 'fbx', 'obj', 'psd', 'tga', 'tif', 'tiff']);

describe('리소스 저장소 규칙', () => {
  it('git에 리소스 파일이 없다 (R2에 두고 assets/manifest.json에 적는다)', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }).split('\n');
    const binaries = tracked.filter((path) => BINARY.has(path.split('.').pop()?.toLowerCase() ?? ''));
    expect(binaries).toEqual([]);
  });

  it('index.html이 리소스 공개 주소에 미리 연결한다', () => {
    const { baseUrl } = readManifest();
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(baseUrl).not.toBe('');
    expect(html).toContain(`<link rel="preconnect" href="${new URL(baseUrl).origin}" crossorigin />`);
  });
});

describe('리소스 목록', () => {
  it('저장소의 목록이 형식에 맞다', () => {
    expect(() => readManifest()).not.toThrow();
  });

  it('파일 이름은 내용의 SHA-256과 소문자 확장자다', () => {
    expect(sha256(bytes)).toBe(HELLO);
    expect(hashedFileName(bytes, 'dir/Model.GLB')).toBe(`${HELLO}.glb`);
    expect(() => hashedFileName(bytes, 'noext')).toThrow();
  });

  it('실행 리소스는 확장자로 종류를 정하고, 모르는 확장자는 받지 않는다', () => {
    expect(assetEntry(bytes, 'a.png')).toEqual({ file: `${HELLO}.png`, bytes: 5, kind: 'texture' });
    expect(assetEntry(bytes, 'a.glb').kind).toBe('model');
    expect(() => assetEntry(bytes, 'a.blend')).toThrow();
  });

  it('원본 파일은 확장자를 가리지 않고 원래 이름을 남긴다', () => {
    expect(sourceEntry(bytes, 'tools\\blender\\char.blend')).toEqual({ file: `${HELLO}.blend`, bytes: 5, name: 'char.blend' });
  });

  it('리소스 이름은 영문 소문자·숫자·-이고 /로 묶는다', () => {
    for (const id of ['character', 'preview/meadow', 'tower-snake', 'a/b-2/c']) expect(ID_PATTERN.test(id), id).toBe(true);
    for (const id of ['Character', 'a_b', '/a', 'a/', 'a--b', '-a', 'a b']) expect(ID_PATTERN.test(id), id).toBe(false);
  });

  it('형식이 틀리면 모아서 알린다', () => {
    expect(() => validateManifest(manifest())).not.toThrow();
    expect(() => validateManifest(manifest({ baseUrl: 'https://assets.example.com/' }))).not.toThrow();
    expect(() => validateManifest(manifest({ baseUrl: 'http://assets.example.com/' }))).toThrow(/baseUrl/);
    expect(() => validateManifest(manifest({ baseUrl: 'https://assets.example.com' }))).toThrow(/baseUrl/);
    expect(() => validateManifest(manifest({ version: 2 }))).toThrow(/version/);
    expect(() => validateManifest(manifest({ assets: { a: { file: `${HELLO}.png`, bytes: 5, kind: 'model' } } }))).toThrow(/kind/);
    expect(() => validateManifest(manifest({ assets: { a: { file: 'a.png', bytes: 5, kind: 'texture' } } }))).toThrow(/file/);
    expect(() => validateManifest(manifest({ assets: { a: { file: `${HELLO}.blend`, bytes: 5, kind: 'texture' } } }))).toThrow(/확장자/);
    expect(() => validateManifest(manifest({ sources: { a: { file: `${HELLO}.blend`, bytes: 5 } } }))).toThrow(/name/);
  });
});
