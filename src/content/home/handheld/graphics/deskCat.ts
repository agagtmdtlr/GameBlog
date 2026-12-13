import { type BufferGeometry, CanvasTexture, CatmullRomCurve3, ConeGeometry, Group, Matrix4, Mesh, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from './studentDesk';

/**
 * 주인공 CRT 모니터 위에서 자는 고양이 (2026-12-13 사용자 요청: 모니터 위 장식으로 고른 "잠자는 고양이").
 * 따뜻한 CRT 뒤 몸통 윗면에 식빵 자세로 엎드린 치즈 줄무늬 고양이다. 흰 가슴·앞발·주둥이, 분홍 코·귀 안, 감은 눈.
 * 고개는 보는 쪽(오른쪽 앞)으로 조금 돌렸고, 꼬리는 모니터 오른쪽 옆으로 흘러내려 천천히 흔들린다. 몸은 숨 쉬듯 부풀었다 가라앉는다.
 * 장패드 그림의 지붕 위 고양이(`deskMatArt.ts`)와 짝이다. 리소스 없음, 실제 고양이·캐릭터를 본뜨지 않았다.
 *
 * 그리기를 줄이려고 줄무늬 털 그림 한 장(위쪽 띠에 흰·분홍·짙은 칸)을 재질 하나로 쓰고 부품의 uv를 털 무늬나 칸에 찍는다.
 * 메시는 둘이다: 몸(숨 쉼)과 늘어진 꼬리 끝(흔들림). 동작 줄이기 설정이면 멈춘 자세로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 몸 바닥 가운데(모니터 몸통 윗면에 닿는 곳), x 오른쪽, y 뒤, z 위. 얼굴은 −y(앞)를 본다.
 */
export const CAT = {
  /** 몸통 (식빵): 가운데, 반지름 (약 15 × 23 × 12cm) */
  torso: { center: [0, 0.15, 0.6], radii: [0.86, 1.25, 0.66] },
  /** 엉덩이 양옆 불룩함, 어깨·가슴 */
  hips: { center: [0.42, 0.85, 0.52], radii: [0.52, 0.58, 0.5] },
  chest: { center: [0, -0.8, 0.58], radii: [0.74, 0.6, 0.56] },
  /** 흰 가슴 털, 접어 넣은 흰 앞발 (x는 양옆) */
  bib: { center: [0, -1.12, 0.42], radii: [0.42, 0.28, 0.34] },
  paw: { center: [0.24, -1.33, 0.1], radii: [0.17, 0.26, 0.11] },
  /** 머리: 가운데, 반지름(가로·앞뒤·세로, 약 11cm 너비), 보는 쪽으로 돌린 각(rad, +면 오른쪽 앞), 숙인 각 */
  head: { center: [0.05, -1.16, 1.08], radii: [0.6, 0.52, 0.5], turn: 0.35, nod: 0.1 },
  /** 귀 (머리 제 좌표): 밑 반지름, 높이(약 4cm), 꼭짓점 자리 x·y·z, 바깥으로 벌린 각 */
  ear: { radius: 0.23, height: 0.44, tip: [0.4, 0.03, 0.8], splay: 0.32 },
  /** 꼬리: 굵기 반지름, 윗면에 놓인 뿌리 쪽 길, 모서리에서 꺾여 늘어진 끝 (꺾인 곳 기준) */
  tail: {
    radius: 0.16,
    top: [
      [0.35, 1.25, 0.3],
      [0.8, 1.38, 0.2],
      [1.2, 1.3, 0.14],
      [1.5, 1.2, 0.1],
    ],
    hang: [
      [0, 0, 0],
      [0.14, -0.02, -0.25],
      [0.18, -0.05, -0.8],
      [0.16, -0.12, -1.4],
      [0.1, -0.3, -1.75],
    ],
  },
  /** 숨: 한 번 쉬는 초, 위아래로 부푸는 몫, 옆으로 부푸는 몫 */
  breath: { period: 3.6, rise: 0.018, swell: 0.01 },
  /** 꼬리 흔들림: 느린 흔들림·잔 흔들림의 크기(rad)와 빠르기(rad/초). 꺾인 곳을 지나는 x축으로 돈다 (모니터 옆면을 따라 앞뒤로) */
  sway: { slow: [0.16, 0.9], quick: [0.06, 2.3] },
  /** sRGB: 털 배(밝은 크림)·옆(치즈)·등(짙은 치즈)·줄무늬, 흰 털, 분홍(코·귀 안), 짙은(감은 눈) */
  colors: { belly: '#f2d6ae', side: '#e39a5c', back: '#cf7438', stripe: '#a24f20', white: '#f4ede2', pink: '#e6a3a0', dark: '#3a2a24' },
  /** 방 빛 배율: 저녁 방 남색 빛에서도 치즈색이 읽히게 모니터 케이스(`roomBoost` 2.4)만큼 받는다 */
  boost: 1.6,
  fill: 2.4,
} as const;

export interface DeskCat {
  readonly group: Group;
}

type Vec3 = readonly [number, number, number];

/** 털 그림 크기와 칸 (그림 위쪽 띠 = v 위쪽). 털 무늬는 v 0 ~ `FUR_TOP`에 그린다 */
const TEXTURE = 256;
const SWATCH_ROWS = 40;
const FUR_ROW = 48;
const FUR_TOP = 1 - FUR_ROW / TEXTURE;
const SWATCHES = { white: 0, pink: 1, dark: 2 } as const;
type Swatch = keyof typeof SWATCHES;
const swatchUv = (swatch: Swatch): [number, number] => [(SWATCHES[swatch] * 64 + 32) / TEXTURE, 1 - SWATCH_ROWS / 2 / TEXTURE];

/** 털 무늬 v: 높이 z(월드)를 털 그림의 밝은 배 → 짙은 등으로 */
export const furV = (z: number): number => Math.min(Math.max(z / 1.9, 0), 1) * (FUR_TOP - 0.03) + 0.01;

/** 바닥(z 0) 아래로 나온 점을 바닥에 눌러 평평하게 한다 (식빵 밑면) */
function flattenBottom(geometry: BufferGeometry): BufferGeometry {
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) p.setZ(i, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** 타원체 (가운데, 반지름) */
function ellipsoid(center: Vec3, radii: Vec3, segments = 20): BufferGeometry {
  const g = new SphereGeometry(1, segments, Math.round(segments * 0.6));
  g.rotateX(Math.PI / 2);
  g.scale(...radii);
  g.translate(...center);
  return g;
}

/** 점마다 uv를 정한다 (위치 → uv) */
function setUv(geometry: BufferGeometry, uvOf: (x: number, y: number, z: number, i: number) => [number, number]): BufferGeometry {
  const p = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ...uvOf(p.getX(i), p.getY(i), p.getZ(i), i));
  return geometry;
}

/** 몸 털: 줄무늬가 등뼈(y)를 가로지르고 아래로 갈수록 옅어진다 */
const bodyFur = (g: BufferGeometry) => setUv(g, (_x, y, z) => [0.02 + 0.86 * Math.min(Math.max((y + 1.9) / 3.6, 0), 1), furV(z)]);
/** 머리 털 (머리 제 좌표): 이마에 세로 줄무늬가 서게 x로 펼친다 */
const headFur = (g: BufferGeometry, lift: number) => setUv(g, (x, _y, z) => [0.5 + x * 0.35, furV(z + lift)]);
/** 한 칸 색 */
const solid = (g: BufferGeometry, swatch: Swatch) => {
  const [u, v] = swatchUv(swatch);
  return setUv(g, () => [u, v]);
};
/** 꼬리 털: 길이를 따라 고리 줄무늬 (튜브 uv.x가 길이 방향) */
function tailFur(g: BufferGeometry, from: number, span: number): BufferGeometry {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, from + uv.getX(i) * span, 0.62);
  return g;
}

const toVectors = (points: readonly (readonly number[])[]) => points.map(([x, y, z]) => new Vector3(x, y, z));

/** 머리 겉면 앞쪽 y (머리 제 좌표 x·z에서) */
function headFront(x: number, z: number): number {
  const [a, b, c] = CAT.head.radii;
  return -b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - (z / c) ** 2));
}

/** 머리와 얼굴 (머리 제 좌표에서 만들어 자리로 옮긴다) */
function headGeometry(): BufferGeometry {
  const { head, ear } = CAT;
  const lift = head.center[2];
  const parts: BufferGeometry[] = [headFur(ellipsoid([0, 0, 0], head.radii, 26), lift)];
  // 귀: 앞뒤로 납작한 원뿔을 바깥으로 벌린다. 앞에 붙인 분홍 안쪽은 꼭짓점이 같고 앞뒤 기울기가 같은 좁은 원뿔을 조금 앞으로 낸 것
  for (const side of [-1, 1]) {
    const place = (radius: number, height: number, depth: number, forward: number) => {
      const g = new ConeGeometry(radius, height, 12, 1);
      g.translate(0, -height / 2, 0); // 꼭짓점이 원점
      g.scale(1, 1, depth);
      g.rotateX(Math.PI / 2);
      g.rotateY(side * ear.splay);
      g.translate(side * ear.tip[0], ear.tip[1] + forward, ear.tip[2]);
      return g;
    };
    parts.push(headFur(place(ear.radius, ear.height, 0.5, 0), lift));
    // 안쪽 반지름·높이 비에서 바깥과 같은 앞뒤 기울기가 되는 납작한 몫
    const innerRadius = ear.radius * 0.62;
    const innerHeight = ear.height * 0.85;
    const depth = (0.5 * ear.radius * innerHeight) / (ear.height * innerRadius);
    parts.push(solid(place(innerRadius, innerHeight, depth, -0.012), 'pink'));
  }
  // 흰 주둥이 둘과 턱, 그 위 분홍 코
  for (const side of [-1, 1]) parts.push(solid(ellipsoid([side * 0.1, -0.44, -0.14], [0.14, 0.14, 0.13], 14), 'white'));
  parts.push(solid(ellipsoid([0, -0.4, -0.25], [0.11, 0.1, 0.09], 12), 'white'));
  parts.push(solid(ellipsoid([0, -0.6, -0.05], [0.065, 0.04, 0.045], 10), 'pink'));
  // 감은 눈: 얼굴 겉면을 따라 아래로 휜 짧은 선
  for (const side of [-1, 1]) {
    const points: Vector3[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 4 - 1;
      const x = side * 0.21 + t * 0.11;
      const z = 0.07 - 0.035 * (1 - t * t);
      points.push(new Vector3(x, headFront(x, z) - 0.012, z));
    }
    parts.push(solid(new TubeGeometry(new CatmullRomCurve3(points), 10, 0.02, 5), 'dark'));
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  for (const g of parts) g.dispose();
  // 숙이고(코가 아래로) 보는 쪽으로 돌려 몸 앞에 얹는다
  merged.applyMatrix4(new Matrix4().makeRotationX(head.nod));
  merged.applyMatrix4(new Matrix4().makeRotationZ(head.turn));
  merged.translate(...head.center);
  return merged;
}

/** 숨 쉬는 몸 전체 (몸통, 엉덩이, 가슴, 흰 가슴·앞발, 머리, 윗면에 놓인 꼬리 뿌리 쪽). 그룹 좌표 */
export function catBodyGeometry(): BufferGeometry {
  const { torso, hips, chest, bib, paw, tail } = CAT;
  const parts: BufferGeometry[] = [
    bodyFur(flattenBottom(ellipsoid(torso.center, torso.radii, 28))),
    bodyFur(flattenBottom(ellipsoid(chest.center, chest.radii))),
    solid(ellipsoid(bib.center, bib.radii, 14), 'white'),
  ];
  for (const side of [-1, 1]) {
    parts.push(bodyFur(flattenBottom(ellipsoid([side * hips.center[0], hips.center[1], hips.center[2]], hips.radii))));
    parts.push(solid(flattenBottom(ellipsoid([side * paw.center[0], paw.center[1], paw.center[2]], paw.radii, 14)), 'white'));
  }
  parts.push(tailFur(new TubeGeometry(new CatmullRomCurve3(toVectors(tail.top)), 16, tail.radius, 8), 0.12, 0.12));
  // 모서리에서 꺾이는 마디 (늘어진 끝이 흔들려도 틈이 보이지 않게)
  const joint = tail.top[tail.top.length - 1];
  parts.push(tailFur(ellipsoid([joint[0], joint[1], joint[2]], [tail.radius, tail.radius, tail.radius], 14), 0.24, 0));
  parts.push(headGeometry());
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const g of parts) g.dispose();
  return merged;
}

/** 모니터 옆으로 늘어진 꼬리 끝 (꺾인 곳 기준 좌표, 끝에 둥근 마개) */
export function catTailGeometry(): BufferGeometry {
  const { tail } = CAT;
  const radius = tail.radius * 0.94;
  const tube = tailFur(new TubeGeometry(new CatmullRomCurve3(toVectors(tail.hang)), 24, radius, 8), 0.24, 0.3);
  const [x, y, z] = tail.hang[tail.hang.length - 1];
  const tip = tailFur(ellipsoid([x, y, z], [radius, radius, radius], 12), 0.54, 0);
  const merged = mergeGeometries([tube.toNonIndexed(), tip.toNonIndexed()]);
  tube.dispose();
  tip.dispose();
  return merged;
}

/** 털 그림: 아래(v 0) 밝은 크림 → 위 짙은 치즈, 위쪽으로 갈수록 짙어지는 물결 줄무늬, 맨 위 띠에 흰·분홍·짙은 칸 */
function furCanvas(): HTMLCanvasElement {
  const { colors } = CAT;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEXTURE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const fur = ctx.createLinearGradient(0, TEXTURE, 0, FUR_ROW);
  fur.addColorStop(0, colors.belly);
  fur.addColorStop(0.25, colors.belly);
  fur.addColorStop(0.5, colors.side);
  fur.addColorStop(1, colors.back);
  ctx.fillStyle = fur;
  ctx.fillRect(0, FUR_ROW - 8, TEXTURE, TEXTURE - FUR_ROW + 8);
  // 줄무늬: 가로로 띄엄띄엄, 세로를 따라 물결치고 굵기가 조금씩 다르다. 아래(배)에서는 사라진다
  ctx.fillStyle = colors.stripe;
  const count = 15;
  for (let k = 0; k < count; k++) {
    const center = ((k + 0.5) / count) * TEXTURE + Math.sin(k * 2.7) * 3;
    const width = (TEXTURE / count) * (0.3 + 0.12 * Math.sin(k * 1.9 + 0.5));
    for (let row = FUR_ROW; row < TEXTURE; row++) {
      const v = 1 - row / TEXTURE;
      const strength = Math.min(Math.max((v / FUR_TOP - 0.3) / 0.35, 0), 1);
      if (strength <= 0) continue;
      ctx.globalAlpha = 0.85 * strength;
      const wobble = Math.sin(row * 0.09 + k * 1.3) * 3.5;
      const w = width * (0.6 + 0.4 * strength);
      ctx.fillRect(center + wobble - w / 2, row, w, 1);
    }
  }
  ctx.globalAlpha = 1;
  // 칸
  for (const [name, index] of Object.entries(SWATCHES)) {
    ctx.fillStyle = colors[name as Swatch];
    ctx.fillRect(index * 64, 0, 64, SWATCH_ROWS);
  }
  return canvas;
}

let furTexture: CanvasTexture | null = null;

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 자는 고양이 하나. 자리는 부르는 쪽이 정한다 (책상 판 위, 모니터 몸통 윗면 높이로 들어 올린다. `deskObjects.ts`) */
export function createDeskCat(): DeskCat {
  if (!furTexture) {
    furTexture = new CanvasTexture(furCanvas());
    furTexture.colorSpace = SRGBColorSpace;
    furTexture.anisotropy = 4;
  }
  const fur = finish({ map: furTexture, roughness: 0.85, boost: CAT.boost, fill: CAT.fill, wear: 'fabric' });

  const group = new Group();
  group.name = 'cat';
  const body = new Mesh(catBodyGeometry(), fur);
  body.castShadow = true;
  group.add(body);
  const joint = CAT.tail.top[CAT.tail.top.length - 1];
  const tail = new Mesh(catTailGeometry(), fur);
  tail.position.set(joint[0], joint[1], joint[2]);
  tail.castShadow = true;
  group.add(tail);

  // 그리기 직전에 시각으로 자세를 정한다 (선풍기 날개처럼 장면 갱신 고리 없이). 시각이 같으면 몇 번 불려도 같은 자세다.
  const still = reduceMotion();
  const { breath, sway } = CAT;
  const breathe = () => {
    const t = still ? 0 : performance.now() / 1000;
    const s = Math.sin((t / breath.period) * Math.PI * 2);
    body.scale.set(1 + breath.swell * s, 1, 1 + breath.rise * s);
    body.updateMatrixWorld(true);
  };
  const swing = () => {
    const t = still ? 0 : performance.now() / 1000;
    tail.rotation.x = sway.slow[0] * Math.sin(t * sway.slow[1]) + sway.quick[0] * Math.sin(t * sway.quick[1] + 1);
    tail.updateMatrixWorld(true);
  };
  body.onBeforeRender = breathe;
  tail.onBeforeRender = swing;
  breathe();
  swing();
  return { group };
}
