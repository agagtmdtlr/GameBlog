/**
 * 왼쪽 모니터의 로파이 반복 그림 (2026-12-13 사용자 요청: "lofi에 어울리는 gif를 반복 재생", docs/content/home/crtMonitor.md "로파이 반복 그림").
 * 남의 GIF 대신 직접 그린 픽셀 그림이다: 비 내리는 밤, 창밖 도시 불빛과 달, 창턱에서 자는 고양이와 김 나는 머그.
 * 리소스 없이 작은 캔버스(`LOFI.size`)에 GIF처럼 1초에 `fps`장, `frames`장마다 처음으로 돌아가게 그린다.
 * 왼쪽 모니터가 이 캔버스를 미리 보기처럼 받아 CRT 느낌을 얹는다 (`DeskMonitor.show`·`frameChanged`).
 *
 * 모든 움직임은 장 번호만으로 정해지고 `frames`장 주기로 되풀이된다 (빗방울은 한 바퀴에 화면 높이의 정수 배만큼 떨어진다).
 */
export const LOFI = {
  /** 캔버스 크기 (픽셀, 4:3) */
  size: [160, 120] as const,
  /** 1초에 몇 장 */
  fps: 8,
  /** 한 바퀴 장 수 (4초) */
  frames: 32,
  /** 빗방울 수 */
  drops: 46,
  /** 창틀 안쪽 (창밖이 보이는 곳): 왼쪽, 위, 오른쪽, 창턱 윗면 */
  window: { left: 10, top: 8, right: 150, sill: 92 },
} as const;

/** 시각(초) → 지금 장 번호 (0 ~ frames − 1) */
export function lofiFrame(seconds: number): number {
  const frame = Math.floor(seconds * LOFI.fps) % LOFI.frames;
  return frame < 0 ? frame + LOFI.frames : frame;
}

/** 같은 그림이 늘 같게 나오도록 씨앗으로 정하는 난수 (0 ~ 1) */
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

interface Drop {
  x: number;
  y: number;
  /** 한 바퀴에 창 높이의 몇 배를 떨어지는지 (정수라 되풀이가 이어진다) */
  laps: number;
  length: number;
}

const DROPS: Drop[] = (() => {
  const next = random(7);
  return Array.from({ length: LOFI.drops }, () => ({
    x: next(),
    y: next(),
    laps: 2 + Math.floor(next() * 3),
    length: 3 + Math.floor(next() * 4),
  }));
})();

/** 빗방울 머리 자리 (창 안쪽 0~1 좌표). 비는 오른쪽 아래로 살짝 비스듬하다 */
export function dropPositions(frame: number): { x: number; y: number; length: number }[] {
  const t = (((frame % LOFI.frames) + LOFI.frames) % LOFI.frames) / LOFI.frames;
  return DROPS.map((d) => {
    const fall = (d.y + t * d.laps) % 1;
    return { x: (d.x + fall * 0.08) % 1, y: fall, length: d.length };
  });
}

/** 건물: 왼쪽 x, 너비, 높이 (창턱에서), 앞(1)·뒤(0) 줄 */
const BUILDINGS = (() => {
  const next = random(21);
  const list: { x: number; width: number; height: number; front: boolean; seed: number }[] = [];
  for (const front of [false, true]) {
    let x = LOFI.window.left - 4;
    while (x < LOFI.window.right) {
      const width = (front ? 12 : 9) + Math.floor(next() * (front ? 14 : 10));
      const height = (front ? 22 : 38) + Math.floor(next() * (front ? 22 : 30));
      list.push({ x, width, height, front, seed: Math.floor(next() * 1e6) });
      x += width + (front ? 2 + Math.floor(next() * 4) : 0);
    }
  }
  return list;
})();

const STARS = (() => {
  const next = random(5);
  return Array.from({ length: 18 }, () => ({ x: next(), y: next() * 0.45, phase: Math.floor(next() * LOFI.frames) }));
})();

const COLORS = {
  skyTop: '#16132e',
  skyBottom: '#463062',
  moon: '#f4e6c8',
  far: '#2a2148',
  near: '#1a1530',
  lit: ['#ffcf7a', '#ff9f8a', '#9fd8e8'],
  rain: 'rgba(170, 205, 235, 0.55)',
  frame: '#2b2230',
  frameEdge: '#3d3140',
  sill: '#5b4436',
  sillTop: '#7a5c47',
  wall: '#221c2a',
  cat: '#121018',
  catEar: '#1c1824',
  mug: '#e7d9c3',
  mugBand: '#d9826b',
  steam: 'rgba(235, 230, 245, 0.45)',
  glow: 'rgba(255, 180, 140, 0.10)',
} as const;

/** 한 장을 그린다 (캔버스 크기 `LOFI.size`) */
export function drawLofiFrame(g: CanvasRenderingContext2D, frame: number): void {
  const [width, height] = LOFI.size;
  const { left, top, right, sill } = LOFI.window;
  const f = ((frame % LOFI.frames) + LOFI.frames) % LOFI.frames;
  g.imageSmoothingEnabled = false;

  // 방 벽 (창 둘레)
  g.fillStyle = COLORS.wall;
  g.fillRect(0, 0, width, height);

  // 창밖 하늘
  const sky = g.createLinearGradient(0, top, 0, sill);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(1, COLORS.skyBottom);
  g.fillStyle = sky;
  g.fillRect(left, top, right - left, sill - top);
  // 창밖 것(별, 달, 도시, 비)은 창 안쪽에만 그린다
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, sill - top);
  g.clip();

  // 별: 장마다 몇 개만 깜빡인다
  for (const s of STARS) {
    const on = (f + s.phase) % 16 !== 0;
    g.fillStyle = on ? 'rgba(255, 245, 220, 0.8)' : 'rgba(255, 245, 220, 0.25)';
    g.fillRect(Math.floor(left + s.x * (right - left)), Math.floor(top + 2 + s.y * (sill - top)), 1, 1);
  }

  // 초승달
  g.fillStyle = COLORS.moon;
  g.beginPath();
  g.arc(right - 26, top + 16, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = sky;
  g.beginPath();
  g.arc(right - 22, top + 13, 7, 0, Math.PI * 2);
  g.fill();

  // 도시: 뒤 줄은 옅게, 앞 줄은 짙게. 불 켜진 창은 건물마다 정해지고 몇 개는 바퀴마다 한 번 꺼졌다 켜진다
  for (const b of BUILDINGS) {
    const y = sill - b.height;
    g.fillStyle = b.front ? COLORS.near : COLORS.far;
    g.fillRect(b.x, y, b.width, b.height);
    const next = random(b.seed);
    for (let wy = y + 3; wy < sill - 3; wy += 4) {
      for (let wx = b.x + 2; wx < b.x + b.width - 2; wx += 3) {
        const roll = next();
        if (roll > (b.front ? 0.3 : 0.18)) continue;
        const color = COLORS.lit[Math.floor(next() * COLORS.lit.length)];
        const blink = Math.floor(next() * LOFI.frames * 3);
        if (blink < LOFI.frames && Math.abs(f - blink) < 3) continue;
        g.fillStyle = color;
        g.globalAlpha = b.front ? 0.9 : 0.55;
        g.fillRect(wx, wy, 1, 2);
        g.globalAlpha = 1;
      }
    }
  }

  // 비
  g.strokeStyle = COLORS.rain;
  g.lineWidth = 1;
  g.beginPath();
  for (const d of dropPositions(f)) {
    const x = Math.floor(left + d.x * (right - left)) + 0.5;
    const y = Math.floor(top + d.y * (sill - top + d.length) - d.length);
    g.moveTo(x, y);
    g.lineTo(x + 1, y + d.length);
  }
  g.stroke();
  g.restore();

  // 창틀: 바깥 테두리와 가운데 세로 살
  g.fillStyle = COLORS.frame;
  g.fillRect(left - 4, top - 4, right - left + 8, 4);
  g.fillRect(left - 4, top, 4, sill - top);
  g.fillRect(right, top, 4, sill - top);
  g.fillRect(Math.floor((left + right) / 2) - 1, top, 3, sill - top);
  g.fillStyle = COLORS.frameEdge;
  g.fillRect(left, top, right - left, 1);

  // 창턱
  g.fillStyle = COLORS.sillTop;
  g.fillRect(left - 8, sill, right - left + 16, 3);
  g.fillStyle = COLORS.sill;
  g.fillRect(left - 6, sill + 3, right - left + 12, 6);
  // 창턱 아래 방 안의 따뜻한 빛
  g.fillStyle = COLORS.glow;
  g.fillRect(0, sill + 9, width, height - sill - 9);

  // 자는 고양이 (창턱 왼쪽): 숨 쉬듯 등이 한 픽셀 오르내린다
  const breath = Math.sin((f / LOFI.frames) * Math.PI * 2) > 0 ? 1 : 0;
  const cx = left + 18;
  g.fillStyle = COLORS.cat;
  g.beginPath();
  g.ellipse(cx + 10, sill - 5 - breath / 2, 12, 5 + breath / 2, 0, Math.PI, 0);
  g.fill();
  g.fillRect(cx - 2, sill - 5, 24, 5);
  // 머리와 귀
  g.beginPath();
  g.arc(cx + 23, sill - 4, 4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = COLORS.catEar;
  g.fillRect(cx + 21, sill - 9, 2, 2);
  g.fillRect(cx + 25, sill - 9, 2, 2);
  // 꼬리가 창턱 앞으로 늘어진다
  g.fillStyle = COLORS.cat;
  g.fillRect(cx - 3, sill - 2, 2, 8);
  g.fillRect(cx - 5, sill + 5, 3, 2);

  // 머그와 김 (창턱 오른쪽)
  const mx = right - 34;
  g.fillStyle = COLORS.mug;
  g.fillRect(mx, sill - 9, 9, 9);
  g.fillRect(mx + 9, sill - 7, 2, 1);
  g.fillRect(mx + 10, sill - 7, 1, 4);
  g.fillRect(mx + 9, sill - 4, 2, 1);
  g.fillStyle = COLORS.mugBand;
  g.fillRect(mx, sill - 6, 9, 2);
  g.fillStyle = COLORS.steam;
  for (let i = 0; i < 3; i++) {
    const p = ((f + (i * LOFI.frames) / 3) % LOFI.frames) / LOFI.frames;
    const sy = sill - 11 - Math.floor(p * 14);
    const sx = mx + 3 + Math.round(Math.sin(p * Math.PI * 2 + i) * 2);
    g.globalAlpha = 1 - p;
    g.fillRect(sx, sy, 2, 2);
  }
  g.globalAlpha = 1;
}

export interface LofiLoop {
  readonly canvas: HTMLCanvasElement;
  /** 시각(초)에 맞는 장을 그린다. 장이 바뀌었으면 true */
  update(seconds: number): boolean;
}

export function createLofiLoop(): LofiLoop {
  const [width, height] = LOFI.size;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  let shown = -1;
  const loop = {
    canvas,
    update(seconds: number) {
      const frame = lofiFrame(seconds);
      if (frame === shown || !g) return false;
      shown = frame;
      drawLofiFrame(g, frame);
      return true;
    },
  };
  loop.update(0);
  return loop;
}
