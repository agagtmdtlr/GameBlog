import { describe, expect, it } from 'vitest';
import { EditError, editQuery, editUrl, parseArgs } from './edit.mjs';

const contents = [
  { open: { scene: 'meadow' } },
  { open: { game: 'tower-snake' } },
  { open: { url: 'https://example.com' } },
];

describe('편집기 한 줄 실행기', () => {
  it('인자를 읽는다: 콘텐츠 이름, --topic, --no-open', () => {
    expect(parseArgs([])).toEqual({ id: 'home', topic: null, open: true });
    expect(parseArgs(['meadow', '--topic', 'grass', '--no-open'])).toEqual({ id: 'meadow', topic: 'grass', open: false });
    expect(() => parseArgs(['--topic'])).toThrow(EditError);
    expect(() => parseArgs(['--wat'])).toThrow(/모르는 옵션/);
  });

  it('contents.json의 open으로 씬·게임·메인 편집기 주소를 만든다', () => {
    expect(editQuery(contents, 'home')).toBe('?edit');
    expect(editQuery(contents, 'meadow')).toBe('?scene=meadow&edit');
    expect(editQuery(contents, 'tower-snake')).toBe('?game=tower-snake&edit');
    expect(editUrl(25180, '?scene=meadow&edit')).toBe('http://localhost:25180/?scene=meadow&edit');
  });

  it('모르는 이름이면 고를 수 있는 이름을 보여 주고 멈춘다', () => {
    expect(() => editQuery(contents, 'nope')).toThrow('고를 수 있는 이름: home, meadow, tower-snake');
  });
});

describe('서버 확인', () => {
  it('IPv4나 IPv6 어느 한쪽에 떠 있으면 떠 있는 것으로 본다', async () => {
    const { serverUp } = await import('./edit.mjs');
    expect(await serverUp(1, async (_port, host) => host === '::1')).toBe(true);
    expect(await serverUp(1, async () => false)).toBe(false);
  });
});
