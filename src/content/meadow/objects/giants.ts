import { add, cross, normalize, scale, sub, type Vec3 } from '../../../lib/math/math';
import { MEADOW_CENTER, meadowPoint } from './meadowTerrain';

/**
 * 원경의 거인들. 단순화한 사람 모양(캡슐 마디)의 거인 여럿이 분지 바깥 먼 곳에 불규칙하게 서 있거나 천천히 걸어 다닌다.
 * 안개 너머에서 희미한 실루엣으로만 보이는 것이 의도다 (2026-11-29 사용자 요청).
 * 걷는 거인은 정해진 고리 안을 헤매고, 플레이어에게 너무 다가오지 않는다. 고정 시드로 정하므로 같은 시드면 늘 같다.
 * GPU와 DOM에 의존하지 않는다.
 */
export const GIANTS = {
  count: 7,
  /** 서서 움직이지 않는 거인의 몫 */
  standingShare: 0.3,
  /** 거인이 머무는 고리: 분지 가운데에서의 수평 거리 */
  ring: [200, 300] as const,
  /** 플레이어에게 이보다 가까이 오면 비켜 간다 (수평 거리) */
  keepAway: 140,
  /** 키 범위 */
  height: [55, 95] as const,
  /** 걷는 빠르기 = 키 × 이 값 (단위/초) */
  speedPerHeight: 0.032,
  /** 보폭 = 키 × 이 값 */
  stridePerHeight: 0.5,
  /** 방향을 바꾸는 가장 빠른 각속도 (라디안/초) */
  maxTurn: 0.12,
  seed: 4417,
};

export interface Giant {
  x: number;
  z: number;
  /** 걷는 방향 (수평 각도, 라디안. 0이 +X) */
  heading: number;
  height: number;
  walking: boolean;
  /** 걸음 주기 (라디안). 걸은 거리로 늘어난다. */
  phase: number;
  /** 헤매는 모양을 정하는 고유 값 */
  wander: [number, number, number];
}

/** 캡슐 마디 하나: 두 끝점과 반지름. 머리처럼 두 끝이 같으면 구다. */
export interface GiantSegment {
  a: Vec3;
  b: Vec3;
  radius: number;
}

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 각 차이를 -π~π로 */
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** 처음 자리. 고리를 고르게 나누지 않고 몫마다 크게 흔들어 불규칙하게 놓는다. */
export function createGiants(): Giant[] {
  const r = random(GIANTS.seed);
  const { count, ring, height, standingShare } = GIANTS;
  return Array.from({ length: count }, (_, i) => {
    const angle = ((i + 0.5 + (r() - 0.5) * 0.9) / count) * Math.PI * 2;
    const distance = ring[0] + (ring[1] - ring[0]) * r();
    return {
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      heading: r() * Math.PI * 2,
      height: height[0] + (height[1] - height[0]) * r(),
      walking: r() >= standingShare,
      phase: r() * Math.PI * 2,
      wander: [0.05 + 0.08 * r(), r() * Math.PI * 2, 0.4 + 0.5 * r()],
    };
  });
}

/** 거인 하나를 `dt`초 걷게 한다. 고리를 벗어나거나 플레이어에게 다가가면 방향을 튼다. */
export function stepGiant(giant: Giant, dt: number, time: number, player: Vec3): void {
  if (!giant.walking) return;
  const { ring, keepAway, maxTurn, speedPerHeight, stridePerHeight } = GIANTS;
  const [frequency, offset, amount] = giant.wander;
  // 헤매기: 원하는 방향이 천천히 이리저리 흔들린다.
  let desired = giant.heading + amount * Math.sin(time * frequency + offset);
  const r = Math.hypot(giant.x, giant.z);
  const toCenter = Math.atan2(-giant.z, -giant.x);
  if (r > ring[1]) desired = toCenter;
  else if (r < ring[0]) desired = toCenter + Math.PI;
  const px = giant.x - player[0];
  const pz = giant.z - player[2];
  if (Math.hypot(px, pz) < keepAway) desired = Math.atan2(pz, px);
  const turn = Math.max(-maxTurn * dt, Math.min(maxTurn * dt, wrapAngle(desired - giant.heading)));
  giant.heading = wrapAngle(giant.heading + turn);

  const distance = giant.height * speedPerHeight * dt;
  giant.x += Math.cos(giant.heading) * distance;
  giant.z += Math.sin(giant.heading) * distance;
  // 한 주기(2π)에 두 걸음을 딛는다.
  giant.phase += (Math.PI * distance) / (giant.height * stridePerHeight);
}

/**
 * 거인의 몸을 캡슐 마디로: 몸통, 목, 머리, 두 다리(허벅지·정강이), 두 팔(위팔·아래팔). 땅은 너울 없는 높이다.
 * 걷는 거인은 다리와 팔을 엇갈려 흔들고 몸이 오르내린다. 서 있는 거인은 `time`에 따라 아주 천천히 흔들린다.
 */
export function giantSegments(giant: Giant, time: number): GiantSegment[] {
  const H = giant.height;
  const base = meadowPoint(giant.x, giant.z);
  const up = normalize(sub(base, MEADOW_CENTER));
  const forward = normalize(sub([Math.cos(giant.heading), 0, Math.sin(giant.heading)], scale(up, up[0] * Math.cos(giant.heading) + up[2] * Math.sin(giant.heading))));
  const right = cross(forward, up);
  const at = (f: number, u: number, s: number): Vec3 => add(base, add(scale(forward, f), add(scale(up, u), scale(right, s))));
  /** 다리·팔이 매달린 점에서 앞으로 `angle`만큼 흔든 방향으로 `length` 뻗은 점 */
  const swing = (from: Vec3, angle: number, length: number): Vec3 =>
    add(from, add(scale(forward, Math.sin(angle) * length), scale(up, -Math.cos(angle) * length)));

  const phase = giant.walking ? giant.phase : 0;
  const sway = giant.walking ? 0 : 0.03 * Math.sin(time * 0.3 + giant.wander[1]);
  const bob = giant.walking ? Math.abs(Math.sin(phase)) * 0.015 * H : 0;
  const segments: GiantSegment[] = [];

  const pelvis = at(0, 0.52 * H + bob, 0);
  const chest = at((0.03 + sway) * H, 0.77 * H + bob, 0);
  segments.push({ a: pelvis, b: chest, radius: 0.12 * H });
  const head = at((0.05 + sway * 1.5) * H, 0.92 * H + bob, 0);
  segments.push({ a: chest, b: head, radius: 0.04 * H });
  segments.push({ a: head, b: head, radius: 0.075 * H });

  for (const side of [-1, 1]) {
    const opposite = side > 0 ? 0 : Math.PI;
    const legSwing = giant.walking ? 0.42 * Math.sin(phase + opposite) : 0;
    // 다리가 뒤로 갈 때 무릎이 접힌다.
    const bend = giant.walking ? 0.55 * Math.max(0, Math.sin(phase + opposite - Math.PI / 2)) : 0;
    const hip = at(0, 0.5 * H + bob, side * 0.08 * H);
    const knee = swing(hip, legSwing, 0.25 * H);
    const foot = swing(knee, legSwing - bend, 0.25 * H);
    segments.push({ a: hip, b: knee, radius: 0.06 * H }, { a: knee, b: foot, radius: 0.05 * H });

    const armSwing = giant.walking ? -0.35 * Math.sin(phase + opposite) : 0.04 + sway;
    const shoulder = at(sway * H, 0.8 * H + bob, side * 0.17 * H);
    const elbow = add(swing(shoulder, armSwing, 0.18 * H), scale(right, side * 0.015 * H));
    const hand = swing(elbow, armSwing + 0.25, 0.17 * H);
    segments.push({ a: shoulder, b: elbow, radius: 0.045 * H }, { a: elbow, b: hand, radius: 0.04 * H });
  }
  return segments;
}

/** 원경의 거인 무리. `MeadowWorld`가 고정 단계마다 걷게 한다. */
export class Giants {
  readonly list = createGiants();

  step(dt: number, time: number, player: Vec3): void {
    for (const giant of this.list) stepGiant(giant, dt, time, player);
  }

  /** 모든 거인의 캡슐 마디 */
  segments(time: number): GiantSegment[] {
    return this.list.flatMap((giant) => giantSegments(giant, time));
  }
}
