import { describe, expect, it } from 'vitest';
import { areaOf, checkCarries, contentsToRefresh, testPlan } from './scope.mjs';

const folders = { contents: ['snake', 'game2048', 'meadow', 'common'] };

describe('바뀐 파일의 테스트 범위', () => {
  it('파일의 자리', () => {
    expect(areaOf('docs/README.md', folders)).toBe('docs');
    expect(areaOf('vite.config.ts', folders)).toBe('config');
    expect(areaOf('tools/test/only.mjs', folders)).toBe('config');
    expect(areaOf('package-lock.json', folders)).toBe('config');
    expect(areaOf('src/content/snake/index.ts', folders)).toBe('content:snake');
    // 걷은 미니 게임 폴더는 함께 쓰는 자리로 본다
    expect(areaOf('src/games/snake/index.ts', folders)).toBe('shared');
    expect(areaOf('src/content/meadow/scene.ts', folders)).toBe('content:meadow');
    expect(areaOf('src/lib/character/walker.ts', folders)).toBe('shared');
    expect(areaOf('src/runtime/loop.ts', folders)).toBe('shared');
    expect(areaOf('CLAUDE.md', folders)).toBe('shared');
    expect(areaOf('tools/git/task.mjs', folders)).toBe('gitflow');
  });

  it('테스트 계획', () => {
    expect(testPlan([], folders)).toEqual({ kind: 'none' });
    expect(testPlan(['docs/a.md'], folders)).toEqual({ kind: 'only', names: ['shared'] });
    expect(testPlan(['src/content/snake/a.ts', 'docs/a.md'], folders)).toEqual({ kind: 'only', names: ['snake'] });
    expect(testPlan(['src/lib/a.ts'], folders)).toEqual({ kind: 'only', names: ['shared'] });
    expect(testPlan(['src/content/snake/a.ts', 'src/content/meadow/b.ts'], folders)).toEqual({ kind: 'all' });
    expect(testPlan(['src/content/snake/a.ts', 'vite.config.ts'], folders)).toEqual({ kind: 'all' });
    expect(testPlan(['tools/git/task.mjs', 'tools/assets/cli.mjs', 'docs/a.md'], folders)).toEqual({ kind: 'only', names: ['gitflow', 'shared'] });
    expect(testPlan(['tools/git/task.mjs', 'src/content/snake/a.ts'], folders)).toEqual({ kind: 'all' });
  });

  it('리소스 목록은 범위를 넓히지 않는다 (M26)', () => {
    expect(areaOf('assets/manifest.json', folders)).toBe('assets');
    expect(areaOf('assets/README.md', folders)).toBe('shared');
    // 리소스를 확정한 콘텐츠 브랜치: 그 콘텐츠만 (repo는 test:only가 늘 함께 돌린다)
    expect(testPlan(['assets/manifest.json', 'src/content/meadow/scene.ts'], folders)).toEqual({ kind: 'only', names: ['meadow'] });
    expect(testPlan(['assets/manifest.json', 'src/content/snake/a.ts', 'docs/a.md'], folders)).toEqual({ kind: 'only', names: ['snake'] });
    expect(testPlan(['assets/manifest.json'], folders)).toEqual({ kind: 'only', names: ['shared'] });
    expect(testPlan(['assets/manifest.json', 'tools/git/task.mjs'], folders)).toEqual({ kind: 'only', names: ['gitflow', 'shared'] });
    expect(testPlan(['assets/manifest.json', 'src/content/snake/a.ts', 'src/content/meadow/b.ts'], folders)).toEqual({ kind: 'all' });
  });

  it('updated를 고치지 않은 콘텐츠', () => {
    const list = (snake, meadow) => ({ contents: [{ open: { content: 'snake' }, updated: snake }, { open: { content: 'meadow' }, updated: meadow }] });
    const idOf = (type, folder) => folder;
    const files = ['src/content/snake/index.ts', 'src/content/meadow/scene.ts', 'src/content/game2048/board.test.ts', 'docs/a.md'];
    expect(contentsToRefresh(files, folders, { before: list('a', 'b'), after: list('a', 'c'), idOf })).toEqual([{ folder: 'snake', id: 'snake' }]);
    expect(contentsToRefresh(files, folders, { before: list('a', 'b'), after: list('x', 'c'), idOf })).toEqual([]);
    expect(contentsToRefresh(['src/content/game2048/a.ts'], folders, { before: list('a', 'b'), after: list('a', 'b'), idOf })).toEqual([]);
    expect(contentsToRefresh(files, folders, { before: null, after: null, idOf })).toEqual([]);
  });
});

describe('checkCarries (M24)', () => {
  const folders = { contents: ['snake', 'meadow'] };
  const snake = ['src/content/snake/a.ts'];
  it('main이 안 움직였거나 닿지 않는 자리만 바꿨으면 check를 이어 쓴다', () => {
    expect(checkCarries(snake, [], folders)).toBe(true);
    expect(checkCarries(snake, ['src/content/meadow/layout.json'], folders)).toBe(true);
    expect(checkCarries(snake, ['docs/x.md'], folders)).toBe(true);
    expect(checkCarries(snake, ['tools/git/agent.mjs'], folders)).toBe(true);
    expect(checkCarries(['src/lib/x.ts'], ['docs/x.md'], folders)).toBe(true);
  });
  it('한쪽만 리소스 목록을 바꿨으면 이어 쓰고, 양쪽이 바꿨으면 다시 돌린다 (M26)', () => {
    const withAsset = ['assets/manifest.json', 'src/content/snake/a.ts'];
    expect(checkCarries(withAsset, ['src/content/meadow/a.ts'], folders)).toBe(true);
    expect(checkCarries(snake, ['assets/manifest.json', 'src/content/meadow/a.ts'], folders)).toBe(true);
    expect(checkCarries(withAsset, ['assets/manifest.json', 'src/content/meadow/a.ts'], folders)).toBe(false);
  });
  it('랜딩 기록 파일(M25)은 어디에도 닿지 않는다', () => {
    expect(areaOf('logs/landing/2026-12.jsonl', folders)).toBe('log');
    expect(checkCarries(snake, ['logs/landing/2026-12.jsonl'], folders)).toBe(true);
    expect(checkCarries(['src/lib/x.ts'], ['logs/landing/2026-12.jsonl'], folders)).toBe(true);
    expect(testPlan(['logs/landing/2026-12.jsonl'], folders)).toEqual({ kind: 'none' });
  });
  it('같은 자리를 바꿨거나 함께 쓰는 코드가 끼면 다시 돌린다', () => {
    expect(checkCarries(snake, ['src/content/snake/b.ts'], folders)).toBe(false);
    expect(checkCarries(['docs/a.md'], ['docs/b.md'], folders)).toBe(false);
    expect(checkCarries(snake, ['src/lib/x.ts'], folders)).toBe(false);
    expect(checkCarries(snake, ['vite.config.ts'], folders)).toBe(false);
    expect(checkCarries(['src/lib/x.ts'], ['src/content/meadow/a.ts'], folders)).toBe(false);
    expect(checkCarries(['docs/a.md'], ['tools/git/agent.mjs'], folders)).toBe(false);
  });
});
