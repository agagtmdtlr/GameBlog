import { describe, expect, it } from 'vitest';
import { CONTENTS, findContent } from '.';

describe('콘텐츠 등록부', () => {
  it('id는 겹치지 않고 주소에 그대로 쓸 수 있는 꼴이다 (?content=<id>)', () => {
    const ids = CONTENTS.map((content) => content.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id, id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('메인 페이지 id(home)는 콘텐츠 id로 쓰지 않는다', () => {
    expect(CONTENTS.map((content) => content.id)).not.toContain('home');
  });

  it('모르는 id는 첫째 콘텐츠로 연다', () => {
    expect(findContent('없는-콘텐츠')).toBe(CONTENTS[0]);
    expect(findContent(CONTENTS[1].id)).toBe(CONTENTS[1]);
  });
});
