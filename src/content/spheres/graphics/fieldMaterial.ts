import { type IUniform, Vector2, Vector3, Vector4 } from 'three';
import materialGlsl from '../shaders/material.glsl?raw';
import type { Environment } from '../../../engine/frame';
import { normalize } from '../../../engine/math';
import { resolveShading } from '../../../lib/shading';
import { FIELD_MATERIALS, materialTable } from '../objects/materials';
import { TUNED } from '../tuning';

/** 구·도형 조각 셰이더 원문: 들판 재질 조각(`#include <spheres/material>`)과 공용 조각을 푼다. */
export function fieldFragmentShader(source: string): string {
  if (!materialGlsl.includes(`#define FIELD_MATERIAL_COUNT ${FIELD_MATERIALS.length}`)) {
    throw new Error('material.glsl의 FIELD_MATERIAL_COUNT가 FIELD_MATERIALS 수와 다르다');
  }
  return resolveShading(source.replace('#include <spheres/material>', materialGlsl));
}

/** 재질 조각이 읽는 uniform (빛, 툰, 재질 표) */
export function fieldMaterialUniforms(): Record<string, IUniform> {
  const table = materialTable();
  return {
    uMatBase: { value: table.map((row) => new Vector3(...row.base)) },
    uMatParams: { value: table.map((row) => new Vector4(...row.params)) },
    uPatternScale: { value: 0 },
    uLightDir: { value: new Vector3() },
    uLightColor: { value: new Vector3() },
    uSkyColor: { value: new Vector3() },
    uGroundColor: { value: new Vector3() },
    uToonEdges: { value: new Vector2() },
    uToonLevels: { value: new Vector3() },
    uRim: { value: 0 },
    uRimEdge: { value: 0 },
  };
}

/** 프레임마다 빛과 튜닝 값을 넣는다. */
export function updateFieldMaterialUniforms(u: Record<string, IUniform>, environment: Environment): void {
  u.uLightDir.value.fromArray(normalize(environment.lightDirection));
  u.uLightColor.value.fromArray(environment.lightColor);
  u.uSkyColor.value.fromArray(environment.skyColor);
  u.uGroundColor.value.fromArray(environment.groundColor);
  const look = TUNED.sphere;
  u.uToonEdges.value.fromArray(look.toonEdges);
  u.uToonLevels.value.fromArray(look.toonLevels);
  u.uRim.value = look.rim;
  u.uRimEdge.value = look.rimEdge;
  u.uPatternScale.value = look.patternScale;
}
