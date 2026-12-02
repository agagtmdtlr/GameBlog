import { DataTexture, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4 } from 'three';
import fragment from './wetLens.frag?raw';
import { bindPassIO, createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import { WET_LENS_NOISE, wetLensNoiseData, type WetLensValues } from './params';

export { WET_LENS_NOISE, WET_LENS_PARAMS, wetLensNoiseData, type WetLensValues } from './params';

/** 젖은 렌즈 모듈. 빗방울은 `setTime`의 시각을 따라간다 (씬 시간이면 일시 정지할 때 멈춘다). */
export interface WetLensPass extends ScreenPass {
  setTime(seconds: number): void;
}

/** 빗방울 셰이더가 읽는 RGBA 노이즈 텍스처. 되풀이되고, 칸 사이를 부드럽게 잇는다. */
function createNoiseTexture(): DataTexture {
  const { size } = WET_LENS_NOISE;
  const texture = new DataTexture(wetLensNoiseData(), size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.colorSpace = NoColorSpace;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 젖은 렌즈 모듈: 방울 밖 장면은 흐리고(입력 밉맵), 렌즈 유리에 빗방울이 맺혀 방울 속은 또렷하게 비친다.
 * 방울이 비껴 읽으므로 `warps`이고, 흐림 때문에 `needsMipmaps`다.
 */
export function createWetLens(values: WetLensValues): WetLensPass {
  const noise = createNoiseTexture();
  const quad = new FullscreenQuad(
    createPassMaterial('linear', fragment, {
      uNoise: { value: noise },
      uTime: { value: 0 },
      uBead: { value: new Vector4() },
      uBeadLayers: { value: 0 },
    }),
  );
  let time = 0;
  return {
    name: 'wetLens',
    kind: 'linear',
    warps: true,
    needsMipmaps: true,
    get enabled() {
      return values.enabled;
    },
    setTime(seconds) {
      time = seconds;
    },
    render(ctx, io) {
      if (!io) return;
      const material = quad.material;
      const u = material.uniforms;
      bindPassIO(material, ctx, io);
      u.uTime.value = time;
      (u.uBead.value as Vector4).set(values.blur, values.density, values.chance, values.refraction);
      u.uBeadLayers.value = values.layers;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
      noise.dispose();
    },
  };
}
