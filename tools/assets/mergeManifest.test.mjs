import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GIT_CONFIG } from '../git/setup.mjs';
import { formatManifest } from './manifest.mjs';
import { mergeManifests } from './mergeManifest.mjs';

const entry = (c) => ({ file: `${c.repeat(64)}.png`, bytes: 1, kind: 'texture' });
const doc = (assets) => ({ version: 1, baseUrl: 'https://r2.example.com/', assets, sources: {} });

// git을 여러 번 띄우므로 전체 테스트가 함께 돌 때 기본 5초를 넘을 수 있다.
describe('목록 병합 드라이버', { timeout: 30_000 }, () => {
  it('이름별로 합친다: 붙어 있는 새 이름 둘, 한쪽만 바꾼 것, 한쪽이 지운 것', () => {
    const base = doc({ 'preview/chess': entry('a'), 'preview/meadow': entry('b'), old: entry('c') });
    const ours = doc({ 'preview/chess': entry('a'), 'preview/meadow': entry('d'), 'preview/meadow-a': entry('e'), old: entry('c') });
    const theirs = doc({ 'preview/chess': entry('f'), 'preview/meadow': entry('b'), 'preview/meadow-b': entry('9') });
    const { merged, conflicts } = mergeManifests(base, ours, theirs);
    expect(conflicts).toEqual([]);
    expect(merged.assets).toEqual({
      'preview/chess': entry('f'),
      'preview/meadow': entry('d'),
      'preview/meadow-a': entry('e'),
      'preview/meadow-b': entry('9'),
    });
  });

  it('같은 이름을 서로 다르게 바꾸면 충돌로 남기고 이쪽 값을 둔다', () => {
    const { merged, conflicts } = mergeManifests(doc({ c: entry('a') }), doc({ c: entry('b') }), doc({ c: entry('d') }));
    expect(conflicts).toEqual(['assets.c']);
    expect(merged.assets.c).toEqual(entry('b'));
  });

  it('git 병합에서 실제로 돈다 (prepare가 넣는 설정)', () => {
    const root = mkdtempSync(join(tmpdir(), 'gameblog-merge-'));
    const run = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8' });
    const git = (...args) => {
      const result = run(...args);
      if (result.status !== 0) throw new Error(result.stderr);
    };
    const tools = fileURLToPath(new URL('.', import.meta.url));
    mkdirSync(join(root, 'tools', 'assets'), { recursive: true });
    mkdirSync(join(root, 'assets'));
    for (const name of ['mergeManifest.mjs', 'manifest.mjs']) copyFileSync(join(tools, name), join(root, 'tools', 'assets', name));
    writeFileSync(join(root, '.gitattributes'), 'assets/manifest.json merge=asset-manifest\n');
    const write = (assets) => writeFileSync(join(root, 'assets', 'manifest.json'), formatManifest(doc(assets)));

    git('init', '-q', '-b', 'main');
    for (const [key, value] of Object.entries(GIT_CONFIG)) git('config', key, value);
    write({ 'preview/meadow': entry('a') });
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    git('checkout', '-q', '-b', 'a');
    write({ 'preview/meadow': entry('a'), 'preview/meadow-a': entry('b') });
    git('commit', '-q', '-am', 'a');
    git('checkout', '-q', '-b', 'b', 'main');
    write({ 'preview/meadow': entry('a'), 'preview/meadow-b': entry('c') });
    git('commit', '-q', '-am', 'b');
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', 'a', '-m', 'merge a');
    git('merge', '-q', '--no-ff', 'b', '-m', 'merge b');
    expect(Object.keys(JSON.parse(readFileSync(join(root, 'assets', 'manifest.json'), 'utf8')).assets)).toEqual([
      'preview/meadow', 'preview/meadow-a', 'preview/meadow-b',
    ]);

    git('checkout', '-q', '-b', 'c');
    write({ 'preview/meadow': entry('d'), 'preview/meadow-a': entry('b'), 'preview/meadow-b': entry('c') });
    git('commit', '-q', '-am', 'c');
    git('checkout', '-q', 'main');
    write({ 'preview/meadow': entry('e'), 'preview/meadow-a': entry('b'), 'preview/meadow-b': entry('c') });
    git('commit', '-q', '-am', 'main');
    expect(run('merge', '--no-ff', 'c', '-m', 'merge c').status).not.toBe(0);
    expect(execFileSync('git', ['diff', '--name-only', '--diff-filter=U'], { cwd: root, encoding: 'utf8' }).trim()).toBe('assets/manifest.json');
  });
});
