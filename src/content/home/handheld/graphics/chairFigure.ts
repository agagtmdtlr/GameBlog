import { Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { textureOf } from './studentDesk';

/**
 * 회전의자 좌판 위에 쪼그려 앉아 두 팔로 무릎을 끌어안은 소년 (2026-12-13 사용자 요청: 3D 의자에 2D 일러스트가 앉아 있게,
 * 같은 날 남자로 바꾸고 의자 위에 쪼그려 앉은 자세로). 3D 모델이 아니라 납작한 그림판 한 장이다.
 * 그림은 사용자가 보내 준 그림책풍 일러스트의 화풍(가늘고 고른 짙은 외곽선, 평평한 색면, 한쪽 가장자리의 셀 그늘, 큰 둥근 얼굴의 점 눈과
 * 볼 홍조, 곱슬머리, 은은한 필름 알갱이)을 따라 그림판에 직접 그린다. 참고 그림의 캐릭터(귀 달린 후드 등)는 따라 하지 않는다. 리소스 없음.
 * 파란 후드티, 짙은 반바지, 빨간 줄 크림 양말. 눈은 창 쪽(화면 왼쪽)을 본다. 빛은 창 쪽에서 와서 그늘이 오른쪽 아래 가장자리에 진다.
 *
 * 단위: 월드 1 = 9cm. 자리: 의자 그룹 좌표(원점은 기둥 아래 바닥, x 오른쪽, y 앞, z 위). 판은 x-z 면에 서서 의자 앞(+y)을 본다.
 * 그래서 앞에서 보면 그림 오른쪽이 의자 −x다. 의자를 카메라 쪽으로 돌려 둔다 (`layout.json`).
 * 메시 하나(그리기 호출 하나). 빛을 받지 않는 그림 재질이라 그림 색 그대로 읽힌다 (`tint`로 저녁 방에 맞춘다).
 * 그림자는 드리우지도 받지도 않는다 (판 그림자가 네모로 지지 않게).
 */
export const FIGURE = {
  /** 그림판 너비(가운데가 의자 x 0), 덮는 높이 범위 (z 아래·위), 판의 y (좌판 앞쪽, 발끝이 좌판 앞에 오게) */
  width: 7,
  z: [5.0, 15.6] as const,
  y: 1.0,
  /** 그림 너비 (px). 높이는 범위 비율로 정한다 */
  pixels: 768,
  /** 그림에 곱하는 색 (sRGB): 노을 방의 따뜻하고 조금 어두운 빛 */
  tint: 0xdcc0a8,
} as const;

/** 의자 위에 앉은 그림판 하나 */
export function createChairFigure(): Mesh {
  const [z0, z1] = FIGURE.z;
  const map = textureOf(drawChairFigure());
  const material = new MeshBasicMaterial({ map, color: new Color(FIGURE.tint), side: DoubleSide, alphaTest: 0.5 });
  const geometry = new PlaneGeometry(FIGURE.width, z1 - z0);
  // 판(x 오른쪽, y 위, +z를 봄) → 세워서 −y를 보게 한 뒤 반 바퀴 돌려 의자 앞(+y)을 보게
  geometry.rotateX(Math.PI / 2);
  geometry.rotateZ(Math.PI);
  geometry.translate(0, FIGURE.y, (z0 + z1) / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'chairFigure';
  return mesh;
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

const INK = '#2a1d24';
const COLORS = {
  skin: '#f2b48c',
  skinShade: '#d98a6c',
  cheek: '#ec7a6a',
  hair: '#4a2a1e',
  hairShade: '#2f1a13',
  hoodie: '#4f74a8',
  hoodieShade: '#37547f',
  hood: '#43669a',
  shorts: '#3b3a45',
  shortsShade: '#2a2933',
  socks: '#efe3c8',
  socksShade: '#cdbd9c',
  stripe: '#d0533f',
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

/** 쪼그려 앉은 소년 그림 (투명 바탕) */
export function drawChairFigure(): HTMLCanvasElement {
  const [z0, z1] = FIGURE.z;
  const half = FIGURE.width / 2;
  // 선 굵기는 너비 520 기준 그림 좌표로 정하고, 실제 그림판은 `pixels`에 맞춰 키운다
  const W = 520;
  const H = Math.round((W * (z1 - z0)) / FIGURE.width);
  const k = FIGURE.pixels / W;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * k);
  canvas.height = Math.round(H * k);
  const g = canvas.getContext('2d')!;
  g.scale(k, k);
  // 그림 좌표 (u 오른쪽, z 위, 월드 단위) → px
  const P = (u: number, z: number): Pt => [((u + half) / FIGURE.width) * W, ((z1 - z) / (z1 - z0)) * H];
  const unit = W / FIGURE.width;
  const pts = (list: readonly Pt[]) => list.map(([u, z]) => P(u, z));
  const blob = (list: readonly Pt[]) => () => closedCurve(g, pts(list));
  const circle = (u: number, z: number, r: number) => () => {
    const [x, y] = P(u, z);
    g.beginPath();
    g.arc(x, y, r * unit, 0, Math.PI * 2);
  };
  // 빛이 창 쪽(왼쪽 위)에서 와서 그늘은 오른쪽 아래 가장자리에 초승달처럼 진다
  const light: Pt = [-0.28 * unit, -0.22 * unit];

  const stroke = (path: () => void, width: number, color = INK) => {
    g.save();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    path();
    g.stroke();
    g.restore();
  };
  /** 색면 하나: 그늘 색으로 칠하고 빛 쪽으로 옮긴 같은 모양을 바탕색으로 덮은 뒤 외곽선 */
  const paint = (path: () => void, color: string, shade: string | null, line = 2.6) => {
    g.save();
    path();
    g.fillStyle = shade ?? color;
    g.fill();
    if (shade) {
      g.clip();
      g.translate(light[0], light[1]);
      path();
      g.fillStyle = color;
      g.fill();
    }
    g.restore();
    stroke(path, line);
  };
  const curve = (list: readonly Pt[], width: number, color = INK) => stroke(() => openCurve(g, pts(list)), width, color);

  // ---- 후드 (머리 뒤로 넘긴 모자) ----
  paint(blob([[-2.15, 11.0], [-2.3, 12.6], [-1.6, 14.1], [0.0, 14.75], [1.6, 14.2], [2.35, 12.6], [2.2, 11.0], [0.0, 10.6]]), COLORS.hood, COLORS.hoodieShade);

  // ---- 몸통 (후드티): 무릎 뒤로 어깨와 옆구리가 보인다 ----
  paint(blob([[-2.45, 6.0], [-2.75, 8.0], [-2.7, 10.0], [-2.2, 11.1], [-1.0, 11.4], [1.0, 11.4], [2.2, 11.1], [2.7, 10.0], [2.75, 8.0], [2.45, 6.0], [0.0, 5.7]]), COLORS.hoodie, COLORS.hoodieShade);
  // 엉덩이 쪽 반바지 (양옆으로 조금 보인다)
  paint(blob([[-2.65, 5.35], [-2.75, 6.6], [-2.2, 7.1], [0, 6.9], [2.2, 7.1], [2.75, 6.6], [2.65, 5.35], [0, 5.2]]), COLORS.shorts, COLORS.shortsShade);

  // ---- 얼굴: 큰 둥근 머리, 턱이 무릎 위에 살짝 얹힌다 ----
  paint(circle(0, 12.35, 1.85), COLORS.skin, COLORS.skinShade);
  // 볼 홍조
  g.save();
  g.globalAlpha = 0.55;
  g.fillStyle = COLORS.cheek;
  for (const [u, z] of [[-1.15, 11.85], [0.75, 11.85]] as Pt[]) {
    const [x, y] = P(u, z);
    g.beginPath();
    g.ellipse(x, y, 0.42 * unit, 0.26 * unit, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // 점 눈 (창 쪽인 화면 왼쪽을 본다)과 작은 입
  g.fillStyle = INK;
  for (const [u, z] of [[-0.95, 12.45], [0.45, 12.45]] as Pt[]) {
    const [x, y] = P(u, z);
    g.beginPath();
    g.ellipse(x, y, 0.13 * unit, 0.17 * unit, 0, 0, Math.PI * 2);
    g.fill();
  }
  curve([[-0.45, 11.62], [-0.25, 11.56], [-0.05, 11.6]], 1.8);

  // ---- 곱슬머리: 동글동글한 덩어리를 이어 붙인 머리, 이마로 내려온 곱슬 몇 가닥 ----
  const hair: Pt[] = [];
  const curls = 15;
  for (let i = 0; i <= curls; i++) {
    // 왼쪽 귀 위 → 정수리 → 오른쪽 귀 위의 바깥 곡선, 마디마다 볼록
    const a = Math.PI * (1.05 - (1.1 * i) / curls);
    const r = 2.05 + (i % 2 === 0 ? 0.18 : 0);
    hair.push([Math.cos(a) * r, 12.45 + Math.sin(a) * r * 0.98]);
  }
  // 이마 쪽 안쪽 경계: 오른쪽에서 왼쪽으로 물결치며 앞머리
  hair.push([1.65, 12.55], [1.2, 13.05], [0.75, 12.75], [0.35, 13.15], [-0.15, 12.8], [-0.6, 13.2], [-1.05, 12.85], [-1.5, 13.15], [-1.9, 12.3]);
  paint(blob(hair), COLORS.hair, COLORS.hairShade);
  for (const list of [
    [[-1.2, 14.0], [-0.8, 14.3], [-0.5, 13.95], [-0.75, 13.7]],
    [[0.3, 14.35], [0.7, 14.1], [0.5, 13.8]],
    [[1.2, 13.8], [1.55, 13.5], [1.3, 13.25]],
    [[-1.75, 13.4], [-1.5, 13.6], [-1.35, 13.35]],
  ] as Pt[][]) curve(list, 1.6, '#7a4a34');
  // 이마로 떨어진 곱슬 한 가닥
  curve([[-0.15, 12.8], [-0.05, 12.45], [-0.3, 12.3], [-0.45, 12.5]], 2, INK);

  // ---- 다리: 세운 정강이 둘, 둥근 무릎 ----
  for (const s of [-1, 1]) {
    const c = s * 0.72;
    paint(blob([[c - 0.68, 6.2], [c - 0.72, 8.5], [c - 0.74, 10.4], [c - 0.4, 11.0], [c + 0.4, 11.0], [c + 0.74, 10.4], [c + 0.72, 8.5], [c + 0.68, 6.2]]), COLORS.skin, COLORS.skinShade);
  }
  // 양말: 발목까지 올라온 크림 양말, 빨간 줄 둘, 좌판 위에 놓인 발
  for (const s of [-1, 1]) {
    const c = s * 0.78;
    paint(blob([[c - 0.72, 7.9], [c - 0.78, 6.4], [c - 0.95, 5.5], [c - 0.6, 5.12], [c + 0.6, 5.12], [c + 0.95, 5.5], [c + 0.78, 6.4], [c + 0.72, 7.9]]), COLORS.socks, COLORS.socksShade);
    for (const z of [7.45, 7.15]) curve([[c - 0.7, z], [c, z - 0.05], [c + 0.7, z]], 2.6, COLORS.stripe);
    curve([[c - 0.72, 7.8], [c, 7.75], [c + 0.72, 7.8]], 1.6);
  }

  // ---- 팔: 소매가 무릎을 감싸 안는다. 오른팔이 아래, 왼팔이 그 위로 엇갈린다 ----
  paint(blob([[2.6, 10.3], [2.75, 9.0], [2.3, 8.1], [0.6, 7.85], [-1.4, 8.0], [-1.55, 8.75], [-0.6, 8.85], [1.2, 8.95], [1.7, 9.6], [1.9, 10.5]]), COLORS.hoodie, COLORS.hoodieShade);
  paint(blob([[-2.6, 10.4], [-2.75, 9.3], [-2.35, 8.55], [-0.6, 8.6], [1.35, 8.95], [1.5, 9.75], [0.4, 9.65], [-1.2, 9.6], [-1.75, 10.0], [-1.95, 10.6]]), COLORS.hoodie, COLORS.hoodieShade);
  // 소매 주름
  curve([[-2.05, 9.0], [-1.85, 9.35]], 1.6, COLORS.hoodieShade);
  curve([[2.1, 8.6], [1.85, 8.95]], 1.6, COLORS.hoodieShade);
  // 손: 왼손은 오른 무릎을, 오른손은 왼 정강이를 쥔다
  paint(blob([[1.3, 8.9], [1.95, 9.05], [2.15, 9.5], [1.9, 9.95], [1.4, 9.85], [1.25, 9.4]]), COLORS.skin, COLORS.skinShade, 2.2);
  curve([[1.6, 9.0], [1.75, 9.4]], 1.3);
  paint(blob([[-1.4, 7.95], [-1.95, 8.0], [-2.1, 8.4], [-1.85, 8.85], [-1.4, 8.8], [-1.3, 8.4]]), COLORS.skin, COLORS.skinShade, 2.2);
  curve([[-1.65, 8.05], [-1.75, 8.45]], 1.3);

  // ---- 필름 알갱이: 그린 곳에만 고른 잡티 ----
  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const rand = random(9137);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const n = (rand() - 0.5) * 22;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  g.putImageData(image, 0, 0);
  return canvas;
}
