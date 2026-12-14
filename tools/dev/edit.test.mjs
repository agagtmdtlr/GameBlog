import { describe, expect, it } from 'vitest';
import { EditError, checkLayoutId, editQuery, editUrl, parseArgs } from './edit.mjs';

const contents = [
  { open: { content: 'meadow' } },
  { open: { url: 'https://example.com' } },
];

describe('편집기 한 줄 실행기', () => {
  it('인자를 읽는다: 콘텐츠 이름, --layout, --topic, --no-open', () => {
    expect(parseArgs([])).toEqual({ id: null, layout: false, topic: null, open: true });
    expect(parseArgs(['meadow', '--topic', 'grass', '--no-open'])).toEqual({ id: 'meadow', layout: false, topic: 'grass', open: false });
    expect(parseArgs(['home', '--layout'])).toEqual({ id: 'home', layout: true, topic: null, open: true });
    expect(() => parseArgs(['--view'])).toThrow('모르는 옵션');
    expect(() => parseArgs(['--topic'])).toThrow(EditError);
    expect(() => parseArgs(['--wat'])).toThrow(/모르는 옵션/);
  });

  it('contents.json의 open으로 씬·메인 편집기 주소를 만든다', () => {
    expect(editQuery(contents, 'home')).toBe('?edit');
    expect(editQuery(contents, 'meadow')).toBe('?content=meadow&edit');
    expect(editUrl(25180, '?content=meadow&edit')).toBe('http://localhost:25180/?content=meadow&edit');
  });

  it('모르는 이름이면 고를 수 있는 이름을 보여 주고 멈춘다', () => {
    expect(() => editQuery(contents, 'nope')).toThrow('고를 수 있는 이름: home, meadow');
  });

  it('--layout은 배치 앱에 올라간 콘텐츠만 받는다', () => {
    expect(checkLayoutId(['home'], 'home')).toBe('home');
    expect(() => checkLayoutId(['home'], 'meadow')).toThrow('배치 앱으로 열 수 있는 이름: home');
  });
});
