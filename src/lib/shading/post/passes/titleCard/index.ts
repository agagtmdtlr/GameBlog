import type { Texture } from 'three';
import fragment from './titleCard.frag?raw';
import { bindPassIO, createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import { titleCardRect, type TitleCardValues } from './params';

export { TITLE_CARD_PARAMS, titleCardRect, type TitleCardValues } from './params';

/** 콘텐츠가 먹이는 것: 제목 그림 (sRGB 캔버스 텍스처, 곧은 알파). 그림을 다시 그리면 `needsUpdate`만 켜면 된다 */
export interface TitleCardSource {
  readonly texture: Texture;
  /**
   * 제목을 앞에서 가리는 장면 속 물건의 가림 그림 (화면과 같은 자리, r 1이 가림). 이번 프레임에 그린 것을 돌려준다.
   * `null`이면 가리지 않는다. 체인 앞(메인 패스를 그린 직후)에 콘텐츠가 그려 둔다.
   */
  readonly mask?: () => Texture | null;
}

/**
 * 제목 카드 모듈 (2026-12-13 사용자 요청: 로파이 영상 표지처럼 장면 위에 큰 제목과 손글씨 부제).
 * 콘텐츠가 그린 제목 그림을 화면 위쪽에 덮는다. linear라 뒤에 오는 렌즈 왜곡·필름 룩이 글자에도 걸린다.
 */
export function createTitleCard(values: TitleCardValues, source: TitleCardSource): ScreenPass {
  const quad = new FullscreenQuad(
    createPassMaterial('linear', fragment, {
      uTitle: { value: source.texture },
      uRect: { value: [0, 0, 1, 1] },
      uOpacity: { value: 1 },
      uSceneLight: { value: 0 },
      uMask: { value: null as Texture | null },
      uHasMask: { value: 0 },
    }),
  );
  return {
    name: 'titleCard',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const material = quad.material;
      bindPassIO(material, ctx, io);
      const image = source.texture.image as { width?: number; height?: number } | null;
      const imageAspect = image?.width && image.height ? image.width / image.height : 3;
      material.uniforms.uRect.value = titleCardRect(values, ctx.size.x / ctx.size.y, imageAspect);
      material.uniforms.uOpacity.value = values.opacity;
      material.uniforms.uSceneLight.value = values.sceneLight;
      const mask = source.mask?.() ?? null;
      material.uniforms.uMask.value = mask;
      material.uniforms.uHasMask.value = mask ? 1 : 0;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
