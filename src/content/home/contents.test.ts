import { describe, expect, it } from 'vitest';
import { CONTENT_IDS } from '..';
import { assetEntryOf } from '../../lib/assets/assetUrl';
import { loadContents, loadPageTitle } from '../../lib/linkMap';
import contentsData from './contents.json';
import { DRAWN_PREVIEW_NAMES } from './drawnPreviews';

describe('메인 페이지의 링크 지도 (contents.json)', () => {
  const contents = loadContents(contentsData);

  it('모양이 맞고 제목이 있다', () => {
    expect(contents.length).toBeGreaterThan(0);
    expect(loadPageTitle(contentsData)).toMatch(/\S/);
  });

  it('콘텐츠로 들어가는 링크는 등록된 콘텐츠를 가리키고, 미리 보기는 리소스 목록에 있는 알맞은 종류다', () => {
    for (const content of contents) {
      if (content.open.kind === 'content') expect(CONTENT_IDS, content.title).toContain(content.open.contentId);
      if (content.preview.kind === 'draw') expect(DRAWN_PREVIEW_NAMES, content.title).toContain(content.preview.name);
      else if (content.preview.kind !== 'youtube') {
        const entry = assetEntryOf(content.preview.asset);
        expect(entry, `${content.title}: ${content.preview.asset}`).toBeDefined();
        expect(entry?.kind, content.title).toBe(content.preview.kind === 'image' ? 'texture' : 'video');
      }
    }
  });
});
