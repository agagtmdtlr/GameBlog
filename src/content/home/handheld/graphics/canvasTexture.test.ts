import { describe, expect, it } from 'vitest';
import { LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, ClampToEdgeWrapping } from 'three';
import { canvasTexture } from './canvasTexture';
import { paletteAtlas } from './paletteAtlas';

const canvas = {} as HTMLCanvasElement;

describe('canvasTexture', () => {
  it('비우면 sRGB, 밉맵, 가장자리 늘이기 (예전 소품들의 기본과 같다)', () => {
    const t = canvasTexture(canvas);
    expect(t.colorSpace).toBe(SRGBColorSpace);
    expect(t.minFilter).toBe(LinearMipmapLinearFilter);
    expect(t.generateMipmaps).toBe(true);
    expect(t.wrapS).toBe(ClampToEdgeWrapping);
    expect(t.anisotropy).toBe(1);
  });

  it('옵션이 설정 하나씩에 맞는다', () => {
    const pixel = canvasTexture(canvas, { colorSpace: NoColorSpace, pixelated: true, anisotropy: 8 });
    expect(pixel.colorSpace).toBe(NoColorSpace);
    expect([pixel.magFilter, pixel.minFilter, pixel.generateMipmaps, pixel.anisotropy]).toEqual([NearestFilter, NearestFilter, false, 8]);
    const flat = canvasTexture(canvas, { mipmaps: false, repeat: true });
    expect([flat.minFilter, flat.generateMipmaps, flat.wrapS, flat.wrapT]).toEqual([LinearFilter, false, RepeatWrapping, RepeatWrapping]);
  });
});

describe('paletteAtlas', () => {
  it('칸 가운데 uv: 왼쪽 위부터 채우고 위 줄이 v 1 쪽이다', () => {
    const swatch = { color: 0, roughness: 0, metal: 0 };
    const atlas = paletteAtlas({ a: swatch, b: swatch, c: swatch, d: swatch }, 2);
    expect(atlas.uv('a')).toEqual([0.25, 0.75]);
    expect(atlas.uv('b')).toEqual([0.75, 0.75]);
    expect(atlas.uv('c')).toEqual([0.25, 0.25]);
  });
});
