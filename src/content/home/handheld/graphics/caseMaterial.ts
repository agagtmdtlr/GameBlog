import type { CanvasTexture, ShaderMaterial } from 'three';
import { createPbrMaterial } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { MONITOR } from './deskMonitor';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wearFor, type WearKind } from './wear';

/**
 * 모니터 케이스와 한 벌인 회백색 플라스틱 소품(스피커, 컴퓨터 본체)의 공용 PBR 재질.
 * 방 빛은 모니터와 같은 배율(`MONITOR.roomBoost`)로 받아 남색 그늘에서도 케이스끼리 같은 밝기로 보인다.
 */

/** 공유 방 빛 세기에 모니터와 같은 배율을 곱한 값 */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MONITOR.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

export interface CaseMaterialOptions {
  /** 선형 바탕색. 없으면 `srgb` */
  readonly color?: readonly [number, number, number];
  /** sRGB 바탕색 (16진) */
  readonly srgb?: number;
  readonly surface: number;
  readonly roughness: number;
  readonly emissive?: readonly [number, number, number];
  readonly map?: CanvasTexture;
  readonly bump?: number;
  /** 해진 느낌 묶음 (`wear.ts`). 없으면 표면 무늬로 고른다 */
  readonly wear?: WearKind;
}

export function caseMaterial(options: CaseMaterialOptions): ShaderMaterial {
  return createPbrMaterial({
    baseColor: options.color ? [...options.color] : options.srgb !== undefined ? srgbToLinear(options.srgb) : [0.5, 0.5, 0.5],
    emissive: options.emissive ? [...options.emissive] : [0, 0, 0],
    roughness: options.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: options.surface,
    wear: wearFor(options.surface, options.wear),
    metersPerUnit: 0.09,
    map: options.map ?? null,
    mapBump: options.bump ?? 0,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/** sRGB 16진 색 → 선형 RGB */
export function srgbToLinear(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}
