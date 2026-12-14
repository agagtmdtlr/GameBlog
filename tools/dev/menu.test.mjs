import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { askChoice, editChoices, layoutAppContents, layoutChoices, startChoices } from './menu.mjs';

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

  it('한 메뉴에 셰이더 편집기와 배치 앱을 함께 보인다 (배치 앱 줄은 그 콘텐츠 바로 뒤)', () => {
    expect(startChoices(contents, ['home'])).toEqual([
      { id: 'home', mode: 'edit', label: '메인 페이지 - 셰이더 편집기' },
      { id: 'home', mode: 'layout', label: '메인 페이지 - 배치 앱 (자리·카메라)' },
      { id: 'planet', mode: 'edit', label: '행성 산책' },
      { id: 'tower-snake', mode: 'edit', label: '타워 뱀' },
    ]);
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
