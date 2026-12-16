import { float, fract, mix, normalLocal, positionGeometry, screenCoordinate, sin, smoothstep, step, time, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { emitSrgb, fbm3, srgbToLinear } from '../../../lib/shading/node';
import { facing, rim } from './common';

type V3 = Node<'vec3'>;

/**
 * Quicksand Glow (흐르는 모래): 어두운 남색 몸 가장자리 안쪽을 노랑~주황으로 채우고,
 * 시간에 따라 흐르는 노이즈가 그 색 띠를 일렁이게 한다.
 */
export function createQuicksandMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const f = rim(1.5);
  const flow = fbm3(positionGeometry.mul(1.8).add(vec3(0, time.mul(0.25), time.mul(0.12))));
  const sand = mix(srgbToLinear(vec3(1, 0.42, 0.05)), srgbToLinear(vec3(1, 0.85, 0.25)), smoothstep(0.3, 0.75, flow));
  const edge = smoothstep(0.08, 0.75, f.add(flow.sub(0.5).mul(0.4)));
  const base = srgbToLinear(vec3(0.05, 0.04, 0.2));
  material.fragmentNode = vec4(mix(base, sand.mul(1.25), edge), 1);
  return material;
}

/**
 * Aurora Edge (오로라): 거의 검은 몸의 가장자리가 보는 각에 따라 파랑 → 보라 → 분홍으로 변하며 빛난다 (코사인 팔레트).
 */
export function createAuroraMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const f = rim(1.8);
  // 파랑 → 보라 → 분홍: 가장자리로 갈수록, 시간에 따라 천천히 돈다
  const t = smoothstep(0.2, 1, f).add(time.mul(0.15).sin().mul(0.12)).clamp(0, 1);
  const blue: V3 = vec3(0.15, 0.45, 1);
  const violet: V3 = vec3(0.55, 0.3, 1);
  const pink: V3 = vec3(1, 0.4, 0.8);
  const palette: V3 = mix(mix(blue, violet, smoothstep(0, 0.5, t)), pink, smoothstep(0.5, 1, t));
  const glow = smoothstep(0.15, 1, f);
  material.fragmentNode = vec4(mix(srgbToLinear(vec3(0.01, 0.01, 0.04)), srgbToLinear(palette).mul(1.15), glow), 1);
  return material;
}

/**
 * Sunset Neon (석양 네온): 몸 좌표의 높이로 위 노랑·아래 주황을 선명한 경계로 나누고, 안쪽 테두리를 밝은 흰빛으로 둔다.
 * 경계는 옆으로 갈수록 살짝 휜다.
 */
export function createSunsetMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const horizon = float(-0.12).sub(normalLocal.x.mul(normalLocal.x).mul(0.12));
  const t = smoothstep(horizon.sub(0.025), horizon.add(0.025), positionGeometry.y);
  const body = mix(srgbToLinear(vec3(1, 0.5, 0.04)), srgbToLinear(vec3(1, 0.88, 0.3)), t);
  const border = rim(3.2).mul(0.7);
  material.fragmentNode = vec4(mix(body.mul(0.95), srgbToLinear(vec3(1, 1, 0.85)), border), 1);
  return material;
}

/**
 * Cathode Tube (음극선관): 연두 한 색에, 화면 픽셀 기준 가로 줄(주사선)과 굵은 낟알을 얹고 형광체 밝기를 흔든다.
 * 윤곽을 계단처럼 깎는 것은 아직 안 했다 (docs/plans/materialStyles.md).
 */
export function createCathodeMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const scan = mix(float(0.35), float(1), step(0.4, fract(screenCoordinate.y.div(5))));
  const grain = mix(float(0.85), float(1), step(0.25, fract(screenCoordinate.x.div(3))));
  const flicker = sin(time.mul(41)).mul(0.04).add(0.96);
  const lit = facing().mul(0.45).add(0.55);
  const phosphor = mix(srgbToLinear(vec3(0.3, 0.95, 0.1)), srgbToLinear(vec3(0.75, 1, 0.45)), rim(2.5).mul(0.7));
  material.fragmentNode = vec4(phosphor.mul(scan).mul(grain).mul(lit).mul(flicker).mul(1.15), 1);
  return material;
}

/** 눈과 같은 단색 자체 발광 (sRGB) */
export function createGlowColorMaterial(srgb: readonly [number, number, number]): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.fragmentNode = emitSrgb(vec3(...srgb));
  return material;
}

