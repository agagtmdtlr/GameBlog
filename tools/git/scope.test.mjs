import { describe, expect, it } from 'vitest';
import { areaOf, canSkipRetest, contentsToRefresh, testPlan } from './scope.mjs';

const folders = { games: ['snake', 'game2048'], contents: ['meadow', 'common'] };

describe('바뀐 파일의 테스트 범위', () => {
  it('파일의 자리', () => {
    expect(areaOf('docs/README.md', folders)).toBe('docs');
    expect(areaOf('vite.config.ts', folders)).toBe('config');
    expect(areaOf('tools/test/only.mjs', folders)).toBe('config');
    expect(areaOf('package-lock.json', folders)).toBe('config');
    expect(areaOf('src/games/snake/index.ts', folders)).toBe('game:snake');
    expect(areaOf('src/content/meadow/scene.ts', folders)).toBe('content:meadow');
    expect(areaOf('src/content/common/sky.ts', folders)).toBe('shared');
    expect(areaOf('src/engine/loop.ts', folders)).toBe('shared');
    expect(areaOf('CLAUDE.md', folders)).toBe('shared');
    expect(areaOf('tools/git/task.mjs', folders)).toBe('gitflow');
  });

  it('테스트 계획', () => {
    expect(testPlan([], folders)).toEqual({ kind: 'none' });
    expect(testPlan(['docs/a.md'], folders)).toEqual({ kind: 'only', names: ['shared'] });
    expect(testPlan(['src/games/snake/a.ts', 'docs/a.md'], folders)).toEqual({ kind: 'only', names: ['snake'] });
    expect(testPlan(['src/lib/a.ts'], folders)).toEqual({ kind: 'only', names: ['shared'] });
    expect(testPlan(['src/games/snake/a.ts', 'src/content/meadow/b.ts'], folders)).toEqual({ kind: 'all' });
    expect(testPlan(['src/games/snake/a.ts', 'vite.config.ts'], folders)).toEqual({ kind: 'all' });
    expect(testPlan(['tools/git/task.mjs', 'tools/assets/cli.mjs', 'docs/a.md'], folders)).toEqual({ kind: 'only', names: ['gitflow', 'shared'] });
    expect(testPlan(['tools/git/task.mjs', 'src/games/snake/a.ts'], folders)).toEqual({ kind: 'all' });
  });

  it('다시 테스트 생략 (M4)', () => {
    expect(canSkipRetest(['src/games/snake/a.ts'], ['src/content/meadow/b.ts'], folders)).toBe(true);
    expect(canSkipRetest(['src/games/snake/a.ts'], ['docs/x.md'], folders)).toBe(true);
    expect(canSkipRetest(['docs/y.md'], ['docs/x.md'], folders)).toBe(true);
    expect(canSkipRetest(['src/games/snake/a.ts'], ['src/games/snake/b.ts'], folders)).toBe(false);
    expect(canSkipRetest(['src/games/snake/a.ts'], ['src/lib/b.ts'], folders)).toBe(false);
    expect(canSkipRetest(['package.json'], ['docs/x.md'], folders)).toBe(false);
    expect(canSkipRetest(['tools/git/a.mjs'], ['src/games/snake/a.ts'], folders)).toBe(false);
  });

  it('updated를 고치지 않은 콘텐츠', () => {
    const list = (snake, meadow) => ({ contents: [{ open: { game: 'snake' }, updated: snake }, { open: { scene: 'meadow' }, updated: meadow }] });
    const idOf = (type, folder) => folder;
    const files = ['src/games/snake/index.ts', 'src/content/meadow/scene.ts', 'src/games/game2048/board.test.ts', 'docs/a.md'];
    expect(contentsToRefresh(files, folders, { before: list('a', 'b'), after: list('a', 'c'), idOf })).toEqual([{ folder: 'snake', id: 'snake' }]);
    expect(contentsToRefresh(files, folders, { before: list('a', 'b'), after: list('x', 'c'), idOf })).toEqual([]);
    expect(contentsToRefresh(['src/games/game2048/a.ts'], folders, { before: list('a', 'b'), after: list('a', 'b'), idOf })).toEqual([]);
    expect(contentsToRefresh(files, folders, { before: null, after: null, idOf })).toEqual([]);
  });
});
