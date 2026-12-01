import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findLocal, listLocal, localState, removeLocal, writeLocal } from './local.mjs';
import { sha256 } from './manifest.mjs';

const tempHome = () => mkdtempSync(join(tmpdir(), 'gameblog-assets-'));
const bytes = Buffer.from('hello');
const HELLO = sha256(bytes);

describe('로컬 시험 자리', () => {
  it('경로가 리소스 이름이고, 모르는 파일은 건너뛴다', () => {
    const home = tempHome();
    writeLocal(home, 'character', 'glb', bytes);
    writeLocal(home, 'preview/meadow', 'jpg', bytes);
    mkdirSync(join(home, 'local', 'preview'), { recursive: true });
    writeFileSync(join(home, 'local', 'preview', 'notes.txt'), 'x');
    writeFileSync(join(home, 'local', 'Bad_Name.png'), 'x');
    expect(listLocal(home).map(({ id, ext }) => `${id}.${ext}`)).toEqual(['character.glb', 'preview/meadow.jpg']);
    expect(findLocal(home, 'preview/meadow')?.ext).toBe('jpg');
    expect(findLocal(home, 'preview/chess')).toBeNull();
    expect(findLocal(tempHome(), 'character')).toBeNull();
  });

  it('확장자를 바꿔 쓰면 이전 파일을 지운다', () => {
    const home = tempHome();
    writeLocal(home, 'preview/meadow', 'png', bytes);
    writeLocal(home, 'preview/meadow', 'jpg', bytes);
    expect(listLocal(home).map(({ ext }) => ext)).toEqual(['jpg']);
    expect(removeLocal(home, 'preview/meadow')).toBe(true);
    expect(removeLocal(home, 'preview/meadow')).toBe(false);
    expect(listLocal(home)).toEqual([]);
  });

  it('확장자만 다른 파일이 둘이면 알린다', () => {
    const home = tempHome();
    mkdirSync(join(home, 'local'), { recursive: true });
    writeFileSync(join(home, 'local', 'character.glb'), 'a');
    writeFileSync(join(home, 'local', 'character.gltf'), 'b');
    expect(() => findLocal(home, 'character')).toThrow(/여러 개/);
  });

  it('목록·main 목록과 견주어 상태를 정한다', () => {
    const home = tempHome();
    const local = writeLocal(home, 'character', 'glb', bytes);
    const same = { file: `${HELLO}.glb`, bytes: 5, kind: 'model' };
    const other = { file: `${'0'.repeat(64)}.glb`, bytes: 5, kind: 'model' };
    expect(localState(local, undefined, undefined)).toMatchObject({ state: 'unlisted', merged: false });
    expect(localState(local, { draft: true, kind: 'model', ext: 'glb' }, undefined).state).toBe('draft');
    expect(localState(local, other, other)).toMatchObject({ state: 'changed', merged: false });
    expect(localState(local, same, other)).toMatchObject({ state: 'promoted', merged: false });
    expect(localState(local, same, same)).toMatchObject({ state: 'promoted', merged: true, file: `${HELLO}.glb` });
  });
});
