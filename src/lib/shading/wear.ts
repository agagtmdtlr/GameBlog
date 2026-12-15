import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { drawWearMap, WEAR_MAP_SIZE } from './wearMap';

export { drawWearMap, WEAR_CHANNELS, WEAR_MAP_SIZE } from './wearMap';

/** 해진 느낌 그림 텍스처 (선형, 반복, 밉맵). 여러 재질이 한 장을 함께 쓴다 */
/** `draw`로 픽셀을 바꿔 끼울 수 있다 (콘텐츠가 저장본을 쓰게: docs/lib/resourceCache.md) */
export function createWearTexture(size = WEAR_MAP_SIZE, seed?: number, draw: (size: number, seed?: number) => Uint8Array = drawWearMap): DataTexture {
  const texture = new DataTexture(draw(size, seed), size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.name = 'wear';
  texture.needsUpdate = true;
  return texture;
}
