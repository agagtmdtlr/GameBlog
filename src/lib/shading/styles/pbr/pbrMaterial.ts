import { FrontSide, GLSL3, Matrix4, ShaderMaterial, Vector3, type Side, type Texture } from 'three';
import type { PbrLook } from '../../materialPresets';
import { resolveShading } from '../../chunks';
import { floatUniform, vec3Uniform, type FloatInput, type SharedUniform, type Vec3Input } from '../../uniforms';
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
  surface: -1,
  metersPerUnit: 1,
  opacity: 1,
  envIntensity: 0,
  envMaxLod: 8,
  mapBump: 0,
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
  /**
   * 표면 무늬 번호 (`SURFACE_KINDS`, 공용 조각 shading/surface). 고르면 무늬가 밝기·요철·거칠기·금속성을 정하고
   * `roughness`·`metallic`은 쓰지 않는다. 기본 -1(무늬 없음)
   */
  surface?: number;
  /** 월드 단위 1이 몇 미터인지. 표면 무늬의 크기와 요철 높이를 맞춘다. 기본 1 */
  metersPerUnit?: number;
  /** 1보다 작으면 반투명하다 (유리·아크릴: 반사는 그대로, 퍼지는 빛만 이만큼 덮음, 비스듬히 볼수록 불투명). 기본 1 */
  opacity?: number;
  /**
   * 환경 큐브 맵 (선형 RGB, 밉맵 있음. `createRoomEnvironment`). 공유 uniform으로 넘기면 맵을 나중에 만들어 넣어도 된다.
   * `envIntensity`가 0보다 크면 반구 앰비언트(`skyColor`·`groundColor`·`up`) 대신 이 맵의 빛으로 비춘다.
   */
  envMap?: Texture | SharedUniform<Texture | null>;
  /** 환경 빛 세기. 기본 0(환경 맵을 쓰지 않음) */
  envIntensity?: FloatInput;
  /** 환경 맵의 가장 흐린 밉 단계 (보통 log2(면 크기)). 기본 8 */
  envMaxLod?: FloatInput;
  /**
   * 바탕 그림 (sRGB 텍스처, 예: 캔버스 그림). 바탕색에 곱한다. 메시의 `uv`를 쓴다.
   * 표면 무늬(`surface`)와 함께 쓰면 무늬의 밝기도 곱해진다.
   */
  map?: Texture | null;
  /** 바탕 그림의 밝기를 요철로 쓰는 높이 (미터, 예: 나무 결 0.0004). 기본 0(요철 없음) */
  mapBump?: number;
  /**
   * 직사광을 가리는 그림 (창 틈새·나뭇잎 사이로 드는 빛 같은 무늬). 빨강 값(0 가림 ~ 1 다 받음)을 직사광에 곱한다.
   * `matrix`는 월드 자리를 그림 자리(xy 0~1)로 옮기는 행렬이고, 그 밖은 가려진다. 기본 없음(가리지 않음)
   */
  lightMask?: LightMask;
  side?: Side;
}

/** 직사광을 가리는 그림과 그 자리를 정하는 행렬 (`PbrOptions.lightMask`). 행렬은 그 객체를 함께 참조한다. */
export interface LightMask {
  readonly texture: Texture;
  readonly matrix: Matrix4;
}

/** 공용 PBR 재질. 색은 선형 RGB로 받고, 셰이더 안에서 ACES 톤 매핑과 sRGB 변환을 한다. */
export function createPbrMaterial(options: PbrOptions): ShaderMaterial {
  const d = PBR_DEFAULTS;
  const opacity = options.opacity ?? d.opacity;
  return new ShaderMaterial({
    transparent: opacity < 1,
    // 반투명하면 셰이더가 미리 곱한 알파로 내서 반사가 흐려지지 않는다.
    premultipliedAlpha: opacity < 1,
    depthWrite: opacity >= 1,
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
      uSurface: floatUniform(options.surface ?? d.surface),
      uMetersPerUnit: floatUniform(options.metersPerUnit ?? d.metersPerUnit),
      uOpacity: floatUniform(opacity),
      uEnvMap: options.envMap && 'value' in options.envMap ? options.envMap : { value: options.envMap ?? null },
      uEnvIntensity: floatUniform(options.envIntensity ?? d.envIntensity),
      uEnvMaxLod: floatUniform(options.envMaxLod ?? d.envMaxLod),
      uMap: { value: options.map ?? null },
      uHasMap: { value: options.map ? 1 : 0 },
      uMapBump: { value: options.mapBump ?? d.mapBump },
      uLightMask: { value: options.lightMask?.texture ?? null },
      uLightMaskMatrix: { value: options.lightMask?.matrix ?? new Matrix4() },
      uHasLightMask: { value: options.lightMask ? 1 : 0 },
    },
  });
}

/** 재질 슬롯 하나 (편집기의 재질 바꾸기, 결정 C6): 프리셋의 보이는 값을 넣거나 처음 재질로 되돌린다 */
export interface PbrLookSlot {
  /** 프리셋 값을 넣는다. `null`이면 처음 재질(만든 때의 uniform)로 되돌린다 */
  apply(look: PbrLook | null): void;
}

const LOOK_UNIFORMS = ['uBaseColor', 'uRoughness', 'uMetallic', 'uSurface'] as const;

/**
 * PBR 재질들의 보이는 값(바탕색·거칠기·금속성·표면 무늬)을 바꾸는 슬롯. 처음 uniform 객체를 기억해 두었다가 되돌린다
 * (튜닝·공유 uniform에 이어진 값이면 그 이음도 되살아난다). 프리셋은 새 uniform을 달아 다른 재질·튜닝 값을 건드리지 않는다.
 * uniform만 바꾸므로 셰이더를 다시 만들지 않고 다음 프레임에 보인다. 바탕 그림(`map`)·빛 무늬·환경 맵은 그대로다
 * (그림이 있으면 바탕색이 그림에 곱해진다).
 */
export function pbrLookSlot(...materials: ShaderMaterial[]): PbrLookSlot {
  const originals = materials.map((material) => LOOK_UNIFORMS.map((name) => material.uniforms[name]));
  return {
    apply(look) {
      materials.forEach((material, i) => {
        const u = material.uniforms;
        if (!look) {
          LOOK_UNIFORMS.forEach((name, j) => (u[name] = originals[i][j]));
        } else {
          u.uBaseColor = { value: new Vector3(...look.baseColor) };
          u.uRoughness = { value: look.roughness };
          u.uMetallic = { value: look.metallic };
          u.uSurface = { value: look.surface };
        }
        material.uniformsNeedUpdate = true;
      });
    },
  };
}
