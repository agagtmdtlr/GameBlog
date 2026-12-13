import {
  type BufferGeometry,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NoColorSpace,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  type ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPbrMaterial } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';
import { windowLightMask } from './windowLight';

/**
 * 주인공 CRT 모니터 위 미니 아케이드 캐비닛 (2026-12-13 사용자 결정: 모니터 위 고양이 스탠드 대신 올릴 후보 다섯 가지 중 "미니 아케이드 캐비닛").
 * 높이 10cm짜리 장식용 오락기 모형이다. 짙은 남색 몸통 옆면에 노을색 줄무늬 셋, 앞에 기울어진 조작판(빨간 공 조이스틱, 노랑·분홍 버튼),
 * 아래 동전 문의 주황 동전 구멍 둘, 위 간판에 지어낸 게임 이름 "DUSK RUN"이 빛난다. 작은 화면(48 × 36 도트)에서는 노을 아래
 * 도트 사람이 장애물을 뛰어넘으며 달리는 데모가 돌고, 아래 띠에 INSERT COIN이 깜빡인다. 리소스 없음, 실제 상표·게임 없음.
 *
 * 몸통은 웹캠(`deskWebcam.ts`)과 같은 꾀로 팔레트 그림 한 장을 색·거칠기·금속성 그림으로 쓰는 메시 하나이고,
 * 화면·간판·동전 구멍은 캔버스 한 장(`SCREEN`, `MARQUEE`, `COIN` 칸)을 쓰는 빛나는 메시 하나다 (그리기 2번 + 그림자 1번).
 *
 * 단위: 미터로 만들고 그룹이 월드로 줄인다 (월드 1 = 9cm). 그룹 원점은 바닥 가운데, x 오른쪽, y 뒤, z 위. 화면은 −y(앞)를 본다.
 */
export const ARCADE = {
  /** 미터 → 월드 */
  scale: 1 / 0.09,
  /** 몸통 너비 (옆판 사이) */
  width: 0.05,
  /**
   * 옆 윤곽 (y 뒤, z 위, 미터): 앞 아래 → 뒤 아래 → 뒤 위 → 지붕 → 간판 앞 → 화면 위 → 화면 아래 → 조작판 앞 → 조작판 아래 → 앞 몸통.
   * 화면은 위가 뒤로 누운 면, 조작판은 앞으로 내려간 면이다
   */
  profile: [
    [-0.024, 0],
    [0.03, 0],
    [0.03, 0.086],
    [0.004, 0.1],
    [-0.02, 0.1],
    [-0.02, 0.084],
    [-0.012, 0.081],
    [-0.02, 0.052],
    [-0.032, 0.046],
    [-0.032, 0.04],
    [-0.024, 0.038],
  ] as ReadonlyArray<readonly [number, number]>,
  /** 화면 (기운 면 위): 너비·높이, 테두리 판의 너비·높이 */
  screen: { width: 0.036, height: 0.027, bezel: [0.044, 0.0295] as const },
  /** 간판 (앞면 위): 아래·위 높이 */
  marquee: { bottom: 0.0845, top: 0.0995 },
  /** 옆면 줄무늬: 앞 끝 아래 높이들 (아래부터 분홍·주황·노랑), 두께, 뒤로 가며 오르는 높이 */
  stripes: { bottoms: [0.01, 0.016, 0.022], thickness: 0.0035, rise: 0.008 },
  /** 동전 문: 너비, 아래·위 높이. 동전 구멍: 가운데에서 좌우 거리, 높이, 너비·높이 */
  coinDoor: { width: 0.018, bottom: 0.008, top: 0.028 },
  coinSlot: { x: 0.0045, z: 0.023, width: 0.003, height: 0.0045 },
  /** 빛나는 면을 몸통에서 띄운 거리 */
  lift: 0.0004,
  /** 화면 그림이 바뀌는 빠르기 (1초에 몇 장) */
  fps: 10,
  /** 빛나는 면의 밝기 (색 배율, 톤 매핑 안 함) */
  glow: 0.82,
  /** 방 빛(환경 맵)을 더 받는 배율 (웹캠과 같은 꾀) */
  roomBoost: 1.8,
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 4 × 4 칸, 왼쪽 위부터 채운다 */
const PALETTE = {
  body: { color: 0x2b3150, roughness: 0.5, metal: 0 },
  bezel: { color: 0x0d0e12, roughness: 0.3, metal: 0 },
  panel: { color: 0x1e1f26, roughness: 0.45, metal: 0 },
  pink: { color: 0xe0607e, roughness: 0.45, metal: 0 },
  orange: { color: 0xee8743, roughness: 0.45, metal: 0 },
  yellow: { color: 0xf2c14e, roughness: 0.45, metal: 0 },
  red: { color: 0xd8344a, roughness: 0.25, metal: 0 },
  metal: { color: 0xc4c6c8, roughness: 0.3, metal: 1 },
  door: { color: 0x3a3a40, roughness: 0.45, metal: 0.6 },
  black: { color: 0x141416, roughness: 0.6, metal: 0 },
} as const;

export type ArcadeSwatch = keyof typeof PALETTE;
const SWATCHES = Object.keys(PALETTE) as ArcadeSwatch[];
const GRID = 4;

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function arcadeSwatchUv(swatch: ArcadeSwatch): [number, number] {
  const i = SWATCHES.indexOf(swatch);
  return [((i % GRID) + 0.5) / GRID, 1 - (Math.floor(i / GRID) + 0.5) / GRID];
}

function paint<G extends BufferGeometry>(geometry: G, swatch: ArcadeSwatch): G {
  const [u, v] = arcadeSwatchUv(swatch);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return geometry;
}

/** 맨 위 높이 (지붕) */
export const arcadeHeight = (): number => Math.max(...ARCADE.profile.map(([, z]) => z));

/** 바닥이 닿는 앞·뒤 끝 (y) */
export const arcadeFootprint = (): { front: number; back: number; halfWidth: number } => {
  const floor = ARCADE.profile.filter(([, z]) => z === 0).map(([y]) => y);
  return { front: Math.min(...floor), back: Math.max(...floor), halfWidth: ARCADE.width / 2 };
};

/** 윤곽 꼭짓점 (번호는 `ARCADE.profile` 순서) */
const P = (i: number): Vector2 => new Vector2(...ARCADE.profile[i]);

/**
 * 윤곽 평면 (s = y, t = z, 밀어 낸 쪽 e) → 그룹 좌표 (x = e, y = s, z = t). 좌표를 돌려 세우는 회전이라 면 방향이 그대로다
 */
const SIDE_BASIS = new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0));

/**
 * 윤곽 변 하나(꼭짓점 a → b, 윤곽 순서대로)의 가운데와 바깥 방향, 그리고 평면(바깥 +z)을 그 면에 맞추는 x축 회전각.
 * 회전 뒤 평면의 +y(그림 위쪽)는 면을 따라 위·뒤로 간다
 */
function slope(a: Vector2, b: Vector2): { mid: Vector2; normal: Vector2; tilt: number } {
  const d = b.clone().sub(a);
  // 윤곽이 반시계 방향이라 바깥은 진행 방향의 오른쪽이다
  const normal = new Vector2(d.y, -d.x).normalize();
  return { mid: a.clone().add(b).multiplyScalar(0.5), normal, tilt: Math.atan2(-normal.x, normal.y) };
}

/** 옆면 줄무늬 하나 (윤곽 평면의 다각형) */
function stripe(bottom: number): Vector2[] {
  const { thickness, rise } = ARCADE.stripes;
  const front = ARCADE.profile[0][0] + 0.0005;
  const back = ARCADE.profile[1][0] - 0.0005;
  return [new Vector2(front, bottom), new Vector2(back, bottom + rise), new Vector2(back, bottom + rise + thickness), new Vector2(front, bottom + thickness)];
}

/** 옆판 위 납작한 그림 조각: `side` +1이면 오른쪽(+x)을, −1이면 왼쪽을 본다 */
function sidePiece(points: Vector2[], side: 1 | -1, swatch: ArcadeSwatch): BufferGeometry {
  const shape = new Shape(side === 1 ? points : points.map((p) => new Vector2(-p.x, p.y)));
  const geometry = new ShapeGeometry(shape).toNonIndexed();
  geometry.applyMatrix4(SIDE_BASIS);
  if (side === -1) geometry.rotateZ(Math.PI);
  geometry.translate(side * (ARCADE.width / 2 + 0.0002), 0, 0);
  return paint(geometry, swatch);
}

/** 몸통 (옆판·간판 틀·화면 테두리·조작판·조이스틱·버튼·동전 문). 원점은 바닥 가운데 */
export function arcadeGeometry(): BufferGeometry {
  const { width } = ARCADE;
  const parts: BufferGeometry[] = [];

  // 몸통: 옆 윤곽을 너비만큼 밀어 낸다
  const body = new ExtrudeGeometry(new Shape(ARCADE.profile.map(([y, z]) => new Vector2(y, z))), { depth: width, bevelEnabled: false, curveSegments: 1 });
  body.applyMatrix4(SIDE_BASIS);
  body.translate(-width / 2, 0, 0);
  parts.push(paint(body.toNonIndexed(), 'body'));
  body.dispose();

  // 옆면 노을 줄무늬 (양쪽)
  const colors: ArcadeSwatch[] = ['pink', 'orange', 'yellow'];
  for (const side of [1, -1] as const) ARCADE.stripes.bottoms.forEach((b, i) => parts.push(sidePiece(stripe(b), side, colors[i])));

  // 화면 테두리: 기운 화면 면에 붙인 검은 판
  const face = slope(P(6), P(7));
  const [bw, bh] = ARCADE.screen.bezel;
  const bezel = new PlaneGeometry(bw, bh).toNonIndexed();
  bezel.rotateX(face.tilt);
  bezel.translate(0, face.mid.x + face.normal.x * 0.0002, face.mid.y + face.normal.y * 0.0002);
  parts.push(paint(bezel, 'bezel'));

  // 조작판: 앞으로 내려간 면 위의 판과 조이스틱·버튼 (판 좌표에서 만들어 기울인다. 판 좌표 z가 판 바깥)
  const deck = slope(P(7), P(8));
  const panelParts: BufferGeometry[] = [];
  const deckLength = P(8).distanceTo(P(7));
  const plateThickness = 0.0015;
  const plate = new BoxGeometry(width, deckLength, plateThickness).toNonIndexed();
  plate.translate(0, 0, plateThickness / 2);
  panelParts.push(paint(plate, 'panel'));
  const top = plateThickness;
  const cylinder = (radius: number, height: number, x: number, y: number, z: number, swatch: ArcadeSwatch) => {
    const c = new CylinderGeometry(radius, radius, height, 16).toNonIndexed();
    c.rotateX(Math.PI / 2);
    c.translate(x, y, z + height / 2);
    panelParts.push(paint(c, swatch));
  };
  // 조이스틱: 검은 밑판, 은색 막대, 빨간 공
  cylinder(0.004, 0.0008, -0.013, 0, top, 'black');
  cylinder(0.0009, 0.0095, -0.013, 0, top, 'metal');
  const ball = new SphereGeometry(0.0034, 14, 10).toNonIndexed();
  ball.translate(-0.013, 0, top + 0.0105);
  panelParts.push(paint(ball, 'red'));
  // 버튼 둘: 검은 테 위 노랑·분홍
  for (const [x, y, swatch] of [
    [0.004, 0.001, 'yellow'],
    [0.0135, -0.0008, 'pink'],
  ] as const) {
    cylinder(0.0034, 0.0006, x, y, top, 'black');
    cylinder(0.0027, 0.0018, x, y, top, swatch);
  }
  const panel = mergeGeometries(panelParts);
  for (const p of panelParts) p.dispose();
  panel.rotateX(deck.tilt);
  panel.translate(0, deck.mid.x, deck.mid.y);
  parts.push(panel);

  // 동전 문: 앞 몸통 아래의 짙은 쇠판
  const { coinDoor } = ARCADE;
  const doorHeight = coinDoor.top - coinDoor.bottom;
  const door = new BoxGeometry(coinDoor.width, 0.0008, doorHeight).toNonIndexed();
  door.translate(0, ARCADE.profile[0][0] - 0.0004, coinDoor.bottom + doorHeight / 2);
  parts.push(paint(door, 'door'));

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 빛나는 면 (화면·간판·동전 구멍) ----

/** 캔버스 한 장의 칸 (도트): 화면, 간판, 동전 구멍 빛. 위에서부터 쌓는다 */
export const SCREEN = { width: 48, height: 36, top: 0 } as const;
export const MARQUEE = { width: 48, height: 16, top: 36 } as const;
export const COIN = { width: 48, height: 4, top: 52 } as const;
export const ATLAS = { width: 48, height: 56 } as const;

/** 평면 uv(0~1)를 캔버스 칸으로 옮긴다 (칸 가장자리에서 조금 안쪽, 옆 칸이 번지지 않게) */
function toRegion(geometry: BufferGeometry, region: { width: number; height: number; top: number }): BufferGeometry {
  const uv = geometry.attributes.uv;
  const inset = 0.02;
  const u0 = inset / ATLAS.width;
  const u1 = (region.width - inset) / ATLAS.width;
  const v0 = 1 - (region.top + region.height - inset) / ATLAS.height;
  const v1 = 1 - (region.top + inset) / ATLAS.height;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geometry;
}

/** 화면·간판·동전 구멍 판 (한 메시) */
export function glowGeometry(): BufferGeometry {
  const { width, lift, screen, marquee, coinSlot } = ARCADE;
  const parts: BufferGeometry[] = [];

  const face = slope(P(6), P(7));
  const glass = new PlaneGeometry(screen.width, screen.height).toNonIndexed();
  glass.rotateX(face.tilt);
  glass.translate(0, face.mid.x + face.normal.x * lift, face.mid.y + face.normal.y * lift);
  parts.push(toRegion(glass, SCREEN));

  const sign = new PlaneGeometry(width - 0.004, marquee.top - marquee.bottom).toNonIndexed();
  sign.rotateX(Math.PI / 2);
  sign.translate(0, ARCADE.profile[4][0] - lift, (marquee.top + marquee.bottom) / 2);
  parts.push(toRegion(sign, MARQUEE));

  for (const side of [-1, 1]) {
    const slot = new PlaneGeometry(coinSlot.width, coinSlot.height).toNonIndexed();
    slot.rotateX(Math.PI / 2);
    slot.translate(side * coinSlot.x, ARCADE.profile[0][0] - 0.0008 - lift, coinSlot.z);
    parts.push(toRegion(slot, COIN));
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 도트 그림 ----

/** 3 × 5 도트 글꼴 (줄마다 3비트, 위 → 아래) */
const FONT: Record<string, readonly number[]> = {
  D: [6, 5, 5, 5, 6],
  U: [5, 5, 5, 5, 7],
  S: [3, 4, 2, 1, 6],
  K: [5, 5, 6, 5, 5],
  R: [6, 5, 6, 5, 5],
  N: [5, 7, 7, 7, 5],
  I: [7, 2, 2, 2, 7],
  E: [7, 4, 6, 4, 7],
  T: [7, 2, 2, 2, 2],
  C: [3, 4, 4, 4, 3],
  O: [2, 5, 5, 5, 2],
  '0': [7, 5, 5, 5, 7],
  '1': [2, 6, 2, 2, 7],
  '2': [6, 1, 2, 4, 7],
  '3': [6, 1, 2, 1, 6],
  '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 6, 1, 6],
  '6': [3, 4, 7, 5, 7],
  '7': [7, 1, 2, 2, 2],
  '8': [7, 5, 7, 5, 7],
  '9': [7, 5, 7, 1, 6],
  ' ': [0, 0, 0, 0, 0],
};

/** 글자 줄의 너비 (도트, 글자 3 + 사이 1) */
export const textWidth = (text: string): number => text.length * 4 - 1;

type Pixels = Uint32Array;

function text(pixels: Pixels, stride: number, value: string, x: number, y: number, color: number): void {
  [...value].forEach((ch, i) => {
    const rows = FONT[ch] ?? FONT[' '];
    rows.forEach((bits, r) => {
      for (let c = 0; c < 3; c++) if (bits & (4 >> c)) pixels[(y + r) * stride + x + i * 4 + c] = color;
    });
  });
}

/** 달리는 사람 두 장 (4 × 6, '#'가 칠한 칸) */
const RUNNER = [
  [' ## ', ' ## ', '####', ' ## ', ' # #', '#  #'],
  [' ## ', ' ## ', '####', ' ## ', '# # ', ' #  '],
] as const;

/** 데모 장면 값: 땅 높이(줄), 달리는 사람 x, 장애물 간격·빠르기(도트/초), 점프 높이 */
export const DEMO = { ground: 27, runnerX: 9, gap: 34, speed: 18, jump: 8, blink: 1.2 } as const;

/** 장애물 왼쪽 끝 x들 (화면 안팎) */
export function obstacles(t: number): number[] {
  const { gap, speed } = DEMO;
  const span = gap * 2;
  return [0, 1].map((k) => {
    const x = (((k * gap + 60 - t * speed) % span) + span) % span;
    return x - 8;
  });
}

/** 달리는 사람이 뛰어오른 높이 (도트, 0이면 땅): 가장 가까운 장애물을 넘는 포물선 */
export function runnerLift(t: number): number {
  const { runnerX, jump } = DEMO;
  let best = 0;
  for (const x of obstacles(t)) {
    const d = (x + 1.5 - (runnerX + 2)) / 7; // 장애물 가운데가 사람 가운데 앞 7도트 → 뒤 7도트에서 한 번 뛴다
    if (Math.abs(d) < 1) best = Math.max(best, jump * (1 - d * d));
  }
  return Math.round(best);
}

/** INSERT COIN이 보이는지 */
export const coinTextOn = (t: number): boolean => ((t % DEMO.blink) + DEMO.blink) % DEMO.blink < DEMO.blink * 0.6;

/** 화면 그림 (48 × 36, sRGB 0xRRGGBB, 위 줄부터): 시각 `t`(초)만으로 정해진다 */
export function screenFrame(t: number): Pixels {
  const { width: W, height: H } = SCREEN;
  const px = new Uint32Array(W * H);
  const { ground, runnerX, speed } = DEMO;
  const horizon = ground - 4;
  // 하늘: 위 보라 → 분홍 → 주황 띠
  const sky = [0x2a1f4f, 0x3b2560, 0x5a2d6e, 0x8a3a74, 0xc04d6f, 0xe8706a, 0xf59a62];
  for (let y = 0; y <= horizon; y++) {
    const band = sky[Math.min(sky.length - 1, Math.floor((y / (horizon + 1)) * sky.length))];
    for (let x = 0; x < W; x++) px[y * W + x] = band;
  }
  // 별 몇 개 (천천히 반짝)
  for (const [sx, sy, k] of [
    [22, 4, 0],
    [19, 6, 1],
    [27, 2, 2],
    [40, 5, 3],
    [44, 9, 4],
  ]) {
    if (Math.sin(t * 2.1 + k * 1.7) > -0.3) px[sy * W + sx] = 0xfff1d6;
  }
  // 해: 지평선에 걸친 반원, 아래쪽에 가로 틈
  const [cx, cy, r] = [33, horizon, 8];
  for (let y = cy - r; y <= cy; y++) {
    if (y > cy - 4 && (cy - y) % 2 === 1) continue;
    for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 2) px[y * W + x] = y < cy - 4 ? 0xffd166 : 0xffa94d;
  }
  // 먼 언덕 (천천히 흐른다)
  const hillShift = t * speed * 0.25;
  for (let x = 0; x < W; x++) {
    const u = x + hillShift;
    const top = Math.round(horizon - 2 - 2 * Math.sin(u * 0.21) - Math.sin(u * 0.53));
    for (let y = top; y <= horizon; y++) px[y * W + x] = 0x3d2552;
  }
  // 땅: 밝은 선, 흐르는 점선, 짙은 바탕
  for (let y = horizon + 1; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = y === ground + 1 ? 0xf2c14e : 0x1b1630;
  const dash = Math.floor(t * speed) % 6;
  for (let x = 0; x < W; x++) if ((x + dash) % 6 < 2) px[(ground + 3) * W + x] = 0x4a3a66;
  // 장애물 (3 × 4 초록 덩굴)
  for (const ox of obstacles(t).map(Math.round)) {
    for (let y = ground - 3; y <= ground; y++)
      for (let x = ox; x < ox + 3; x++) if (x >= 0 && x < W && !(y === ground - 3 && x !== ox + 1)) px[y * W + x] = 0x5fd38a;
  }
  // 달리는 사람
  const lift = runnerLift(t);
  const frame = RUNNER[lift > 0 ? 0 : Math.floor(t * 8) % 2];
  frame.forEach((row, r) => {
    [...row].forEach((c, k) => {
      const y = ground - 5 + r - lift;
      if (c === '#' && y >= 0) px[y * W + runnerX + k] = 0xfff1d6;
    });
  });
  // 점수 (왼쪽 위)
  text(px, W, String(Math.floor(t * 10) % 10000).padStart(4, '0'), 1, 1, 0xfff1d6);
  // INSERT COIN (아래 띠, 깜빡임)
  if (coinTextOn(t)) text(px, W, 'INSERT COIN', Math.floor((W - textWidth('INSERT COIN')) / 2), H - 6, 0xffd166);
  return px;
}

/** 간판 그림 (48 × 16): 짙은 바탕, 아래 노을 줄 셋, 가운데 지어낸 게임 이름 */
export const MARQUEE_TITLE = 'DUSK RUN';
export function marqueeFrame(): Pixels {
  const { width: W, height: H } = MARQUEE;
  const px = new Uint32Array(W * H).fill(0x1b1630);
  for (const [y, color] of [
    [H - 4, 0xe0607e],
    [H - 3, 0xee8743],
    [H - 2, 0xf2c14e],
  ] as const)
    for (let x = 0; x < W; x++) px[y * W + x] = color;
  for (const [x, y] of [
    [3, 2],
    [9, 9],
    [41, 3],
    [45, 8],
  ])
    px[y * W + x] = 0xfff1d6;
  const x = Math.floor((W - textWidth(MARQUEE_TITLE)) / 2);
  text(px, W, MARQUEE_TITLE, x + 1, 5, 0xe0607e);
  text(px, W, MARQUEE_TITLE, x, 4, 0xffd166);
  return px;
}

function put(ctx: CanvasRenderingContext2D, pixels: Pixels, region: { width: number; height: number; top: number }): void {
  const image = ctx.createImageData(region.width, region.height);
  pixels.forEach((c, i) => {
    image.data[i * 4] = (c >> 16) & 255;
    image.data[i * 4 + 1] = (c >> 8) & 255;
    image.data[i * 4 + 2] = c & 255;
    image.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(image, 0, region.top);
}

// ---- 재질 ----

const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * ARCADE.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function paletteTexture(pixel: (swatch: (typeof PALETTE)[ArcadeSwatch]) => string, colorSpace: typeof SRGBColorSpace | typeof NoColorSpace): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GRID;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    SWATCHES.forEach((name, i) => {
      ctx.fillStyle = pixel(PALETTE[name]);
      ctx.fillRect(i % GRID, Math.floor(i / GRID), 1, 1);
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

function bodyMaterial(): ShaderMaterial {
  return createPbrMaterial({
    baseColor: [1, 1, 1],
    roughness: 1,
    metallic: 1,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    metersPerUnit: 0.09,
    map: paletteTexture((s) => `#${s.color.toString(16).padStart(6, '0')}`, SRGBColorSpace),
    metalRoughMap: paletteTexture((s) => `rgb(0, ${Math.round(s.roughness * 255)}, ${Math.round(s.metal * 255)})`, NoColorSpace),
    wear: wear('plasticGlossy'),
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface DeskArcade {
  readonly group: Group;
}

/** 미니 아케이드 캐비닛 하나. 자리는 부르는 쪽이 정한다 (책상 판 위, 주인공 모니터 몸통 윗면 높이로 들어 올린다. `deskObjects.ts`) */
export function createDeskArcade(): DeskArcade {
  const group = new Group();
  group.name = 'arcade';
  const body = new Group();
  body.scale.setScalar(ARCADE.scale);
  group.add(body);

  const mesh = new Mesh(arcadeGeometry(), bodyMaterial());
  mesh.castShadow = true;
  body.add(mesh);

  // 빛나는 면: 캔버스 한 장에 화면·간판·동전 구멍을 그린다. 간판·동전 구멍은 한 번, 화면은 장이 바뀔 때만 다시 그린다
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.width;
  canvas.height = ATLAS.height;
  const ctx = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  const still = reduceMotion();
  let shown = -1;
  const draw = (t: number) => {
    if (!ctx) return;
    put(ctx, screenFrame(t), SCREEN);
    texture.needsUpdate = true;
  };
  if (ctx) {
    put(ctx, marqueeFrame(), MARQUEE);
    put(ctx, new Uint32Array(COIN.width * COIN.height).fill(0xff9a3c), COIN);
    draw(2.3);
  }
  const material = new MeshBasicMaterial({ map: texture, toneMapped: false });
  material.color.setScalar(ARCADE.glow);
  const glow = new Mesh(glowGeometry(), material);
  body.add(glow);

  // 그리기 직전에 시각으로 화면 장을 정한다 (웹캠 표시등처럼 장면 갱신 고리 없이). 움직임을 줄이면 한 장에 멈춘다.
  if (!still) {
    glow.onBeforeRender = () => {
      const t = performance.now() / 1000;
      const index = Math.floor(t * ARCADE.fps);
      if (index === shown) return;
      shown = index;
      draw(index / ARCADE.fps);
    };
  }

  return { group };
}
