import { GLSL3, ShaderMaterial, type Side } from 'three';
import { resolveShading } from '../../chunks';
import { floatUniform, vec2Uniform, vec3Uniform, type FloatInput, type Rgb, type Vec3Input } from '../../uniforms';
import toonVert from './toon.vert?raw';
import toonFrag from './toon.frag?raw';

export const TOON_VERTEX_SHADER: string = resolveShading(toonVert);
export const TOON_FRAGMENT_SHADER: string = resolveShading(toonFrag);

/** 기본 음영: N·L이 0.35 넘으면 밝음, -0.15 넘으면 중간, 아니면 어두움 */
export const TOON_DEFAULTS = {
  shadeEdges: [0.35, -0.15] as const,
  shadeLevels: [1, 0.86, 0.72] as const,
  rim: 0.35,
  paper: [1, 1, 1] as const,
};

export interface ToonOptions {
  /** 바탕색 (sRGB). `InstancedMesh`에 `instanceColor`가 있으면 그 색을 쓴다. */
  color?: Vec3Input;
  /** 표면에서 빛 쪽을 가리키는 단위 방향 (월드 공간) */
  lightDir: Vec3Input;
  /** 음영이 바뀌는 N·L 경계 두 개 (밝음/중간, 중간/어두움) */
  shadeEdges?: readonly [number, number];
  /** 단계마다 바탕색에 곱하는 밝기 (밝음, 중간, 어두움) */
  shadeLevels?: Rgb;
  /** 빛 쪽 가장자리 밝은 띠의 세기 (0이면 없음) */
  rim?: FloatInput;
  /** `fade`가 다가가는 종이색 (sRGB) */
  paper?: Vec3Input;
  /** 0~1. 종이색 쪽으로 바랜다. */
  fade?: FloatInput;
  /** 0~1. 흰빛으로 번쩍인다. */
  flash?: FloatInput;
  side?: Side;
}

/** 공용 툰 재질. 색은 sRGB 값 그대로 받아 그대로 낸다 (톤 매핑 없음). */
export function createToonMaterial(options: ToonOptions): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: TOON_VERTEX_SHADER,
    fragmentShader: TOON_FRAGMENT_SHADER,
    side: options.side,
    uniforms: {
      uColor: vec3Uniform(options.color ?? [1, 1, 1]),
      uLightDir: vec3Uniform(options.lightDir),
      uShadeEdges: vec2Uniform(options.shadeEdges ?? TOON_DEFAULTS.shadeEdges),
      uShadeLevels: vec3Uniform(options.shadeLevels ?? TOON_DEFAULTS.shadeLevels),
      uRim: floatUniform(options.rim ?? TOON_DEFAULTS.rim),
      uPaper: vec3Uniform(options.paper ?? TOON_DEFAULTS.paper),
      uFade: floatUniform(options.fade ?? 0),
      uFlash: floatUniform(options.flash ?? 0),
    },
  });
}
