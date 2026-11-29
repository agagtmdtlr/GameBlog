import { FrontSide, GLSL3, ShaderMaterial, type Side } from 'three';
import { resolveShading } from '../../chunks';
import { floatUniform, vec3Uniform, type FloatInput, type Vec3Input } from '../../uniforms';
import pbrVert from './pbr.vert?raw';
import pbrFrag from './pbr.frag?raw';

export const PBR_VERTEX_SHADER: string = resolveShading(pbrVert);
export const PBR_FRAGMENT_SHADER: string = resolveShading(pbrFrag);

export const PBR_DEFAULTS = {
  baseColor: [0.8, 0.8, 0.8] as const,
  metallic: 0,
  roughness: 0.5,
  emissive: [0, 0, 0] as const,
  lightColor: [1.6, 1.6, 1.6] as const,
  skyColor: [0.35, 0.4, 0.5] as const,
  groundColor: [0.15, 0.13, 0.1] as const,
  up: [0, 1, 0] as const,
  exposure: 1,
};

export interface PbrOptions {
  /** 바탕색 (선형 RGB). `InstancedMesh`에 `instanceColor`가 있으면 그 색을 쓴다. */
  baseColor?: Vec3Input;
  /** 0 유전체 ~ 1 금속 */
  metallic?: FloatInput;
  /** 0 매끈 ~ 1 거침 (0.04 아래는 0.04로 본다) */
  roughness?: FloatInput;
  /** 스스로 내는 빛 (선형 RGB) */
  emissive?: Vec3Input;
  /** 표면에서 빛 쪽을 가리키는 방향 (월드 공간, 길이는 상관없다) */
  lightDir: Vec3Input;
  /** 직사광 색과 세기 (선형 RGB) */
  lightColor?: Vec3Input;
  /** 위를 보는 면이 받는 앰비언트 (선형 RGB) */
  skyColor?: Vec3Input;
  /** 아래를 보는 면이 받는 앰비언트 (선형 RGB) */
  groundColor?: Vec3Input;
  /** 반구 앰비언트의 위쪽. 행성 위라면 그 자리의 위쪽을 준다. */
  up?: Vec3Input;
  /** 톤 매핑 전에 곱하는 노출 */
  exposure?: FloatInput;
  side?: Side;
}

/** 공용 PBR 재질. 색은 선형 RGB로 받고, 셰이더 안에서 ACES 톤 매핑과 sRGB 변환을 한다. */
export function createPbrMaterial(options: PbrOptions): ShaderMaterial {
  const d = PBR_DEFAULTS;
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: PBR_VERTEX_SHADER,
    fragmentShader: PBR_FRAGMENT_SHADER,
    side: options.side ?? FrontSide,
    uniforms: {
      uBaseColor: vec3Uniform(options.baseColor ?? d.baseColor),
      uMetallic: floatUniform(options.metallic ?? d.metallic),
      uRoughness: floatUniform(options.roughness ?? d.roughness),
      uEmissive: vec3Uniform(options.emissive ?? d.emissive),
      uLightDir: vec3Uniform(options.lightDir),
      uLightColor: vec3Uniform(options.lightColor ?? d.lightColor),
      uSkyColor: vec3Uniform(options.skyColor ?? d.skyColor),
      uGroundColor: vec3Uniform(options.groundColor ?? d.groundColor),
      uUp: vec3Uniform(options.up ?? d.up),
      uExposure: floatUniform(options.exposure ?? d.exposure),
    },
  });
}
