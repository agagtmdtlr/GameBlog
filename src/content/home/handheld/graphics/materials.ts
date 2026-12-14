import { Color, type ShaderMaterial, type Texture } from 'three';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { pbr, type PbrMaterial } from './pbr';
import { DUSK } from './duskRoom';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wearFor } from './wear';

/** 모든 파츠가 함께 쓰는 빛 방향 (월드 공간, 해 질 녘 왼쪽 창에서 낮게 들어온다). 그림자를 만드는 빛도 이 방향이다. */
export const LIGHT_DIRECTION = DUSK.sunDirection;

/**
 * 모든 파츠가 함께 쓰는 환경 큐브 맵 (공유 uniform). 렌더러가 생긴 뒤 `handheldView`가 노을 지는 방 맵을 그려 넣는다.
 * 넣기 전(세기 0)에는 공용 PBR의 하늘·땅 반구 앰비언트로 비춘다.
 */
export const ENVIRONMENT = {
  map: { value: null as Texture | null },
  maxLod: { value: 8 },
  intensity: { value: 0 },
};

/** 환경 맵을 넣었을 때의 빛 세기 (2026-12-13 사용자 요청으로 0.8에서 줄였다: 방 빛은 바탕만, 주인공 빛은 모니터 화면) */
export const ENVIRONMENT_INTENSITY = 0.25;

/** 월드 단위 1(몸체 너비)이 실제 몇 미터인지. 표면 결의 크기를 실제 기기(너비 9cm)에 맞춘다. */
const METERS_PER_UNIT = 0.09;

/**
 * 플라스틱 마감 (공용 PBR의 표면 무늬):
 * - `rough`: 케이스처럼 고운 오돌토돌한 결이 있는 무광 플라스틱 (`SURFACE_KINDS.plastic`)
 * - `glossy`: 버튼처럼 매끈하게 빛나는 사출 플라스틱 (`SURFACE_KINDS.glossyPlastic`)
 * - `lens`: 화면을 덮는 반투명한 아크릴 (`SURFACE_KINDS.glass`, 정면에서 비치고 비스듬히 볼수록 반사)
 * - `flat`: 무늬 없이 `roughness`만 쓰는 작은 장식
 */
export type Finish = 'rough' | 'glossy' | 'lens' | 'flat';

export interface PlasticOptions {
  /** sRGB 색 (예: 0xd4d0c6) */
  readonly color: number;
  readonly finish?: Finish;
  /** `flat` 마감의 거칠기 */
  readonly roughness?: number;
  /** 스스로 내는 빛 sRGB 색과 세기 */
  readonly glow?: { readonly color: number; readonly strength: number };
}

const linear = (hex: number): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

const SURFACE: Record<Finish, number> = {
  rough: SURFACE_KINDS.plastic,
  glossy: SURFACE_KINDS.glossyPlastic,
  lens: SURFACE_KINDS.glass,
  flat: -1,
};

/** 게임기 플라스틱 재질. 공용 PBR 스타일(`lib/shading`)을 쓴다. */
export function plastic(options: PlasticOptions): PbrMaterial {
  const finish = options.finish ?? 'flat';
  const glow = options.glow ? linear(options.glow.color).map((v) => v * options.glow!.strength) : [0, 0, 0];
  return pbr({
    baseColor: linear(options.color),
    roughness: options.roughness ?? 0.5,
    metallic: 0,
    emissive: glow as [number, number, number],
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    exposure: 1,
    surface: SURFACE[finish],
    wear: wearFor(SURFACE[finish]),
    metersPerUnit: METERS_PER_UNIT,
    opacity: finish === 'lens' ? 0.16 : 1,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/**
 * 디퍼드 조명 패스가 빛 값을 읽는 재질 (`?deferred`, docs/lib/deferred.md). 파츠가 함께 쓰는 빛(해 질 녘 직사광, 방 환경 맵,
 * 창 모양 빛 가림 그림, 모니터·천장 등 화면 빛, 햇빛 그림자)을 그대로 넣는다. 빛 값이 이것과 같은 파츠만 디퍼드로 그린다.
 */
export function deferredLighting(): ShaderMaterial {
  return createPbrMaterial({
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    exposure: 1,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/** 파츠 색 (sRGB). `well`은 버튼 둘레 접시와 구멍 벽, `slot`은 구멍 밑바닥(버튼 아래 고무판) */
export const COLORS = {
  body: 0xd4d0c6,
  well: 0xc2bdb1,
  groove: 0xa9a397,
  bezel: 0x666978,
  lens: 0x1c2228,
  stripeTop: 0xe2552f,
  stripeBottom: 0xf2a65a,
  dpad: 0x2c2d33,
  dimple: 0x1d1e22,
  faceButton: 0xb8355f,
  pill: 0x8e8d95,
  slot: 0x4f4a42,
  led: 0xe8322a,
} as const;
