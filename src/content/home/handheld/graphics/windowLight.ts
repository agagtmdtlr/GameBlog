import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, Matrix4, Vector3 } from 'three';
import type { LightMask } from '../../../../lib/shading';
import { POSE } from '../layout';

/**
 * 왼쪽 벽 창으로 드는 노을빛 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽의 창으로 빛이 든다. 반쯤 친 커튼).
 * 전에는 창 없이 블라인드 줄무늬 그림을 해 방향으로 비췄다 (2026-11-30~12-13).
 *
 * 빛 가림 그림은 창 구멍(창틀·가운데 창살·커튼)을 창 면에서 그린 것이다. 책상 판 좌표의 한 점을 해 쪽으로 곧게 거슬러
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
  /** 창틀 굵기, 가운데 창살 굵기 */
  frame: 0.45,
  mullion: 0.35,
  /** 창턱: 벽 안쪽 면에서 방 쪽으로 나온 길이, 두께, 창 구멍 앞뒤로 더 나온 길이 (커튼이 창턱 앞으로 걸쳐 내려간다) */
  sill: { reach: 0.55, height: 0.22, overhang: 0.4 },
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
     * 커튼에 비친 창틀·창살 그림자가 책상의 것보다 번진다.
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

/** 판 좌표 한 점을 해 쪽으로 거슬러 창 면(x = wallX)에 닿은 y·z */
export function toWindowPlane(point: Vector3, sun: Vector3 = SUN_ON_DESK): [number, number] {
  const s = (WINDOW.wallX - point.x) / sun.x;
  return [point.y + s * sun.y, point.z + s * sun.z];
}

/** 창 면 y·z → 그림 픽셀 (z가 위: 캔버스는 아래로 자라고 텍스처가 뒤집어 읽는다) */
const pixelU = (y: number, size: number) => ((y - AREA.y[0]) / (AREA.y[1] - AREA.y[0])) * size;
const pixelV = (z: number, size: number) => (1 - (z - AREA.z[0]) / (AREA.z[1] - AREA.z[0])) * size;

/** 창 구멍과 가운데 창살 (해 원판만큼 가장자리가 번진다) */
function drawWindowHole(size: number, blur: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const px = (y: number) => pixelU(y, size);
  const pz = (z: number) => pixelV(z, size);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.filter = `blur(${blur}px)`;
  // 창틀 안쪽 구멍
  const { frame, mullion } = WINDOW;
  const y0 = WINDOW.y[0] + frame;
  const y1 = WINDOW.y[1] - frame;
  const z0 = WINDOW.z[0] + frame;
  const z1 = WINDOW.z[1] - frame;
  ctx.fillStyle = '#fff';
  ctx.fillRect(px(y0), pz(z1), px(y1) - px(y0), pz(z0) - pz(z1));
  // 가운데 세로 창살 (미닫이 두 짝이 겹치는 자리)
  const mid = (WINDOW.y[0] + WINDOW.y[1]) / 2;
  ctx.fillStyle = '#000';
  ctx.fillRect(px(mid - mullion / 2), 0, px(mid + mullion / 2) - px(mid - mullion / 2), size);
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

/** 창빛 가림 그림 = 창 구멍 × 흐린 커튼 그늘 (커튼은 창틀보다 앞에 걸려 그늘이 조금 더 번진다) */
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
  drawCurtainLayer(layerCanvas, restCurtainShadows());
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
  if (!mask || !holeCanvas || !layerCanvas) return;
  drawCurtainLayer(layerCanvas, panels);
  composeMask(mask.texture.image as HTMLCanvasElement, holeCanvas, layerCanvas, WINDOW.blur);
  mask.texture.needsUpdate = true;
}

/**
 * 커튼이 받는 뒤쪽 빛의 가림 그림: 창 구멍과 창살만 있고 커튼은 없다 (천이 제 뒤에서 든 빛을 비쳐 낸다, `deskCurtain.ts`의 비침).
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
