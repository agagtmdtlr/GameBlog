import { Color, type ShaderMaterial, Vector3 } from 'three';
import { createPbrMaterial } from '../../../lib/shading';

/** 모든 파츠가 함께 쓰는 빛 방향 (월드 공간, 왼쪽 위 앞에서 비춘다). 그림자를 만드는 빛도 이 방향이다. */
export const LIGHT_DIRECTION = new Vector3(-0.45, 0.85, 0.75).normalize();

export interface PlasticOptions {
  /** sRGB 색 (예: 0xd4d0c6) */
  readonly color: number;
  readonly roughness?: number;
  /** 스스로 내는 빛 sRGB 색과 세기 */
  readonly glow?: { readonly color: number; readonly strength: number };
}

const linear = (hex: number): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** 게임기 플라스틱 재질. 공용 PBR 스타일(`lib/shading`)을 쓴다. */
export function plastic(options: PlasticOptions): ShaderMaterial {
  const glow = options.glow ? linear(options.glow.color).map((v) => v * options.glow!.strength) : [0, 0, 0];
  return createPbrMaterial({
    baseColor: linear(options.color),
    roughness: options.roughness ?? 0.5,
    metallic: 0,
    emissive: glow as [number, number, number],
    lightDir: LIGHT_DIRECTION,
    lightColor: [1.25, 1.22, 1.15],
    skyColor: [0.32, 0.33, 0.37],
    groundColor: [0.16, 0.14, 0.12],
    exposure: 1,
  });
}

/** 파츠 색 (sRGB) */
export const COLORS = {
  body: 0xd4d0c6,
  well: 0xc2bdb1,
  groove: 0xa9a397,
  bezel: 0x666978,
  stripeTop: 0xe2552f,
  stripeBottom: 0xf2a65a,
  dpad: 0x2c2d33,
  dimple: 0x1d1e22,
  faceButton: 0xb8355f,
  pill: 0x8e8d95,
  slot: 0x4f4a42,
  led: 0xe8322a,
} as const;
