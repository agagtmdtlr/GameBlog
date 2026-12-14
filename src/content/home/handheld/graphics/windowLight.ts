import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, Matrix4, Vector3 } from 'three';
import type { LightMask } from '../../../../lib/shading';
import { POSE } from '../layout';
import { profiler } from '../../../../lib/profiler';

/**
 * 왼쪽 벽 창으로 드는 노을빛 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽의 창으로 빛이 든다. 반쯤 친 커튼).
 * 전에는 창 없이 블라인드 줄무늬 그림을 해 방향으로 비췄다 (2026-11-30~12-13).
 *
 * 빛 가림 그림은 창 구멍(창틀·창짝 막대·커튼)을 창 면에서 그린 것이다. 책상 판 좌표의 한 점을 해 쪽으로 곧게 거슬러
 * 창 면(`wallX`)에 닿은 자리로 그림을 읽으므로, 방 안 어디에 닿는 빛이든 실제 창 모양을 따른다 (해가 멀어 빛이 나란하다).
 * 커튼은 빛을 조금 비쳐(`transmit`) 커튼 그늘도 아주 검지는 않다. 소품끼리의 그림자는 따로 깊이 그림(`sunShadow.ts`)이 맡는다.
 * 판 좌표: x 오른쪽, y 안쪽(벽 쪽), z 위, 책상 윗면 z = 0. 월드 1 = 9cm.
 */
export const WINDOW = {
  /** 왼쪽 벽 안쪽 면 x, 벽 두께 */
  wallX: -8.6,
  thickness: 1.8,
  /** 창 구멍 (판 좌표 y 앞뒤, z 아래위). 약 120 × 117cm, 창턱은 책상 윗면보다 13cm 위 */
  y: [-11, 2.5],
  z: [1.5, 14.5],
  /**
   * 미닫이 창틀 (`deskWindow.ts`): 벽 안쪽 면에서 들어간 깊이 범위(방 쪽 끝, 바깥 끝), 구멍 안쪽으로 나온 너비,
   * 홈 바닥까지 판 두께, 홈 사이 칸막이·양쪽 턱 두께. 칸막이로 나뉜 두 홈에 창짝이 하나씩 끼워진다.
   */
  frame: { depth: [0.4, 1.6], width: 0.42, base: 0.22, fin: 0.12 },
  /**
   * 창짝: 두께, 선대(세로)·윗막대·아랫막대 너비, 가운데서 겹치는 선대 너비, 둘레 홈 바닥과의 틈,
   * 열린 몫 (0 닫힘 ~ 1 끝까지: 바깥 홈의 앞 짝이 뒤 짝 뒤로 밀려 들어간 몫. 2026-12-13 사용자 요청: 창을 열어 둔다)
   */
  sash: { depth: 0.34, stile: 0.4, top: 0.4, bottom: 0.5, meeting: 0.42, tuck: 0.02, open: 1 },
  /**
   * 창턱 (`deskWindow.ts`): 벽 안쪽 면에서 방 쪽으로 나온 길이, 두께, 창 구멍 앞뒤로 더 나온 길이(몰딩 밖으로 조금 더),
   * 윗면이 창 구멍 아래 끝보다 높은 만큼. 커튼이 창턱 앞으로 걸쳐 내려간다.
   */
  sill: { reach: 0.55, height: 0.24, overhang: 0.75, rise: 0.12 },
  /**
   * 커튼 (반쯤 친): 봉 높이, 아랫단 높이, 걸린 자리 x(벽에서 띄움), 폭 자락들(y 범위, 주름 간격·깊이).
   * 앞쪽 자락은 창의 앞 절반쯤을 가리고, 뒤 자락은 창 뒤 끝에 모아 둔다.
   */
  curtain: {
    rodZ: 15.6,
    hemZ: 0.6,
    x: -7.95,
    panels: [
      { y: [-11.8, -5.6], fold: 1.4, depth: 0.32 },
      { y: [1.0, 3.6], fold: 0.7, depth: 0.38 },
    ],
    /** 커튼을 지나는 빛의 몫 (0 다 가림 ~ 1 다 통과) */
    transmit: 0.1,
    /**
     * 커튼 뒤 창 구멍 그림의 가장자리 흐림 (그림 크기에 대한 몫). 창틀은 커튼에서 한 뼘쯤 떨어져 있어
     * 커튼에 비친 창틀·창짝 막대 그림자가 책상의 것보다 번진다.
     */
    behindBlur: 0.02,
  },
  /** 빛 무늬 가장자리 흐림 (그림 픽셀, 1024 기준). 해가 원판이라 창틀 그림자 가장자리가 조금 번진다 */
  blur: 4,
} as const;

/**
 * 방 안쪽 면 (판 좌표). 왼쪽은 창 벽, 뒤는 책상이 붙은 벽, 바닥은 책상 다리 끝(`studentDesk.ts`의 `DESK.height`).
 * 약 2.8 × 2.7m, 천장 높이 2.4m. 앞 벽은 메인 카메라 뒤에 있다.
 */
export const ROOM = {
  left: WINDOW.wallX,
  right: 19.5,
  back: 4.25,
  front: -26,
  floor: -8.3,
  ceiling: 18.4,
} as const;

/**
 * 해가 있는 쪽 (판 좌표, 정규화). 왼쪽 앞에서 낮게(약 22°) 들어와 빛이 책상을 오른쪽 뒤로 비스듬히 가로질러 뒤 벽에 닿는다.
 * 월드 방향은 `duskRoom.ts`의 `DUSK.sunDirection`이다.
 */
export const SUN_ON_DESK = new Vector3(-0.871, -0.317, 0.375).normalize();

/** 그림이 덮는 창 면 범위: 창 구멍 둘레에 여백을 두어 커튼 자락이 다 들어오게 한다 */
const MARGIN = 1.5;
const AREA = {
  y: [WINDOW.y[0] - MARGIN, WINDOW.y[1] + MARGIN],
  z: [WINDOW.z[0] - MARGIN, WINDOW.z[1] + MARGIN],
} as const;
const SIZE = 1024;

/** 미닫이 창짝 하나: 두께 가운데 x, 바깥 끝 y·z 범위 (판 좌표), 가운데서 다른 짝과 겹치는 쪽 */
export interface Sash {
  readonly x: number;
  readonly y: readonly [number, number];
  readonly z: readonly [number, number];
  readonly meets: 'front' | 'back';
}

/**
 * 창짝 두 개: 바깥 홈에 앞(y 작은 쪽) 짝, 안쪽 홈에 뒤 짝. 닫히면 둘은 창 가운데서 겹치는 선대 너비만큼 겹친다.
 * 위아래·양옆 끝은 창틀 홈 칸막이 뒤로 들어가 있고, 홈 바닥과는 `tuck`만큼 뜬다.
 * 앞 짝은 `sash.open`만큼 뒤로 밀려 있다: 끝까지 열면 뒤 짝 바로 뒤(창 밖 쪽)에 포개지고 창 앞 절반이 트인다.
 */
export function windowSashes(open: number = WINDOW.sash.open): readonly [Sash, Sash] {
  const { frame, sash } = WINDOW;
  const inner = WINDOW.wallX - frame.depth[0];
  const outer = WINDOW.wallX - frame.depth[1];
  const channel = (frame.depth[1] - frame.depth[0] - 3 * frame.fin) / 2;
  const z = [WINDOW.z[0] + frame.base + sash.tuck, WINDOW.z[1] - frame.base - sash.tuck] as const;
  const mid = (WINDOW.y[0] + WINDOW.y[1]) / 2;
  const front = [WINDOW.y[0] + frame.base + sash.tuck, mid + sash.meeting / 2] as const;
  const back = [mid - sash.meeting / 2, WINDOW.y[1] - frame.base - sash.tuck] as const;
  const slide = Math.min(1, Math.max(0, open)) * (back[1] - front[1]);
  return [
    { x: outer + frame.fin + channel / 2, y: [front[0] + slide, front[1] + slide], z, meets: 'back' },
    { x: inner - frame.fin - channel / 2, y: back, z, meets: 'front' },
  ];
}

/**
 * 열린 창의 트인 자리 (판 좌표 y·z): 창틀 안쪽 가장자리부터 밀려 간 앞 짝의 앞 끝까지. 닫혀 있으면 y 범위가 비어 있다(앞 끝 ≤ 뒤 끝).
 * 바람(`deskCurtain.ts`의 `windAt`)이 이 자리로 든다.
 */
export function windowOpening(): { y: [number, number]; z: [number, number] } {
  const { width } = WINDOW.frame;
  return {
    y: [WINDOW.y[0] + width, windowSashes()[0].y[0]],
    z: [WINDOW.z[0] + width, WINDOW.z[1] - width],
  };
}

/** 창짝 유리가 보이는 자리 (막대 안쪽 y·z 범위) */
export function sashGlass(s: Sash): { y: [number, number]; z: [number, number] } {
  const { stile, top, bottom, meeting } = WINDOW.sash;
  return {
    y: [s.y[0] + (s.meets === 'front' ? meeting : stile), s.y[1] - (s.meets === 'back' ? meeting : stile)],
    z: [s.z[0] + bottom, s.z[1] - top],
  };
}

/** 판 좌표 한 점을 해 쪽으로 거슬러 창 면(x = wallX)에 닿은 y·z */
export function toWindowPlane(point: Vector3, sun: Vector3 = SUN_ON_DESK): [number, number] {
  const s = (WINDOW.wallX - point.x) / sun.x;
  return [point.y + s * sun.y, point.z + s * sun.z];
}

/** 창 면 y·z → 그림 픽셀 (z가 위: 캔버스는 아래로 자라고 텍스처가 뒤집어 읽는다) */
const pixelU = (y: number, size: number) => ((y - AREA.y[0]) / (AREA.y[1] - AREA.y[0])) * size;
const pixelV = (z: number, size: number) => (1 - (z - AREA.z[0]) / (AREA.z[1] - AREA.z[0])) * size;

/**
 * 창 구멍과 창짝 (해 원판만큼 가장자리가 번진다). 커튼 그늘은 따로 그려 곱한다 (`composeMask`).
 * 창틀 안쪽 트인 자리를 밝게 칠한 뒤 창짝마다 막대 테(바깥 끝 − 유리 자리)를 검게 덮는다. 열린 창은 트인 자리에 막대가 없고,
 * 포개진 두 짝은 막대가 각자 그늘을 진다.
 */
function drawWindowHole(size: number, blur: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const px = (y: number) => pixelU(y, size);
  const pz = (z: number) => pixelV(z, size);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.filter = `blur(${blur}px)`;

  // 창틀·창짝마다 벽 안쪽 면에서 들어간 깊이가 달라 그만큼 창 면으로 거슬러 옮긴다
  const rect = (y: readonly [number, number], z: readonly [number, number], [dy, dz]: [number, number]) =>
    [px(y[0] + dy), pz(z[1] + dz), px(y[1] + dy) - px(y[0] + dy), pz(z[0] + dz) - pz(z[1] + dz)] as const;
  /** 바깥 사각 안, 안쪽 사각 밖을 검게 (안쪽 사각이 없으면 그림 전체가 바깥) */
  const ring = (outer: Parameters<typeof rect> | null, inner: Parameters<typeof rect>) => {
    ctx.beginPath();
    if (outer) ctx.rect(...rect(...outer));
    else ctx.rect(0, 0, size, size);
    ctx.rect(...rect(...inner));
    ctx.fill('evenodd');
  };
  // 창틀 안쪽 가장자리 안을 밝게 칠하고 그 밖을 가린다 (창틀 방 쪽 끝과 바깥 끝 둘 다).
  // 그림 끝까지 덮는 검은 테는 흐림에 가장자리가 비쳐도 바탕이 검어 밝아지지 않는다.
  const w = WINDOW.frame.width;
  const clear = { y: [WINDOW.y[0] + w, WINDOW.y[1] - w] as const, z: [WINDOW.z[0] + w, WINDOW.z[1] - w] as const };
  const frameAt = WINDOW.frame.depth.map((depth) => toWindowPlane(new Vector3(WINDOW.wallX - depth, 0, 0)));
  ctx.fillStyle = '#fff';
  ctx.fillRect(...rect(clear.y, clear.z, [(frameAt[0][0] + frameAt[1][0]) / 2, (frameAt[0][1] + frameAt[1][1]) / 2]));
  ctx.fillStyle = '#000';
  for (const at of frameAt) ring(null, [clear.y, clear.z, at]);
  // 창짝 막대 (가운데 겹친 선대 포함)
  for (const sash of windowSashes()) {
    const glass = sashGlass(sash);
    const at = toWindowPlane(new Vector3(sash.x, 0, 0));
    ring([sash.y, sash.z, at], [glass.y, glass.z, at]);
  }
  // 빛은 벽 구멍의 방 쪽 면과 바깥 면을 둘 다 지나야 든다: 두 구멍 밖을 가린다
  for (const x of [WINDOW.wallX, WINDOW.wallX - WINDOW.thickness]) ring(null, [WINDOW.y, WINDOW.z, toWindowPlane(new Vector3(x, 0, 0))]);
  ctx.filter = 'none';
  return canvas;
}

/**
 * 커튼 그늘을 그릴 자락 한 장: 격자 점의 자리 (판 좌표, x는 `WINDOW.curtain.x`에서 잰 몫, 점 k = j × (columns + 1) + i, j 0 아랫단 ~ rows 봉).
 * 주름마다 비치는 몫은 바람 없는 봉 줄 y(`restY`)를 자락 앞 끝(`from`)에서 주름 간격(`fold`)으로 잰 자리로 정한다 (천과 함께 움직인다).
 */
export interface CurtainShadow {
  readonly columns: number;
  readonly rows: number;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly z: ArrayLike<number>;
  readonly restY: ArrayLike<number>;
  readonly from: number;
  readonly fold: number;
}

/** 바람 없이 늘어진 자락들 (봉 줄과 아랫단 줄만): 커튼이 움직이기 전, 움직임 줄이기일 때의 그늘 */
function restCurtainShadows(): CurtainShadow[] {
  const { rodZ, hemZ, panels } = WINDOW.curtain;
  return panels.map((panel) => {
    const columns = Math.max(1, Math.round((panel.y[1] - panel.y[0]) / 0.5));
    const y: number[] = [];
    const z: number[] = [];
    for (const height of [hemZ, rodZ]) {
      for (let i = 0; i <= columns; i++) {
        y.push(panel.y[0] + ((panel.y[1] - panel.y[0]) * i) / columns);
        z.push(height);
      }
    }
    return { columns, rows: 1, x: new Array(y.length).fill(0), y, z, restY: y, from: panel.y[0], fold: panel.fold };
  });
}

/** 커튼 한 줄을 띠 몇 개로 나눠 그린다 (주름 하나를 고르게 몇 띠로 나누는 수) */
const STRIPS_PER_CELL = 4;

/**
 * 커튼 그늘 그림: 흰 바탕에 자락마다 빛이 비치는 몫(`transmit`, 주름마다 조금 다르다)을 칠한다.
 * 자락 점을 해 쪽으로 거슬러 창 면에 옮겨, 세로 띠(성긴 칸 하나를 `STRIPS_PER_CELL`개로 나눈)마다 다각형으로 그린다.
 */
function drawCurtainLayer(canvas: HTMLCanvasElement, panels: readonly CurtainShadow[]): void {
  const size = canvas.width;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  const { x: hangX, transmit } = WINDOW.curtain;
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  for (const panel of panels) {
    const stride = panel.columns + 1;
    const top = panel.rows * stride;
    // 격자 줄 j의 가로 자리 u(성긴 칸 단위)를 창 면 그림 픽셀로
    const at = (u: number, j: number): [number, number] => {
      const i0 = Math.min(Math.floor(u), panel.columns - 1);
      const f = u - i0;
      const k = j * stride + i0;
      const x = hangX + panel.x[k] + (panel.x[k + 1] - panel.x[k]) * f;
      const y = panel.y[k] + (panel.y[k + 1] - panel.y[k]) * f;
      const z = panel.z[k] + (panel.z[k + 1] - panel.z[k]) * f;
      // 판 좌표 → 창 면 (`toWindowPlane`과 같다)
      const s = WINDOW.wallX - x;
      return [pixelU(y + a * s, size), pixelV(z + b * s, size)];
    };
    const strips = panel.columns * STRIPS_PER_CELL;
    for (let n = 0; n < strips; n++) {
      const u0 = n / STRIPS_PER_CELL;
      const u1 = (n + 1) / STRIPS_PER_CELL;
      const um = (u0 + u1) / 2;
      const i0 = Math.min(Math.floor(um), panel.columns - 1);
      const restY = panel.restY[top + i0] + (panel.restY[top + i0 + 1] - panel.restY[top + i0]) * (um - i0);
      const k = transmit * (0.7 + 0.3 * Math.cos(((restY - panel.from) / panel.fold) * Math.PI * 2));
      const g = Math.round(255 * k);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.beginPath();
      for (let j = 0; j <= panel.rows; j++) {
        const [px, pz] = at(u0, j);
        if (j === 0) ctx.moveTo(px, pz);
        else ctx.lineTo(px, pz);
      }
      // 띠 사이 이음매가 비치지 않게 다음 띠 쪽으로 조금 겹친다
      for (let j = panel.rows; j >= 0; j--) {
        const [px, pz] = at(Math.min(u1 + 0.05, panel.columns), j);
        ctx.lineTo(px, pz);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * 창밖 나뭇가지·잎 그늘 (`outsideView.ts`, 2026-12-13 사용자 요청: 창밖 나뭇가지의 잎 그림자가 책상·벽에 진다).
 * 잎은 테두리 `leafPoints`점(꼭짓점 판 좌표 xyz씩), 가지는 두 점 마디와 굵기다. 커튼 그늘 그림 위에 곱해 그린다.
 */
export interface LeafShadow {
  readonly leaves: ArrayLike<number>;
  readonly leafPoints: number;
  readonly twigs: ArrayLike<number>;
  readonly twigWidth: ArrayLike<number>;
  /** 잎·가지가 가리는 빛의 몫 (0 ~ 1) */
  readonly opacity: number;
}

/** 잎·가지 점을 해 쪽으로 거슬러 창 면에 옮겨 그늘 그림에 곱해 칠한다 */
function drawLeafLayer(canvas: HTMLCanvasElement, shadow: LeafShadow): void {
  const size = canvas.width;
  const ctx = canvas.getContext('2d')!;
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  const at = (list: ArrayLike<number>, i: number): [number, number] => {
    const s = WINDOW.wallX - list[i];
    return [pixelU(list[i + 1] + a * s, size), pixelV(list[i + 2] + b * s, size)];
  };
  const g = Math.round(255 * (1 - shadow.opacity));
  const shade = `rgb(${g},${g},${g})`;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = shade;
  ctx.strokeStyle = shade;
  ctx.lineCap = 'round';
  const unit = size / (AREA.y[1] - AREA.y[0]);
  for (let i = 0; i < shadow.twigWidth.length; i++) {
    const [x0, y0] = at(shadow.twigs, i * 6);
    const [x1, y1] = at(shadow.twigs, i * 6 + 3);
    ctx.lineWidth = Math.max(1, shadow.twigWidth[i] * unit);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  const stride = shadow.leafPoints * 3;
  for (let i = 0; i + stride <= shadow.leaves.length; i += stride) {
    ctx.beginPath();
    for (let k = 0; k < shadow.leafPoints; k++) {
      const [x, y] = at(shadow.leaves, i + k * 3);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** 창빛 가림 그림 = 창 구멍 × 흐린 커튼·잎 그늘 (커튼은 창틀보다 앞에 걸려 그늘이 조금 더 번진다) */
function composeMask(target: HTMLCanvasElement, hole: HTMLCanvasElement, layer: HTMLCanvasElement, blur: number): void {
  const ctx = target.getContext('2d')!;
  ctx.globalCompositeOperation = 'copy';
  ctx.filter = 'none';
  ctx.drawImage(hole, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(layer, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
}

let mask: LightMask | null = null;
let behindCurtain: LightMask | null = null;
/** 커튼 그늘을 다시 그릴 때 쓰는 창 구멍 그림과 커튼 그림 (처음 다시 그릴 때 만든다) */
let holeCanvas: HTMLCanvasElement | null = null;
let layerCanvas: HTMLCanvasElement | null = null;
/** 마지막으로 그린 커튼 자락과 창밖 잎 (그늘 그림은 둘을 함께 다시 그린다), 잎이 바뀌어 아직 합치지 않았는지 */
let curtainPanels: readonly CurtainShadow[] | null = null;
let leafShadow: LeafShadow | null = null;
let leavesPending = false;

/** 커튼 그늘 그림(흰 바탕) 위에 창밖 잎 그늘을 곱해 그린다 */
function drawShadowLayer(canvas: HTMLCanvasElement): void {
  drawCurtainLayer(canvas, curtainPanels ?? restCurtainShadows());
  if (leafShadow) drawLeafLayer(canvas, leafShadow);
}

const maskTexture = (canvas: HTMLCanvasElement): CanvasTexture => {
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  return texture;
};

const blankCanvas = (size: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
};

/** 책상 장면이 함께 쓰는 창빛 가림 그림 (처음 부를 때 만든다). 행렬은 월드 자리 → 그림 자리 */
export function windowLightMask(): LightMask {
  if (mask) return mask;
  // 창 구멍은 커튼 그늘과 함께 한 번 더 흐렸던 예전 그림과 같게 √2배 흐린다 (가우스 흐림 두 번 = √2배 한 번)
  holeCanvas = drawWindowHole(SIZE, WINDOW.blur * Math.SQRT2);
  layerCanvas = blankCanvas(SIZE);
  drawShadowLayer(layerCanvas);
  leavesPending = false;
  const canvas = blankCanvas(SIZE);
  composeMask(canvas, holeCanvas, layerCanvas, WINDOW.blur);
  mask = { texture: maskTexture(canvas), matrix: maskMatrix() };
  return mask;
}

/**
 * 바람에 움직인 커튼으로 창빛 가림 그림의 커튼 그늘을 다시 그린다 (`deskCurtain.ts`, 2026-12-13 휘날리는 커튼).
 * 그림을 함께 쓰는 재질·먼지가 다 따라간다. 그림을 아직 안 만들었으면 아무것도 하지 않는다.
 */
export function animateCurtainShadow(panels: readonly CurtainShadow[]): void {
  curtainPanels = panels;
  redrawMask();
}

/**
 * 창밖 잎·가지가 움직였다 (`outsideView.ts`). 그림은 `flushWindowMask`나 다음 커튼 그늘과 함께 한 번에 다시 합친다
 * (커튼과 잎이 한 프레임에 함께 움직여도 그림을 두 번 흐리지 않는다). 그림을 아직 안 만들었으면 만들 때 넣는다.
 */
export function animateLeafShadow(shadow: LeafShadow): void {
  leafShadow = shadow;
  leavesPending = true;
}

/** 잎 그늘이 바뀌었으면 창빛 가림 그림을 다시 합친다 */
export function flushWindowMask(): void {
  if (leavesPending) redrawMask();
}

function redrawMask(): void {
  const target = mask;
  const hole = holeCanvas;
  const layer = layerCanvas;
  if (!target || !hole || !layer) return;
  // 프로파일러 구간 `winlight` (docs/lib/profiler.md "구간 시간"). 끄면 그늘 그림이 멈춘다. GPU로 올리는 일은 다음 장면 그리기(`scene`)에 든다.
  profiler.time('winlight', () => {
    drawShadowLayer(layer);
    leavesPending = false;
    composeMask(target.texture.image as HTMLCanvasElement, hole, layer, WINDOW.blur);
    target.texture.needsUpdate = true;
  });
}

/**
 * 커튼이 받는 뒤쪽 빛의 가림 그림: 창 구멍과 창짝만 있고 커튼은 없다 (천이 제 뒤에서 든 빛을 비쳐 낸다, `deskCurtain.ts`의 비침).
 * 커튼 뒤가 창이면 밝고 벽이면 어둡다. 가장자리만 보면 되어 작게(256²) 그린다. 행렬은 `windowLightMask`와 같은 자리다.
 */
export function curtainLightMask(): LightMask {
  if (behindCurtain) return behindCurtain;
  const size = 256;
  behindCurtain = { texture: maskTexture(drawWindowHole(size, size * WINDOW.curtain.behindBlur)), matrix: windowLightMask().matrix };
  return behindCurtain;
}

/** 월드 자리 → 창빛 그림 자리 (xy 0~1) */
function maskMatrix(): Matrix4 {
  // 판 좌표 p: 창 면 y = p.y + a (wallX − p.x), z = p.z + b (wallX − p.x) (a = sun.y / sun.x, b = sun.z / sun.x)
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  const w = WINDOW.wallX;
  const ku = 1 / (AREA.y[1] - AREA.y[0]);
  const kv = 1 / (AREA.z[1] - AREA.z[0]);
  const onDesk = new Matrix4().set(
    -a * ku, ku, 0, (a * w - AREA.y[0]) * ku,
    -b * kv, 0, kv, (b * w - AREA.z[0]) * kv,
    0, 0, 0, 0,
    0, 0, 0, 1,
  );
  // 월드 → 판 좌표: 책상 판은 x축으로 −tiltX 눕혀 있다 (`deskScene.ts`)
  return onDesk.multiply(new Matrix4().makeRotationX(POSE.tiltX));
}
