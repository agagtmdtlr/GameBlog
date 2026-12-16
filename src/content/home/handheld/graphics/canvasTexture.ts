import { CanvasTexture, LinearFilter, NearestFilter, type NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';

/** 캔버스 그림 설정. 비우면 sRGB 색 그림에 밉맵, 가장자리 늘이기다 (three.js 기본) */
export interface CanvasTextureOptions {
  /** 색 그림은 sRGB(기본). 거칠기·금속성이나 가림처럼 값을 담은 그림은 `NoColorSpace` */
  readonly colorSpace?: typeof SRGBColorSpace | typeof NoColorSpace;
  /** 비스듬히 볼 때 또렷하게 (기본 1) */
  readonly anisotropy?: number;
  /** 칸끼리 섞이지 않게 가장 가까운 픽셀로 읽고 밉맵이 없다 (팔레트 그림, 도트 화면) */
  readonly pixelated?: boolean;
  /** `false`면 밉맵 없이 선형으로만 읽는다 (화면 크기 그대로 쓰거나 자주 다시 그리는 그림) */
  readonly mipmaps?: boolean;
  /** uv 0~1 밖에서 그림을 되풀이한다 */
  readonly repeat?: boolean;
}

/** 캔버스로 그린 그림을 텍스처로 (소품마다 되풀이하던 설정을 한곳에 모았다) */
export function canvasTexture(canvas: HTMLCanvasElement, options: CanvasTextureOptions = {}): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = options.colorSpace ?? SRGBColorSpace;
  if (options.anisotropy !== undefined) texture.anisotropy = options.anisotropy;
  if (options.pixelated) {
    texture.magFilter = texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
  } else if (options.mipmaps === false) {
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
  }
  if (options.repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}
