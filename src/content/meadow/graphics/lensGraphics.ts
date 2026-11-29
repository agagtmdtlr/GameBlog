import lensFrag from '../shaders/lens.frag?raw';
import type { PostProcess } from '../../../engine/render/graphics';
import { CAMCORDER } from '../objects/camcorder';

/** 캠코더 렌즈 왜곡 후처리 (`shaders/lens.frag`). 세기는 `CAMCORDER.lens`다. */
export function createLensPostProcess(): PostProcess {
  return {
    fragmentShader: lensFrag,
    uniforms: {
      uEdge: { value: CAMCORDER.lens.edge },
      uChroma: { value: CAMCORDER.lens.chroma },
    },
  };
}
