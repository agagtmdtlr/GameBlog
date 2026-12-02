import fragment from './lensDistortion.frag?raw';
import { bindPassIO, createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { LensDistortionValues } from './params';

export { LENS_DISTORTION_PARAMS, lensSourceScale, type LensDistortionValues } from './params';

/** 렌즈 왜곡 모듈: 가장자리 배럴 왜곡과 색 번짐. 화면을 휘므로(`warps`) 깊이를 읽는 모듈보다 뒤에 둔다. */
export function createLensDistortion(values: LensDistortionValues): ScreenPass {
  const quad = new FullscreenQuad(createPassMaterial('linear', fragment, { uEdge: { value: 0 }, uChroma: { value: 0 } }));
  return {
    name: 'lensDistortion',
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      if (!io) return;
      const material = quad.material;
      bindPassIO(material, ctx, io);
      material.uniforms.uEdge.value = values.edge;
      material.uniforms.uChroma.value = values.chroma;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
