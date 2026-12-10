import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { activeWorktrees, askChoice, editChoices, layoutAppContents, layoutChoices, newTopic, parseWorktrees, placeChoices } from './menu.mjs';

const contents = [
  { title: '행성 산책', open: { content: 'planet' } },
  { title: '안 열리는 것' },
  { title: '영상', open: { youtube: 'abcdefghijk' } },
  { title: '타워 뱀', open: { content: 'tower-snake' } },
];

describe('실행기 고르기 메뉴', () => {
  it('편집기 콘텐츠는 메인 페이지 + 이 사이트 콘텐츠 (영상·바깥 주소는 뺀다)', () => {
    expect(editChoices(contents)).toEqual([
      { id: 'home', label: '메인 페이지' },
      { id: 'planet', label: '행성 산책' },
      { id: 'tower-snake', label: '타워 뱀' },
    ]);
  });

  it('배치 앱 콘텐츠는 LAYOUT_APP_CONTENTS를 읽는다 (실제 파일도)', () => {
    expect(layoutAppContents("export const LAYOUT_APP_CONTENTS = ['home', \"planet\"] as const;")).toEqual(['home', 'planet']);
    const real = layoutAppContents(readFileSync('src/lib/sceneObjects/index.ts', 'utf8'));
    expect(real).toContain('home');
    expect(layoutChoices(contents, ['home', 'planet'])).toEqual([
      { id: 'home', label: '메인 페이지' },
      { id: 'planet', label: '행성 산책' },
    ]);
  });

  it('새 작업 이름은 종류-콘텐츠-월일이고 브랜치 꼴에 맞는다', () => {
    const topic = newTopic('layout', 'Tower_Snake', new Date(2026, 11, 9));
    expect(topic).toBe('layout-tower-snake-1209');
    expect(`feature/${topic}`).toMatch(/^(feature|fix|docs)\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('워크트리 폴더 아래의 작업 브랜치만 고른다', () => {
    const porcelain = [
      'worktree D:/AgentD/GameBlog\nHEAD abc\nbranch refs/heads/main',
      'worktree D:/AgentD/GameBlog-wt/desk-props\nHEAD def\nbranch refs/heads/feature/desk-props',
      'worktree D:/elsewhere/x\nHEAD 123\nbranch refs/heads/feature/x',
      'worktree D:/AgentD/GameBlog-wt/detached\nHEAD 456\ndetached',
    ].join('\n\n');
    const list = parseWorktrees(porcelain, 'D:/AgentD/GameBlog-wt');
    expect(list.map((w) => [w.topic, w.branch])).toEqual([['desk-props', 'feature/desk-props']]);
  });

  it('반영이 끝나 남은 워크트리는 빼고, 안 들어간 브랜치나 고치는 중인 것만 이어서 보인다', () => {
    const list = [
      { branch: 'feature/landed', path: 'a' },
      { branch: 'feature/working', path: 'b' },
      { branch: 'feature/fresh-dirty', path: 'c' },
    ];
    const merged = new Set(['main', 'feature/landed', 'feature/fresh-dirty']);
    expect(activeWorktrees(list, merged, (path) => path === 'c').map((w) => w.branch)).toEqual(['feature/working', 'feature/fresh-dirty']);
  });

  it('작업 자리: 새 작업 → 있는 워크트리 → 보기만, 같은 이름이 있으면 새 작업은 뺀다', () => {
    const date = new Date(2026, 11, 9);
    const worktrees = [{ topic: 'desk-props', branch: 'feature/desk-props' }];
    const choices = placeChoices({ kind: 'edit', id: 'planet', worktrees, date });
    expect(choices.map((c) => c.topic ?? 'view')).toEqual(['edit-planet-1209', 'desk-props', 'view']);
    const again = placeChoices({ kind: 'edit', id: 'planet', worktrees: [{ topic: 'edit-planet-1209', branch: 'feature/edit-planet-1209' }], date });
    expect(again.map((c) => c.topic ?? 'view')).toEqual(['edit-planet-1209', 'view']);
  });

  it('번호로 고르고, 빈 입력은 1번, 틀린 번호는 다시 묻는다', async () => {
    const choices = [{ label: 'a' }, { label: 'b' }];
    const ask = async (lines) => {
      const input = new PassThrough();
      const output = new PassThrough();
      let printed = '';
      const queue = [...lines];
      // 묻는 줄('> ')이 나올 때마다 한 줄씩 넣는다 (사람이 치는 것처럼)
      output.on('data', (d) => {
        printed += d;
        if (String(d).includes('> ') && queue.length) setImmediate(() => input.write(`${queue.shift()}\n`));
      });
      const picked = await askChoice('고르기', choices, { input, output });
      return { picked, printed };
    };
    expect((await ask(['2'])).picked.label).toBe('b');
    expect((await ask([''])).picked.label).toBe('a');
    const retry = await ask(['9', '2']);
    expect(retry.picked.label).toBe('b');
    expect(retry.printed).toContain('1~2 중에서');
    expect(await askChoice('하나', [{ label: 'only' }])).toEqual({ label: 'only' });
  });
});
