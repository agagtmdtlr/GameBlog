import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mergeLaunches } from './mergeLaunch.mjs';

const entry = (name, port) => ({ name, runtimeExecutable: 'npm', port });
const doc = (...configurations) => ({ version: '0.0.1', configurations });

describe('launch.json 병합 드라이버', () => {
  it('서로 다른 이름을 더하면 둘 다 남는다', () => {
    const base = doc(entry('gameblog', 5173));
    const { merged, conflicts } = mergeLaunches(base, doc(entry('gameblog', 5173), entry('wt-a', 5181)), doc(entry('gameblog', 5173), entry('wt-b', 5182)));
    expect(conflicts).toEqual([]);
    expect(merged.configurations.map((item) => item.name)).toEqual(['gameblog', 'wt-a', 'wt-b']);
  });

  it('한쪽만 바꾸거나 빼면 그쪽을 따른다', () => {
    const base = doc(entry('a', 1), entry('b', 2));
    const { merged, conflicts } = mergeLaunches(base, doc(entry('a', 10), entry('b', 2)), doc(entry('a', 1)));
    expect(conflicts).toEqual([]);
    expect(merged.configurations).toEqual([entry('a', 10)]);
  });

  it('같은 이름을 다르게 바꾸면 충돌이고 이쪽 값을 둔다', () => {
    const { merged, conflicts } = mergeLaunches(doc(entry('a', 1)), doc(entry('a', 2)), doc(entry('a', 3)));
    expect(conflicts).toEqual(['configurations.a']);
    expect(merged.configurations).toEqual([entry('a', 2)]);
  });

  it('git이 부르는 꼴로 %A에 결과를 쓰고, 충돌이면 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mergelaunch-'));
    const script = fileURLToPath(new URL('./mergeLaunch.mjs', import.meta.url));
    const write = (name, json) => (writeFileSync(join(dir, name), JSON.stringify(json)), join(dir, name));
    const files = [write('O', doc(entry('a', 1))), write('A', doc(entry('a', 1), entry('b', 2))), write('B', doc(entry('a', 1), entry('c', 3)))];
    execFileSync(process.execPath, [script, ...files]);
    expect(readFileSync(files[1], 'utf8')).toBe(`${JSON.stringify(doc(entry('a', 1), entry('b', 2), entry('c', 3)), null, 2)}\n`);
    write('A', doc(entry('a', 5)));
    write('B', doc(entry('a', 6)));
    expect(() => execFileSync(process.execPath, [script, ...files], { stdio: 'pipe' })).toThrow();
    rmSync(dir, { recursive: true, force: true });
  });
});
