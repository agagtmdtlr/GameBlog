import colorGlsl from './chunks/color.glsl?raw';
import toonGlsl from './chunks/toon.glsl?raw';
import instancingGlsl from './chunks/instancing.glsl?raw';

/**
 * 공용 GLSL 조각. 셰이더 원문에 `#include <shading/<이름>>` 줄을 쓰고 `resolveShading`으로 풀어 쓴다.
 * 조각은 함수만 담고 uniform·속성을 선언하지 않는다 (`instancing`은 three.js가 선언하는 것만 읽는다).
 */
export const SHADING_CHUNKS = {
  /** `acesFilm`, `linearToSrgb`, `srgbToLinear` */
  color: colorGlsl,
  /** `toonShade`(세 단계 음영), `toonRim`(밝은 가장자리 띠) */
  toon: toonGlsl,
  /** `shadingModelMatrix`, `shadingInstanceColor` (three.js `ShaderMaterial` 정점 셰이더 전용) */
  instancing: instancingGlsl,
} as const;

export type ShadingChunk = keyof typeof SHADING_CHUNKS;

const INCLUDE = /^[ \t]*#include +<shading\/([\w-]+)>[ \t]*$/gm;

/**
 * `#include <shading/<이름>>` 줄을 공용 조각으로 바꾼다. 같은 조각은 처음 한 번만 넣는다.
 * 모르는 이름이면 예외를 던진다. `#include` 줄은 `precision` 선언 뒤에 둔다 (RawShaderMaterial).
 */
export function resolveShading(source: string): string {
  const seen = new Set<string>();
  return source.replace(INCLUDE, (_, name: string) => {
    if (!(name in SHADING_CHUNKS)) {
      throw new Error(`모르는 공용 셰이더 조각: shading/${name} (있는 것: ${Object.keys(SHADING_CHUNKS).join(', ')})`);
    }
    if (seen.has(name)) return '';
    seen.add(name);
    return SHADING_CHUNKS[name as ShadingChunk];
  });
}
