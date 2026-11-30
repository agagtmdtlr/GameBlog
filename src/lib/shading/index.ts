/**
 * 공용 셰이더 엔진. 게임·씬마다 셰이더를 따로 만들지 않고 여기 있는 스타일과 조각을 먼저 쓴다.
 * 새 스타일이 필요하면 `styles/<이름>/`에 더하고 `SHADING_STYLES`에 올린다 (docs/rules/shading.md).
 */
import { OUTLINE_FRAGMENT_SHADER, OUTLINE_VERTEX_SHADER } from './styles/outline/outlineMaterial';
import { PBR_FRAGMENT_SHADER, PBR_VERTEX_SHADER } from './styles/pbr/pbrMaterial';
import { TOON_FRAGMENT_SHADER, TOON_VERTEX_SHADER } from './styles/toon/toonMaterial';

export { resolveShading, SHADING_CHUNKS, type ShadingChunk } from './chunks';

/** 공용 조각 shading/surface의 재질 번호 (`surfacePattern`의 kind) */
export const SURFACE_KINDS = {
  plain: 0,
  wood: 1,
  planks: 2,
  paper: 3,
  metal: 4,
  plaster: 5,
  fabric: 6,
  stone: 7,
  foliage: 8,
  grass: 9,
  glass: 10,
  clay: 11,
  bark: 12,
  plastic: 13,
  glossyPlastic: 14,
} as const;

export type SurfaceKind = keyof typeof SURFACE_KINDS;
export * from './uniforms';
export { createToonMaterial, TOON_DEFAULTS, type ToonOptions } from './styles/toon/toonMaterial';
export { createOutlineMaterial, type OutlineOptions } from './styles/outline/outlineMaterial';
export { createPbrMaterial, PBR_DEFAULTS, type LightMask, type PbrOptions } from './styles/pbr/pbrMaterial';
export { createRoomEnvironment, createSceneEnvironment, type EnvironmentMap } from './environment';

export interface ShadingStyle {
  /** 무엇을 그리는 스타일인지 */
  readonly description: string;
  /** 공용 조각을 푼 GLSL 3.00 ES 원문 (three.js `ShaderMaterial`용) */
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

/** 공용 스타일 목록. 스타일마다 `create<이름>Material` 함수가 있다. */
export const SHADING_STYLES = {
  toon: {
    description: '세 단계 툰 음영 + 빛 쪽 밝은 가장자리, 바래기·번쩍임. sRGB 입출력',
    vertexShader: TOON_VERTEX_SHADER,
    fragmentShader: TOON_FRAGMENT_SHADER,
  },
  outline: {
    description: '뒷면 껍데기를 화면 픽셀 두께로 밀어낸 선 그림 테두리',
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
  },
  pbr: {
    description: '금속성·거칠기 Cook-Torrance, 직사광 + 반구 앰비언트. 선형 입력, ACES·sRGB 출력',
    vertexShader: PBR_VERTEX_SHADER,
    fragmentShader: PBR_FRAGMENT_SHADER,
  },
} as const satisfies Record<string, ShadingStyle>;

export type ShadingStyleId = keyof typeof SHADING_STYLES;
