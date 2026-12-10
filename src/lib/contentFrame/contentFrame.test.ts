import { describe, expect, it } from 'vitest';
import { contentHref, contentIdOf, homeHrefOf, isContentUrl, modernizeContentUrl } from '.';

describe('콘텐츠 주소 (?content=<id>)', () => {
  it('콘텐츠 id를 읽는다. 옛 ?scene=도 읽고, 옛 ?game=은 메인 페이지다', () => {
    expect(contentIdOf('?content=meadow')).toBe('meadow');
    expect(contentIdOf('?scene=meadow&edit')).toBe('meadow');
    expect(contentIdOf('?content=sponza&scene=meadow')).toBe('sponza');
    expect(contentIdOf('?game=snake')).toBeNull();
    expect(contentIdOf('')).toBeNull();
  });

  it('콘텐츠를 여는 주소를 만든다', () => {
    expect(contentHref('meadow')).toBe('?content=meadow');
    expect(contentHref('a b')).toBe('?content=a%20b');
    expect(isContentUrl(new URL(`https://x.test/${contentHref('holo')}`))).toBe(true);
    expect(isContentUrl(new URL('https://x.test/?scene=holo'))).toBe(true);
    expect(isContentUrl(new URL('https://x.test/?edit'))).toBe(false);
  });

  it('옛 주소를 새 주소로 바꾼다 (다른 쿼리·순서·값 없는 쿼리·해시는 그대로)', () => {
    expect(modernizeContentUrl('https://x.test/GameBlog/?scene=meadow')).toBe('https://x.test/GameBlog/?content=meadow');
    expect(modernizeContentUrl('https://x.test/?edit&scene=meadow&shader=grass#a')).toBe('https://x.test/?edit&content=meadow&shader=grass#a');
    expect(modernizeContentUrl('https://x.test/?game=snake&edit')).toBe('https://x.test/?edit');
    expect(modernizeContentUrl('https://x.test/?game=snake')).toBe('https://x.test/');
    expect(modernizeContentUrl('https://x.test/?content=sponza&scene=meadow')).toBe('https://x.test/?content=sponza');
  });

  it('새 주소와 메인 페이지 주소는 바꾸지 않는다', () => {
    expect(modernizeContentUrl('https://x.test/?content=meadow&edit')).toBeNull();
    expect(modernizeContentUrl('https://x.test/')).toBeNull();
  });

  it('메인 페이지 주소는 콘텐츠 쿼리만 뺀다', () => {
    expect(homeHrefOf('https://x.test/GameBlog/?content=meadow&edit#a')).toBe('/GameBlog/?edit#a');
    expect(homeHrefOf('https://x.test/?scene=meadow&game=snake')).toBe('/');
  });
});
