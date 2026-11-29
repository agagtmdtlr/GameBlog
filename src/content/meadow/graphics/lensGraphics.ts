import { DataTexture, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import lensFrag from '../shaders/lens.frag?raw';
import type { PostProcess } from '../../../engine/render/graphics';
import { CAMCORDER, lensNoiseData } from '../objects/camcorder';

/** 빗방울 셰이더가 읽는 RGBA 노이즈 텍스처. 되풀이되고, 칸 사이를 부드럽게 잇는다. */
function createNoiseTexture(): DataTexture {
  const { size } = CAMCORDER.drops.noise;
  const texture = new DataTexture(lensNoiseData(), size, size, RGBAFormat, UnsignedByteType);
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
 * 캠코더 렌즈 후처리 (`shaders/lens.frag`): 가장자리 배럴 왜곡과 색 번짐, 젖은 렌즈의 흐림, 렌즈 유리에 맺히는 빗방울.
 * 세기는 `CAMCORDER.lens`, `CAMCORDER.drops`다. 방울 밖 장면을 흐리게 읽으려고 밉맵을 쓴다. 빗방울은 씬 시간을 따라가 일시 정지하면 멈춘다.
 */
export class LensPostProcess implements PostProcess {
  readonly fragmentShader = lensFrag;
  readonly mipmaps = true;
  readonly uniforms;

  constructor() {
    const { lens, drops } = CAMCORDER;
    this.uniforms = {
      uTime: { value: 0 },
      uEdge: { value: lens.edge },
      uChroma: { value: lens.chroma },
      uNoise: { value: createNoiseTexture() },
      // 맺힌 방울: 흐림, 격자 밀도, 켜질 확률 기울기, 굴절
      uBead: { value: [drops.blur, drops.density, drops.chance, drops.refraction] },
      uBeadLayers: { value: drops.layers },
    };
  }

  dispose(): void {
    this.uniforms.uNoise.value.dispose();
  }

  /** 빗방울이 따라가는 시각 (씬 시간, 초) */
  setTime(time: number): void {
    const u = this.uniforms;
    u.uTime.value = time;
    // 튜닝 값(`tuning.ts`의 lens)은 편집기에서 바꾸면 다음 프레임에 보인다.
    const { lens, drops } = CAMCORDER;
    u.uEdge.value = lens.edge;
    u.uChroma.value = lens.chroma;
    u.uBead.value = [drops.blur, drops.density, drops.chance, drops.refraction];
    u.uBeadLayers.value = drops.layers;
  }
}
