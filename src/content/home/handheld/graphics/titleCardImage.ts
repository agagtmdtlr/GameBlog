import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';
import { drawTitleCard, loadTitleCardFonts } from '../../../../lib/titleCard';
import { HOME_TITLE_CARD, homeTitleFonts } from '../../titleCardStyle';

/**
 * 메인 페이지 제목 카드 그림 (글과 글꼴은 `titleCardStyle.ts`). 글꼴을 다 불러오면 그리고 `onReady`를 부른다.
 * 그 전에는 투명한 그림이라 아무것도 덮지 않는다. 글꼴은 로딩 화면이 먼저 불러 둔 것을 그대로 쓴다 (`loadTitleCardFonts`가 한 번만 받는다).
 */
export function createTitleCardImage(title: string, onReady: () => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  void loadTitleCardFonts(homeTitleFonts()).then(() => {
    drawTitleCard(canvas, { title, titleUppercase: HOME_TITLE_CARD.titleUppercase, subtitle: HOME_TITLE_CARD.subtitle, titleFont: HOME_TITLE_CARD.titleFont, subtitleFont: HOME_TITLE_CARD.subtitleFont });
    texture.needsUpdate = true;
    onReady();
  });
  return texture;
}
