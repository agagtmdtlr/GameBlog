import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { drawTitleCard, loadTitleCardFonts } from '../../../../lib/titleCard';

/**
 * 메인 페이지 제목 카드 (2026-12-13 사용자 요청: 로파이 영상 표지처럼 씬 위에 블로그 제목과 분위기 부제).
 * 큰 제목은 블로그 제목(`contents.json`의 `title`), 부제는 지금 씬의 때(해 질 녘 방)를 손글씨로 쓴다.
 * 글꼴은 Fraunces(SOFT 100, Black, opsz 144로 굳힘)와 Caveat(SemiBold)를 영문만 남긴 woff2 리소스다 (OFL 1.1, `credits.ts`).
 * 글꼴을 다 불러오면 그리고 `onReady`를 부른다. 그 전에는 투명한 그림이라 아무것도 덮지 않는다.
 */
export const HOME_TITLE_CARD = {
  subtitle: 'golden hour',
  titleFont: 'GameBlog Title',
  subtitleFont: 'GameBlog Hand',
} as const;

export function createTitleCardImage(title: string, onReady: () => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  void loadTitleCardFonts([
    { family: HOME_TITLE_CARD.titleFont, url: assetUrl('fonts/fraunces-soft-black') },
    { family: HOME_TITLE_CARD.subtitleFont, url: assetUrl('fonts/caveat-semibold') },
  ]).then(() => {
    drawTitleCard(canvas, { title, subtitle: HOME_TITLE_CARD.subtitle, titleFont: HOME_TITLE_CARD.titleFont, subtitleFont: HOME_TITLE_CARD.subtitleFont });
    texture.needsUpdate = true;
    onReady();
  });
  return texture;
}
