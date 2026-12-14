import { describe, expect, it } from 'vitest';
import { loadContents, loadPageTitle, newestFirst, targetLink, type LinkedContent } from '.';

const entry = { title: 't', added: '2026-11-28', updated: '2026-11-29T14:20', preview: { image: 'preview/a' }, open: { content: 'planet' } };

describe('링크 지도', () => {
  it('최근에 최신화한 콘텐츠부터 늘어놓는다 (같으면 늦게 더한 것, 그다음 목록 뒤쪽이 먼저)', () => {
    const item = (title: string, added: string, updated: string): LinkedContent => ({
      title,
      added,
      updated,
      preview: { kind: 'image', asset: 'preview/a' },
      open: { kind: 'content', contentId: title },
    });
    const sorted = newestFirst([
      item('old-but-fresh', '2026-11-01', '2026-11-25T10:00'),
      item('new', '2026-11-20', '2026-11-20'),
      item('newer', '2026-11-20', '2026-11-20'),
      item('mid', '2026-11-10', '2026-11-25T09:00'),
      item('same-time-later-added', '2026-11-12', '2026-11-25T09:00'),
    ]);
    expect(sorted.map((content) => content.title)).toEqual(['old-but-fresh', 'same-time-later-added', 'mid', 'newer', 'new']);
  });

  it('그린 미리 보기는 이름으로 읽는다', () => {
    const [content] = loadContents({ contents: [{ ...entry, preview: { draw: 'box-stack' } }] });
    expect(content.preview).toEqual({ kind: 'draw', name: 'box-stack' });
  });

  it('hidden: true인 콘텐츠는 목록에 넣지 않는다', () => {
    const list = loadContents({ contents: [entry, { ...entry, title: 'h', hidden: true }, { ...entry, title: 'v', hidden: false }] });
    expect(list.map((c) => c.title)).toEqual(['t', 'v']);
  });

  it('누르면 갈 주소를 만든다', () => {
    expect(targetLink({ kind: 'content', contentId: 'planet' })).toEqual({ href: '?content=planet', external: false });
    expect(targetLink({ kind: 'youtube', videoId: 'aqz-KE-bpKQ' })).toEqual({
      href: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      external: true,
    });
  });

  it('모양이 틀린 콘텐츠를 알린다', () => {
    expect(() => loadContents({ contents: [entry] })).not.toThrow();
    expect(() => loadContents({ contents: [{ ...entry, updated: '2026-11-28' }] })).not.toThrow();
    expect(() => loadContents({ contents: [{ ...entry, updated: undefined }] })).toThrow('contents[0].updated');
    expect(() => loadContents({ contents: [{ ...entry, updated: '2026-11-29 14:20' }] })).toThrow('contents[0].updated');
    expect(() => loadContents({ contents: [{ ...entry, updated: '2026-11-27' }] })).toThrow('contents[0].updated');
    expect(() => loadContents({ contents: [{ ...entry, title: '' }] })).toThrow('contents[0].title');
    expect(() => loadContents({ contents: [{ ...entry, added: '11/28' }] })).toThrow('contents[0].added');
    expect(() => loadContents({ cuts: { a: entry } })).toThrow('contents');
    expect(() => loadContents({ contents: [{ ...entry, hidden: 'yes' }] })).toThrow('contents[0].hidden');
    expect(() => loadContents({ contents: [{ ...entry, hidden: true, added: '11/28' }] })).toThrow('contents[0].added');
    expect(() => loadContents({ contents: [{ ...entry, preview: { image: 'preview/a', youtube: 'x' } }] })).toThrow(
      'contents[0].preview',
    );
    expect(() => loadContents({ contents: [{ ...entry, preview: { youtube: 'short' } }] })).toThrow(
      'contents[0].preview.youtube',
    );
    expect(() => loadContents({ contents: [{ ...entry, preview: { draw: 'Box Stack' } }] })).toThrow('contents[0].preview.draw');
    expect(() => loadContents({ contents: [{ ...entry, open: { url: 'javascript:alert(1)' } }] })).toThrow(
      'contents[0].open.url',
    );
  });

  it('제목은 영어만 쓴다', () => {
    expect(loadPageTitle({ title: 'Hello, World!' })).toBe('Hello, World!');
    expect(() => loadPageTitle({ title: '게임 블로그' })).toThrow('contents.title');
    expect(() => loadPageTitle({})).toThrow('contents.title');
  });
});
