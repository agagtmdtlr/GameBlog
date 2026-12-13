import { type BufferGeometry, Group, Mesh, PlaneGeometry } from 'three';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { finish, textureOf } from './studentDesk';

/**
 * 모니터 뒤 벽에 붙인 영화 포스터 두 장 (2026-12-13 사용자 요청: 컴퓨터 뒤쪽 벽에 반지의 제왕이랑 슈퍼맨 영화 포스터).
 * 실제 포스터 그림·로고·배우 얼굴은 쓰지 않고, 방 분위기(90년대 로파이, 해 질 녘)에 맞춰 그 영화를 떠올리게 하는 팬아트를 그림판에 직접 그린다:
 * - `rings`: 해 질 녘 산맥과 불 뿜는 화산 위에 뜬 금반지
 * - `hero`: 노을 진 하늘을 날아오르는 빨간 망토 실루엣과 도시 지붕 (가슴 문장은 넣지 않는다)
 * 둘 다 흰 여백, 접었던 자국, 모서리 테이프, 바랜 종이 결, 읽히지 않는 제작진 글줄, 손글씨 `fan art` 서명을 함께 그린다. 리소스 없음.
 * 영화 제목 글자는 상표라 규칙(docs/rules.md "컨셉": 특정 회사의 이름·상표·로고는 넣지 않는다)대로 기본으로 넣지 않는다 (`POSTER.titles`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 포스터 가운데 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 벽 자리(`wall`)에 놓는다 (`deskLayout.ts`).
 * 메시 하나(그리기 호출 하나)이고 그림자는 받기만 한다.
 */
export const POSTER = {
  /** 약 36 × 53cm (옛 영화 포스터 비율 약 1 : 1.48) */
  width: 4,
  height: 5.9,
  /** 벽에서 띄운 거리 (벽면과 겹쳐 깜박이지 않게), 아래 모서리가 들뜬 만큼 */
  gap: 0.012,
  curl: 0.07,
  /** 면 나눔 (들뜸을 부드럽게) */
  segments: [6, 8] as const,
  /** 그림 크기 (px) */
  canvas: [512, 756] as const,
  /** 광택: 코팅 없는 종이 포스터 */
  roughness: 0.62,
  /** 방 빛 배율: 벽지(1.6)보다 조금 더 받아 저녁 방에서도 그림이 읽히게 */
  fill: 2,
  /** 손글씨 영화 제목을 그릴지. 제목은 상표라 사용자가 정하기 전까지 넣지 않는다 (docs/rules.md "컨셉") */
  titles: false as boolean,
} as const;

/** 포스터 그림 종류 */
export type PosterArt = 'rings' | 'hero';

export interface DeskPoster {
  readonly group: Group;
}

/** 벽에 붙인 포스터 한 장 */
export function createDeskPoster(art: PosterArt): DeskPoster {
  const map = textureOf(art === 'rings' ? drawRingsPoster() : drawHeroPoster());
  const material = finish({ map, roughness: POSTER.roughness, surface: SURFACE_KINDS.paper, boost: 1, fill: POSTER.fill });
  const mesh = new Mesh(posterGeometry(), material);
  mesh.name = `${art}Poster`;
  mesh.receiveShadow = true;
  const group = new Group();
  group.name = `${art}Poster`;
  group.add(mesh);
  return { group };
}

/** 포스터 판: 벽에서 `gap`만큼 뜨고, 아래 모서리 두 곳은 테이프가 들떠 `curl`만큼 더 들린다 */
export function posterGeometry(): BufferGeometry {
  const { width, height, gap, curl, segments } = POSTER;
  const geometry = new PlaneGeometry(width, height, segments[0], segments[1]);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / width + 0.5;
    const v = p.getY(i) / height + 0.5;
    const corner = (2 * Math.abs(u - 0.5)) ** 2;
    const bottom = (1 - v) ** 3;
    // 가운데 접힌 자국이 살짝 솟는다
    const fold = 0.008 * Math.max(0, 1 - Math.abs(u - 0.5) * 12);
    p.setZ(i, gap + curl * corner * bottom + fold);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;

/** 시드로 정해지는 0~1 난수 */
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

/** 그림판과 그림 자리 (흰 여백 안쪽) */
function sheet(): { canvas: HTMLCanvasElement; g: Ctx; W: number; H: number; art: { x: number; y: number; w: number; h: number } } {
  const [W, H] = POSTER.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#efe6d2';
  g.fillRect(0, 0, W, H);
  const m = 16;
  return { canvas, g, W, H, art: { x: m, y: m, w: W - 2 * m, h: H - 2 * m } };
}

/** 손글씨처럼 글자마다 조금씩 기울고 오르내리는 한 줄 (가운데 맞춤, 너비에 맞춰 크기를 줄인다) */
function letters(g: Ctx, text: string, cx: number, y: number, size: number, maxWidth: number, font: (size: number) => string, rand: () => number, paint: (ch: string, x: number, y: number) => void): void {
  g.font = font(size);
  const spacing = size * 0.04;
  let width = [...text].reduce((sum, ch) => sum + g.measureText(ch).width + spacing, -spacing);
  if (width > maxWidth) {
    size *= maxWidth / width;
    g.font = font(size);
    width = [...text].reduce((sum, ch) => sum + g.measureText(ch).width + size * 0.04, -size * 0.04);
  }
  let x = cx - width / 2;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  for (const ch of text) {
    const advance = g.measureText(ch).width;
    g.save();
    g.translate(x + advance / 2, y + (rand() - 0.5) * size * 0.08);
    g.rotate((rand() - 0.5) * 0.09);
    paint(ch, -advance / 2, 0);
    g.restore();
    x += advance + size * 0.04;
  }
}

/** 아래 출연진·제작진 글줄 자리 (읽히지 않는 가는 줄) */
function billing(g: Ctx, art: { x: number; y: number; w: number; h: number }, color: string, rand: () => number): void {
  g.fillStyle = color;
  const top = art.y + art.h * 0.9;
  for (let row = 0; row < 3; row++) {
    const y = top + row * art.h * 0.018;
    const span = art.w * (row === 2 ? 0.5 : 0.78);
    let x = art.x + (art.w - span) / 2;
    while (x < art.x + (art.w + span) / 2) {
      const word = art.w * (0.02 + rand() * 0.05);
      g.fillRect(x, y, Math.min(word, art.x + (art.w + span) / 2 - x), art.h * 0.006);
      x += word + art.w * 0.012;
    }
  }
}

/** 오른쪽 아래 작은 손글씨 서명: 팬이 그린 포스터 */
function signature(g: Ctx, art: { x: number; y: number; w: number; h: number }, color: string): void {
  g.save();
  g.font = `italic ${art.w * 0.045}px "Segoe Print", "Comic Sans MS", cursive`;
  g.fillStyle = color;
  g.textAlign = 'right';
  g.translate(art.x + art.w * 0.96, art.y + art.h * 0.875);
  g.rotate(-0.06);
  g.fillText('fan art', 0, 0);
  g.restore();
}

/** 바랜 종이: 따뜻한 바램, 얼룩·티, 접었던 자국(가로·세로 가운데), 가장자리 그늘, 네 모서리 테이프 */
function age(g: Ctx, W: number, H: number, rand: () => number): void {
  g.fillStyle = 'rgba(255, 214, 160, 0.1)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const light = rand() < 0.5;
    g.fillStyle = light ? `rgba(255, 248, 230, ${0.04 + rand() * 0.06})` : `rgba(60, 40, 20, ${0.03 + rand() * 0.05})`;
    const r = 0.5 + rand() * 1.6;
    g.fillRect(rand() * W, rand() * H, r, r);
  }
  for (let i = 0; i < 6; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 20 + rand() * 60;
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, 'rgba(150, 110, 60, 0.06)');
    blot.addColorStop(1, 'rgba(150, 110, 60, 0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // 접었던 자국: 밝은 줄과 그 곁 그늘
  const crease = (x0: number, y0: number, x1: number, y1: number, dx: number, dy: number) => {
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(255, 250, 235, 0.28)';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = 'rgba(40, 25, 10, 0.16)';
    g.beginPath();
    g.moveTo(x0 + dx, y0 + dy);
    g.lineTo(x1 + dx, y1 + dy);
    g.stroke();
  };
  crease(W / 2, 0, W / 2, H, 2, 0);
  crease(0, H / 2, W, H / 2, 0, 2);
  const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  edge.addColorStop(0, 'rgba(80, 50, 20, 0)');
  edge.addColorStop(1, 'rgba(80, 50, 20, 0.22)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  // 모서리 테이프 (반투명 누런 셀로판)
  for (const [x, y, turn] of [
    [0, 0, -1],
    [W, 0, 1],
    [0, H, 1],
    [W, H, -1],
  ] as const) {
    g.save();
    g.translate(x - Math.sign(x - W / 2) * 22, y - Math.sign(y - H / 2) * 22);
    g.rotate((turn * Math.PI) / 4 + (rand() - 0.5) * 0.2);
    g.fillStyle = 'rgba(244, 232, 190, 0.6)';
    g.fillRect(-34, -11, 68, 22);
    g.fillStyle = 'rgba(255, 255, 245, 0.25)';
    g.fillRect(-34, -11, 68, 4);
    g.restore();
  }
}

/** 반지의 제왕을 떠올리는 포스터: 해 질 녘 산맥, 멀리 불 뿜는 화산, 그 위 하늘에 뜬 금반지 (제목은 `POSTER.titles`일 때 금빛 손글씨) */
export function drawRingsPoster(): HTMLCanvasElement {
  const { canvas, g, W, H, art } = sheet();
  const rand = random(1954);
  const { x, y, w, h } = art;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // 하늘: 위는 짙은 남색, 산 위 지평선은 불그스름한 노을
  const sky = g.createLinearGradient(0, y, 0, y + h * 0.75);
  sky.addColorStop(0, '#141a2a');
  sky.addColorStop(0.45, '#3a2a40');
  sky.addColorStop(0.8, '#a44a34');
  sky.addColorStop(1, '#e48a46');
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255, 244, 220, ${0.3 + rand() * 0.6})`;
    const r = 0.6 + rand() * 1.2;
    g.fillRect(x + rand() * w, y + rand() * h * 0.4, r, r);
  }

  // 화산 불빛과 연기
  const peak = { x: x + w * 0.72, y: y + h * 0.56 };
  const fire = g.createRadialGradient(peak.x, peak.y, 0, peak.x, peak.y, w * 0.35);
  fire.addColorStop(0, 'rgba(255, 120, 50, 0.7)');
  fire.addColorStop(1, 'rgba(255, 90, 40, 0)');
  g.fillStyle = fire;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(40, 24, 30, 0.55)';
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.ellipse(peak.x - i * w * 0.03 + (rand() - 0.5) * 8, peak.y - i * h * 0.025, w * (0.03 + i * 0.012), h * 0.018, -0.3, 0, Math.PI * 2);
    g.fill();
  }

  // 산맥 세 겹: 먼 산(화산 포함) → 가까운 산 → 앞 언덕
  const ridge = (base: number, rough: number, color: string, extra?: (px: number) => number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + h);
    for (let i = 0; i <= 24; i++) {
      const px = x + (i / 24) * w;
      const jag = (rand() - 0.5) * rough + Math.sin(i * 1.7) * rough * 0.4;
      g.lineTo(px, y + h * base + jag - (extra ? extra(px) : 0));
    }
    g.lineTo(x + w, y + h);
    g.closePath();
    g.fill();
  };
  ridge(0.66, h * 0.05, '#3c2a36', (px) => Math.max(0, 1 - Math.abs(px - peak.x) / (w * 0.16)) * h * 0.1);
  // 화산 꼭대기 불
  g.fillStyle = '#ff7a3a';
  g.beginPath();
  g.ellipse(peak.x, peak.y + h * 0.005, w * 0.025, h * 0.008, 0, 0, Math.PI * 2);
  g.fill();
  ridge(0.74, h * 0.06, '#231a24');
  ridge(0.84, h * 0.03, '#120e14');

  // 금반지: 비스듬히 누운 두꺼운 고리와 금빛 번짐
  const ring = { x: x + w * 0.5, y: y + h * 0.43, rx: w * 0.2, ry: w * 0.11 };
  const halo = g.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, w * 0.42);
  halo.addColorStop(0, 'rgba(255, 210, 120, 0.35)');
  halo.addColorStop(1, 'rgba(255, 210, 120, 0)');
  g.fillStyle = halo;
  g.fillRect(x, y, w, h);
  const gold = g.createLinearGradient(ring.x - ring.rx, ring.y - ring.ry, ring.x + ring.rx, ring.y + ring.ry);
  gold.addColorStop(0, '#7a5212');
  gold.addColorStop(0.3, '#f6d27a');
  gold.addColorStop(0.55, '#b8862b');
  gold.addColorStop(0.75, '#fff1b8');
  gold.addColorStop(1, '#8a5e18');
  g.save();
  g.shadowColor = 'rgba(255, 200, 90, 0.9)';
  g.shadowBlur = 24;
  g.lineWidth = w * 0.055;
  g.strokeStyle = gold;
  g.beginPath();
  g.ellipse(ring.x, ring.y, ring.rx, ring.ry, -0.18, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  // 안쪽 그늘과 위 반짝임
  g.lineWidth = w * 0.012;
  g.strokeStyle = 'rgba(70, 40, 10, 0.6)';
  g.beginPath();
  g.ellipse(ring.x, ring.y + w * 0.012, ring.rx - w * 0.026, ring.ry - w * 0.024, -0.18, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  g.strokeStyle = 'rgba(255, 252, 230, 0.85)';
  g.lineWidth = w * 0.008;
  g.beginPath();
  g.ellipse(ring.x, ring.y - w * 0.01, ring.rx + w * 0.012, ring.ry + w * 0.01, -0.18, Math.PI * 1.15, Math.PI * 1.5);
  g.stroke();

  // 제목: 금빛 손글씨 세리프 두 줄 (`POSTER.titles`일 때만)
  if (POSTER.titles) ringsTitle(g, art, rand);

  billing(g, art, 'rgba(232, 200, 140, 0.55)', rand);
  signature(g, art, 'rgba(240, 210, 150, 0.7)');
  g.restore();
  age(g, W, H, rand);
  return canvas;
}

function ringsTitle(g: Ctx, { x, y, w, h }: { x: number; y: number; w: number; h: number }, rand: () => number): void {
  const serif = (size: number) => `700 ${size}px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
  const paintGold = (ch: string, px: number, py: number) => {
    g.fillStyle = 'rgba(20, 10, 6, 0.6)';
    g.fillText(ch, px + 2, py + 2);
    g.fillStyle = '#e8c56a';
    g.fillText(ch, px, py);
  };
  letters(g, 'THE LORD OF', x + w / 2, y + h * 0.1, w * 0.09, w * 0.7, serif, rand, paintGold);
  letters(g, 'THE RINGS', x + w / 2, y + h * 0.19, w * 0.15, w * 0.88, serif, rand, paintGold);
}

/** 슈퍼맨을 떠올리는 포스터: 노을 하늘로 날아오르는 빨간 망토 실루엣, 구름, 아래 도시 지붕 (가슴 문장은 없다. 제목은 `POSTER.titles`일 때 빨강·노랑 손글씨) */
export function drawHeroPoster(): HTMLCanvasElement {
  const { canvas, g, W, H, art } = sheet();
  const rand = random(1978);
  const { x, y, w, h } = art;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // 하늘: 위는 짙은 파랑, 아래로 노을빛
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#173f86');
  sky.addColorStop(0.45, '#3f7fc4');
  sky.addColorStop(0.78, '#e9b47a');
  sky.addColorStop(1, '#f2885a');
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);

  // 구름: 흐린 흰 덩이 몇 개
  g.save();
  g.filter = 'blur(6px)';
  for (let i = 0; i < 7; i++) {
    const cx = x + rand() * w;
    const cy = y + h * (0.35 + rand() * 0.4);
    g.fillStyle = `rgba(255, 244, 236, ${0.35 + rand() * 0.25})`;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(cx + (k - 1.5) * w * 0.06, cy + (rand() - 0.5) * 10, w * (0.07 + rand() * 0.05), h * 0.025, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();

  // 날아오르는 사람: 오른쪽 위로 비스듬히. 빨간 망토가 아래 왼쪽으로 펄럭이고, 파란 몸, 앞으로 뻗은 팔, 빨간 장화
  const hero = { x: x + w * 0.56, y: y + h * 0.46 };
  // 속도 줄
  g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const off = (i - 4) * w * 0.035;
    g.beginPath();
    g.moveTo(hero.x - w * 0.18 + off, hero.y + h * 0.2 + off * 0.3);
    g.lineTo(hero.x - w * 0.42 + off, hero.y + h * 0.42 + off * 0.3);
    g.stroke();
  }
  g.save();
  g.translate(hero.x, hero.y);
  g.rotate(-0.62);
  const s = w * 0.01;
  // 망토
  g.fillStyle = '#c4252b';
  g.beginPath();
  g.moveTo(-4 * s, -9 * s);
  g.bezierCurveTo(-14 * s, 6 * s, -10 * s, 22 * s, -20 * s, 36 * s);
  g.bezierCurveTo(-10 * s, 33 * s, -2 * s, 40 * s, 6 * s, 34 * s);
  g.bezierCurveTo(10 * s, 30 * s, 14 * s, 36 * s, 20 * s, 31 * s);
  g.bezierCurveTo(10 * s, 18 * s, 9 * s, 2 * s, 5 * s, -9 * s);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(80, 8, 14, 0.35)';
  g.beginPath();
  g.moveTo(-2 * s, -4 * s);
  g.bezierCurveTo(-6 * s, 12 * s, -2 * s, 24 * s, -6 * s, 33 * s);
  g.lineTo(-1 * s, 34 * s);
  g.bezierCurveTo(2 * s, 22 * s, 1 * s, 10 * s, 1 * s, -4 * s);
  g.fill();
  // 다리와 장화
  g.fillStyle = '#1f3c8c';
  g.beginPath();
  g.roundRect(-3.6 * s, 6 * s, 3.2 * s, 15 * s, 1.4 * s);
  g.roundRect(0.4 * s, 6 * s, 3.2 * s, 14 * s, 1.4 * s);
  g.fill();
  g.fillStyle = '#b81f26';
  g.beginPath();
  g.roundRect(-3.8 * s, 17 * s, 3.5 * s, 6 * s, 1.2 * s);
  g.roundRect(0.3 * s, 16 * s, 3.5 * s, 6 * s, 1.2 * s);
  g.fill();
  // 몸과 빨간 허리띠
  g.fillStyle = '#2348a0';
  g.beginPath();
  g.roundRect(-4.5 * s, -9 * s, 9 * s, 17 * s, 3.5 * s);
  g.fill();
  g.fillStyle = '#d8b43a';
  g.fillRect(-4.3 * s, 5 * s, 8.6 * s, 1.4 * s);
  // 앞으로 뻗은 팔 (주먹은 위로)
  g.fillStyle = '#2348a0';
  g.beginPath();
  g.roundRect(-1.6 * s, -24 * s, 3.4 * s, 17 * s, 1.6 * s);
  g.fill();
  g.fillStyle = '#e3b48e';
  g.beginPath();
  g.arc(0.1 * s, -24.5 * s, 2 * s, 0, Math.PI * 2);
  g.fill();
  // 머리 (뒤에서 본 검은 머리)
  g.fillStyle = '#e3b48e';
  g.beginPath();
  g.arc(-3.4 * s, -11.5 * s, 3.2 * s, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#16141c';
  g.beginPath();
  g.arc(-3.9 * s, -12.2 * s, 3.1 * s, Math.PI * 0.75, Math.PI * 2.05);
  g.fill();
  g.restore();

  // 도시 지붕: 아래 노을 앞 짙은 남색 빌딩, 창마다 노란 불빛
  const ground = y + h * 0.83;
  let bx = x - 4;
  while (bx < x + w) {
    const bw = w * (0.06 + rand() * 0.08);
    const bh = h * (0.08 + rand() * 0.16);
    g.fillStyle = rand() < 0.5 ? '#1c2a44' : '#24334f';
    g.fillRect(bx, ground - bh, bw, h - (ground - bh - y));
    if (rand() < 0.3) g.fillRect(bx + bw * 0.45, ground - bh - h * 0.03, bw * 0.08, h * 0.03);
    for (let wy = ground - bh + 6; wy < y + h - 6; wy += 9) {
      for (let wx = bx + 4; wx < bx + bw - 4; wx += 7) {
        if (rand() < 0.35) {
          g.fillStyle = `rgba(255, 214, 120, ${0.5 + rand() * 0.4})`;
          g.fillRect(wx, wy, 3, 4);
        }
      }
    }
    bx += bw + 1;
  }

  // 제목: 빨강에 노란 테두리, 굵은 손글씨 (`POSTER.titles`일 때만)
  if (POSTER.titles) heroTitle(g, art, rand);

  billing(g, art, 'rgba(255, 240, 220, 0.6)', rand);
  signature(g, art, 'rgba(255, 245, 230, 0.75)');
  g.restore();
  age(g, W, H, rand);
  return canvas;
}

function heroTitle(g: Ctx, { x, y, w, h }: { x: number; y: number; w: number; h: number }, rand: () => number): void {
  const bold = (size: number) => `900 ${size}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`;
  letters(g, 'SUPERMAN', x + w / 2, y + h * 0.16, w * 0.16, w * 0.9, bold, rand, (ch, px, py) => {
    g.lineJoin = 'round';
    g.lineWidth = w * 0.022;
    g.strokeStyle = '#13235a';
    g.strokeText(ch, px + 3, py + 3);
    g.strokeStyle = '#f6c945';
    g.strokeText(ch, px, py);
    g.fillStyle = '#d8262b';
    g.fillText(ch, px, py);
  });
}
