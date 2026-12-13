import { Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { textureOf } from './studentDesk';

/**
 * 회전의자에 옆으로 앉아 왼쪽 벽 창밖을 바라보는 여자 (2026-12-13 사용자 요청: 방 의자에 2D 일러스트가 앉아 있게).
 * 3D 모델이 아니라 납작한 그림판 한 장이다. 그림은 사용자가 보내 준 그림책풍 일러스트의 화풍(굵고 고르지 않은 갈색 외곽선,
 * 평평한 색면, 거친 크레용 결)을 따라 그림판에 직접 그린다. 인물·구도는 따라 하지 않는다. 리소스 없음.
 * 두 손으로 머그잔을 무릎에 들고 창 쪽(의자 −x)을 본다. 종이 인형처럼 가장자리에 크림색 종이 테두리가 남는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 의자 그룹 좌표(원점은 기둥 아래 바닥, x 오른쪽, y 앞, z 위). 판은 x-z 면에 서서 등받이 쪽(−y)을 본다.
 * 메시 하나(그리기 호출 하나). 빛을 받지 않는 그림 재질이라 창을 등져도 실루엣이 되지 않고 그림 색 그대로 읽힌다 (`tint`로 저녁 방에 맞춘다).
 * 그림자는 드리우지도 받지도 않는다 (판 그림자가 네모로 지지 않게).
 */
export const FIGURE = {
  /** 그림판이 덮는 의자 좌표 범위 (x 왼쪽·오른쪽, z 아래·위)와 판의 y (좌판 앞뒤 가운데쯤) */
  x: [-7, 2.4] as const,
  z: [0, 15.6] as const,
  y: 0.3,
  /** 그림 너비 (px). 높이는 범위 비율로 정한다 */
  pixels: 768,
  /** 그림에 곱하는 색 (sRGB): 노을 방의 따뜻하고 조금 어두운 빛 */
  tint: 0xd8b9a0,
} as const;

/** 의자 위에 앉은 그림판 하나 */
export function createChairFigure(): Mesh {
  const [x0, x1] = FIGURE.x;
  const [z0, z1] = FIGURE.z;
  const map = textureOf(drawChairFigure());
  const material = new MeshBasicMaterial({ map, color: new Color(FIGURE.tint), side: DoubleSide, alphaTest: 0.5 });
  const geometry = new PlaneGeometry(x1 - x0, z1 - z0);
  // 판(x 오른쪽, y 위, +z를 봄) → 의자 좌표 x-z 면, −y를 봄
  geometry.rotateX(Math.PI / 2);
  geometry.translate((x0 + x1) / 2, FIGURE.y, (z0 + z1) / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'chairFigure';
  return mesh;
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

const INK = '#2b1c16';
const PAPER = '#f1e7d0';
const COLORS = {
  skin: '#e8a27a',
  skinShade: '#c97c5c',
  cheek: '#e0705e',
  hair: '#c4843a',
  hairShade: '#8e5626',
  sweater: '#3e7a74',
  sweaterShade: '#2c5a56',
  trousers: '#2f2b33',
  trousersShade: '#1d1a21',
  socks: '#ddd2b8',
  mug: '#e0b13c',
  mugShade: '#a87b22',
  lips: '#b4453c',
} as const;

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 의자 좌표 (x, z) → 그림 px. 판이 −y를 보므로 그림 왼쪽이 의자 −x(창 쪽)다 */
function frame(W: number, H: number): (x: number, z: number) => Pt {
  const [x0, x1] = FIGURE.x;
  const [z0, z1] = FIGURE.z;
  return (x, z) => [((x - x0) / (x1 - x0)) * W, ((z1 - z) / (z1 - z0)) * H];
}

/** 점들을 지나는 닫힌 매끈한 길 (Catmull-Rom → 베지에) */
function closedCurve(g: Ctx, points: readonly Pt[]): void {
  const n = points.length;
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  g.closePath();
}

/** 열린 매끈한 길 */
function openCurve(g: Ctx, points: readonly Pt[]): void {
  const n = points.length;
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
}

/**
 * 크레용으로 칠한 색면 하나: 바탕을 칠하고, 그 안에 밝고 어두운 짧은 결을 비스듬히 긋고, 아래쪽에 그늘 색을 얹은 뒤
 * 굵기가 고르지 않은 외곽선을 두 번 긋는다.
 */
function crayonShape(g: Ctx, path: () => void, color: string, shade: string | null, rand: () => number, shadeSide: Pt = [0.3, 1]): void {
  // 그림 좌표는 너비 520 기준이다 (`drawChairFigure`가 배율을 건다)
  const k = g.getTransform().a;
  const W = g.canvas.width / k;
  const H = g.canvas.height / k;
  g.save();
  path();
  g.fillStyle = color;
  g.fill();
  g.clip();
  // 그늘: 한쪽으로 기운 그러데이션을 결 무늬로 얹는다
  if (shade) {
    g.globalAlpha = 0.55;
    g.strokeStyle = shade;
    g.lineWidth = 2;
    for (let i = 0; i < 1400; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const t = ((x / W) * shadeSide[0] + (y / H) * shadeSide[1]) / (Math.abs(shadeSide[0]) + Math.abs(shadeSide[1]));
      if (rand() > t * 1.6 - 0.35) continue;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 6 + rand() * 8, y - 4 - rand() * 6);
      g.stroke();
    }
  }
  // 크레용 결: 종이 결에 걸린 밝은 점과 어두운 결
  for (let i = 0; i < 2200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    g.globalAlpha = 0.08 + rand() * 0.1;
    g.strokeStyle = rand() < 0.5 ? '#fff6e0' : '#1a0e08';
    g.lineWidth = 0.8 + rand() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 3 + rand() * 6, y - 2 - rand() * 3);
    g.stroke();
  }
  g.restore();
  outline(g, path, rand);
}

/** 고르지 않은 손 외곽선: 굵은 선 위에 조금 어긋난 가는 선을 한 번 더 */
function outline(g: Ctx, path: () => void, rand: () => number): void {
  g.save();
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  path();
  g.lineWidth = 4.2;
  g.globalAlpha = 0.95;
  g.stroke();
  g.translate((rand() - 0.5) * 1.6, (rand() - 0.5) * 1.6);
  path();
  g.lineWidth = 1.6;
  g.globalAlpha = 0.6;
  g.stroke();
  g.restore();
}

/** 가는 손선 (머리칼 결, 옷 주름, 눈) */
function line(g: Ctx, points: readonly Pt[], width: number, color = INK, alpha = 0.9): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalAlpha = alpha;
  openCurve(g, points);
  g.stroke();
  g.restore();
}

/** 의자에 앉아 창밖을 보는 여자 그림 (투명 바탕, 종이 테두리) */
export function drawChairFigure(): HTMLCanvasElement {
  const [x0, x1] = FIGURE.x;
  const [z0, z1] = FIGURE.z;
  // 선 굵기·결 크기는 너비 520 기준 그림 좌표로 정하고, 실제 그림판은 `pixels`에 맞춰 키운다
  const W = 520;
  const H = Math.round((W * (z1 - z0)) / (x1 - x0));
  const k = FIGURE.pixels / W;
  const art = document.createElement('canvas');
  art.width = Math.round(W * k);
  art.height = Math.round(H * k);
  const g = art.getContext('2d')!;
  g.scale(k, k);
  const P = frame(W, H);
  const rand = random(4271);
  const pts = (list: readonly Pt[]) => list.map(([x, z]) => P(x, z));
  const shape = (list: readonly Pt[]) => () => closedCurve(g, pts(list));

  // ---- 먼 쪽 다리 (조금 뒤로, 어둡게) ----
  const farLeg: Pt[] = [
    [0.6, 6.3], [-1.6, 6.9], [-3.4, 7.0], [-4.2, 6.6], [-4.45, 5.4], [-4.35, 3.4], [-4.3, 1.6], [-3.5, 1.4], [-3.3, 3.4], [-3.25, 5.4], [-3.4, 5.8], [-1.6, 5.4], [0.8, 4.9],
  ];
  crayonShape(g, shape(farLeg.map(([x, z]) => [x + 0.55, z - 0.15] as Pt)), COLORS.trousersShade, null, rand);
  const farSock: Pt[] = [[-3.8, 1.9], [-3.2, 1.8], [-3.25, 0.6], [-3.6, 0.25], [-4.9, 0.25], [-5.1, 0.6], [-4.6, 0.95], [-3.95, 1.1]];
  crayonShape(g, shape(farSock), '#bdb197', null, rand);

  // ---- 몸통 (스웨터) ----
  const torso: Pt[] = [
    [1.45, 5.4], [1.6, 7.2], [1.45, 9.2], [1.05, 10.9], [0.45, 11.6], [-0.35, 11.7], [-1.05, 11.1], [-1.4, 9.6], [-1.55, 8.0], [-1.5, 6.6], [-0.9, 5.6], [0.2, 5.2],
  ];
  crayonShape(g, shape(torso), COLORS.sweater, COLORS.sweaterShade, rand, [1, 0.4]);
  // 스웨터 골 무늬와 목 칼라
  for (let k = 0; k < 7; k++) {
    const x = 1.2 - k * 0.38;
    line(g, pts([[x, 10.8 - Math.abs(k - 3) * 0.12], [x - 0.05, 8.6], [x + 0.02, 6.3]]), 1.1, COLORS.sweaterShade, 0.5);
  }
  const collar: Pt[] = [[0.75, 11.25], [0.85, 12.1], [0.2, 12.45], [-0.55, 12.25], [-0.75, 11.55], [-0.2, 11.3]];
  crayonShape(g, shape(collar), COLORS.sweater, COLORS.sweaterShade, rand);

  // ---- 가까운 다리 ----
  const nearLeg: Pt[] = [
    [1.0, 6.6], [-1.4, 7.3], [-3.6, 7.5], [-4.55, 7.0], [-4.85, 5.6], [-4.8, 3.4], [-4.8, 1.5], [-3.85, 1.35], [-3.65, 3.4], [-3.6, 5.6], [-3.75, 6.1], [-1.4, 5.8], [1.2, 5.2],
  ];
  crayonShape(g, shape(nearLeg), COLORS.trousers, COLORS.trousersShade, rand, [0.2, 1]);
  line(g, pts([[-2.0, 6.0], [-3.0, 6.25], [-3.6, 6.4]]), 1.4, '#55505c', 0.7);
  const nearSock: Pt[] = [[-4.85, 1.9], [-3.8, 1.8], [-3.8, 0.55], [-4.15, 0.12], [-5.9, 0.1], [-6.2, 0.5], [-5.6, 0.9], [-4.95, 1.05]];
  crayonShape(g, shape(nearSock), COLORS.socks, '#b8ab8e', rand, [0.2, 1]);
  line(g, pts([[-4.8, 1.45], [-3.8, 1.4]]), 1.2, '#9a8d74', 0.8);

  // ---- 팔 (가까운 쪽): 어깨에서 팔꿈치, 무릎 위 머그잔까지 ----
  const arm: Pt[] = [
    [0.75, 11.0], [0.95, 9.6], [0.6, 8.0], [-0.4, 7.45], [-1.6, 7.6], [-2.55, 7.95], [-2.6, 8.75], [-1.6, 8.6], [-0.6, 8.65], [-0.3, 9.6], [-0.15, 10.9],
  ];
  crayonShape(g, shape(arm), COLORS.sweater, COLORS.sweaterShade, rand, [0.3, 1]);
  line(g, pts([[0.3, 8.9], [0.0, 8.3], [-0.5, 8.1]]), 1.3, COLORS.sweaterShade, 0.8);

  // 머그잔 (두 손으로 감싼다)
  const mug: Pt[] = [[-2.6, 9.8], [-4.0, 9.8], [-4.05, 8.2], [-3.9, 7.95], [-2.75, 7.95], [-2.6, 8.2]];
  crayonShape(g, () => { const p = pts(mug); g.beginPath(); g.moveTo(...p[0]); for (const q of p.slice(1)) g.lineTo(...q); g.closePath(); }, COLORS.mug, COLORS.mugShade, rand, [1, 0.3]);
  // 김
  line(g, pts([[-3.2, 10.1], [-3.45, 10.6], [-3.1, 11.1], [-3.35, 11.6]]), 1.6, '#f4ead6', 0.75);
  line(g, pts([[-3.6, 10.2], [-3.8, 10.65], [-3.55, 11.0]]), 1.4, '#f4ead6', 0.6);
  // 손
  const hand: Pt[] = [[-2.35, 9.3], [-2.95, 9.35], [-3.25, 8.9], [-3.2, 8.3], [-2.85, 7.95], [-2.3, 8.05], [-2.15, 8.7]];
  crayonShape(g, shape(hand), COLORS.skin, COLORS.skinShade, rand, [1, 1]);
  line(g, pts([[-3.1, 8.85], [-2.75, 8.8]]), 1.1, COLORS.skinShade, 0.9);
  line(g, pts([[-3.15, 8.5], [-2.8, 8.45]]), 1.1, COLORS.skinShade, 0.9);
  const cuff: Pt[] = [[-1.8, 9.0], [-2.45, 9.2], [-2.6, 8.4], [-2.35, 7.85], [-1.75, 7.75]];
  crayonShape(g, shape(cuff), COLORS.sweater, COLORS.sweaterShade, rand);

  // ---- 머리 ----
  // 뒷머리: 어깨까지 내려오는 머리 덩어리
  const hairBack: Pt[] = [
    [-0.2, 15.0], [0.9, 14.7], [1.45, 13.7], [1.55, 12.3], [1.45, 11.1], [0.8, 10.85], [0.25, 11.4], [-0.15, 12.4], [-0.75, 13.3], [-1.25, 14.2],
  ];
  crayonShape(g, shape(hairBack), COLORS.hair, COLORS.hairShade, rand, [1, 1]);
  // 목
  const neck: Pt[] = [[-0.1, 12.9], [-0.55, 12.6], [-0.6, 11.9], [0.2, 11.75], [0.35, 12.6]];
  crayonShape(g, shape(neck), COLORS.skinShade, null, rand);
  // 옆얼굴: 왼쪽(창 쪽)을 본다. 이마, 코, 입술, 턱
  const face: Pt[] = [
    [-0.1, 14.65], [-0.75, 14.5], [-1.15, 14.05], [-1.2, 13.6], [-1.45, 13.25], [-1.2, 13.05], [-1.25, 12.85], [-1.15, 12.6], [-0.85, 12.3], [-0.35, 12.3], [0.25, 12.75], [0.55, 13.5], [0.45, 14.2],
  ];
  crayonShape(g, shape(face), COLORS.skin, COLORS.skinShade, rand, [1, 0.6]);
  // 볼, 눈, 눈썹, 입술
  g.save();
  g.globalAlpha = 0.5;
  g.fillStyle = COLORS.cheek;
  const cheek = P(-0.55, 13.0);
  g.beginPath();
  g.ellipse(cheek[0], cheek[1], 7, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  line(g, pts([[-0.95, 13.5], [-0.75, 13.45]]), 2.2);
  line(g, pts([[-1.05, 13.85], [-0.6, 13.92]]), 1.4, COLORS.hairShade, 0.9);
  line(g, pts([[-1.22, 12.95], [-1.05, 12.92]]), 2, COLORS.lips, 0.9);
  // 앞머리와 옆머리: 귀를 덮고 어깨로 흘러내린다
  const hairFront: Pt[] = [
    [-1.3, 14.3], [-0.9, 14.95], [0.0, 15.25], [0.95, 15.0], [1.4, 14.3], [1.25, 13.4], [0.75, 12.6], [0.55, 11.6], [0.15, 11.2], [-0.05, 12.0], [0.1, 13.0], [-0.2, 13.9], [-0.75, 14.15],
  ];
  crayonShape(g, shape(hairFront), COLORS.hair, COLORS.hairShade, rand, [0.6, 1]);
  for (const [a, b, c] of [
    [[-0.9, 14.6], [-0.1, 14.95], [0.8, 14.6]],
    [[-0.3, 14.3], [0.5, 14.0], [0.7, 12.8]],
    [[0.2, 14.0], [0.95, 13.5], [1.0, 12.2]],
    [[0.0, 13.2], [0.35, 12.3], [0.4, 11.5]],
  ] as Pt[][]) {
    line(g, pts([a, b, c]), 1.3, COLORS.hairShade, 0.85);
  }

  // ---- 종이 테두리: 그린 모양을 넓혀 크림색 종이로 깔고 그 위에 그림을 얹는다 ----
  const out = document.createElement('canvas');
  out.width = art.width;
  out.height = art.height;
  const o = out.getContext('2d')!;
  const rim = 5 * k;
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2;
    o.drawImage(art, Math.cos(t) * rim, Math.sin(t) * rim);
  }
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = PAPER;
  o.fillRect(0, 0, out.width, out.height);
  o.globalCompositeOperation = 'source-over';
  o.drawImage(art, 0, 0);
  return out;
}
