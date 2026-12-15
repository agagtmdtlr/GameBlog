import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { askChoice, editChoices } from './menu.mjs';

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
