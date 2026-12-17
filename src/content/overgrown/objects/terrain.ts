import { clamp } from '../../../lib/math/math';

/**
 * 어둠 속에 뜬 작은 풀밭 섬의 모양 (docs/content/overgrown.md). GPU와 DOM에 의존하지 않는다.
 * 단위는 게임기 너비 1이다. 섬은 모서리가 둥근 네모라, 모서리 쪽에서 내려다보면 마름모로 보인다.
 */
export const ISLAND = {
  /** 가운데에서 변까지 */
  half: 1.16,
  /** 둥근 네모의 지수 (2면 원, 클수록 네모) */
  square: 3.6,
  /** 흙 두께 */
  depth: 0.26,
} as const;

/** 방향 `angle`에서 섬 가장자리까지의 거리. 가장자리는 조금 들쭉날쭉하다 */
export function islandEdge(angle: number): number {
  const c = Math.abs(Math.cos(angle)) ** ISLAND.square;
  const s = Math.abs(Math.sin(angle)) ** ISLAND.square;
  const rough = Math.sin(angle * 7 + 1.3) * 0.022 + Math.sin(angle * 13 + 4.1) * 0.016 + Math.sin(angle * 29) * 0.008;
  return (ISLAND.half + rough) / (c + s) ** (1 / ISLAND.square);
}

/** 땅 높이. 게임기가 묻힌 가운데가 솟고, 가장자리로 갈수록 내려앉는다 */
export function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const edge = clamp(r / islandEdge(Math.atan2(z, x)), 0, 1);
  const mound = 0.1 * Math.exp(-(x * x) / 0.55 - (z * z) / 0.4);
  const wave = 0.018 * Math.sin(x * 4.1 + 0.6) * Math.cos(z * 3.7 - 0.4) + 0.008 * Math.sin(x * 9.3 + z * 7.1);
  return mound + wave - 0.07 * edge ** 6;
}

/** 섬 위인지. `margin`만큼 안쪽이어야 한다 */
export function onIsland(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x, z) <= islandEdge(Math.atan2(z, x)) - margin;
}
