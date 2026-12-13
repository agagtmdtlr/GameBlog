import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, Matrix4, Vector3 } from 'three';
import type { LightMask } from '../../../../lib/shading';
import { POSE } from '../layout';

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
  /** 창짝: 두께, 선대(세로)·윗막대·아랫막대 너비, 가운데서 겹치는 선대 너비, 둘레 홈 바닥과의 틈 */
  sash: { depth: 0.34, stile: 0.4, top: 0.4, bottom: 0.5, meeting: 0.42, tuck: 0.02 },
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
 * 창짝 두 개: 바깥 홈에 앞(y 작은 쪽) 짝, 안쪽 홈에 뒤 짝. 둘은 창 가운데서 겹치는 선대 너비만큼 겹친다.
 * 위아래·양옆 끝은 창틀 홈 칸막이 뒤로 들어가 있고, 홈 바닥과는 `tuck`만큼 뜬다.
 */
export function windowSashes(): readonly [Sash, Sash] {
  const { frame, sash } = WINDOW;
  const inner = WINDOW.wallX - frame.depth[0];
  const outer = WINDOW.wallX - frame.depth[1];
  const channel = (frame.depth[1] - frame.depth[0] - 3 * frame.fin) / 2;
  const z = [WINDOW.z[0] + frame.base + sash.tuck, WINDOW.z[1] - frame.base - sash.tuck] as const;
  const mid = (WINDOW.y[0] + WINDOW.y[1]) / 2;
  return [
    { x: outer + frame.fin + channel / 2, y: [WINDOW.y[0] + frame.base + sash.tuck, mid + sash.meeting / 2], z, meets: 'back' },
    { x: inner - frame.fin - channel / 2, y: [mid - sash.meeting / 2, WINDOW.y[1] - frame.base - sash.tuck], z, meets: 'front' },
  ];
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

/** 창빛 가림 그림. `withCurtain`이 거짓이면 창 구멍·창짝만 그린다 (커튼 자신이 받는 뒤쪽 빛, `curtainLightMask`) */
function drawWindowMask(size: number = SIZE, blur: number = WINDOW.blur, withCurtain = true): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // 창 면 y·z → 그림 픽셀 (z가 위: 캔버스는 아래로 자라고 텍스처가 뒤집어 읽는다)
  const px = (y: number) => ((y - AREA.y[0]) / (AREA.y[1] - AREA.y[0])) * size;
  const pz = (z: number) => (1 - (z - AREA.z[0]) / (AREA.z[1] - AREA.z[0])) * size;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.filter = `blur(${blur}px)`;

  // 창짝 두 개의 유리: 창짝마다 벽 안쪽 면에서 들어간 깊이가 달라 그만큼 창 면으로 거슬러 옮긴다.
  // 틀·막대·가운데 겹친 선대는 그리지 않은 채(검게) 남는다.
  const { curtain } = WINDOW;
  const rect = (y: readonly [number, number], z: readonly [number, number], [dy, dz]: [number, number]) =>
    [px(y[0] + dy), pz(z[1] + dz), px(y[1] + dy) - px(y[0] + dy), pz(z[0] + dz) - pz(z[1] + dz)] as const;
  ctx.fillStyle = '#fff';
  for (const sash of windowSashes()) {
    const glass = sashGlass(sash);
    ctx.fillRect(...rect(glass.y, glass.z, toWindowPlane(new Vector3(sash.x, 0, 0))));
  }
  // 빛은 벽 구멍의 방 쪽 면과 바깥 면을 둘 다 지나야 든다: 두 구멍 밖을 가린다
  ctx.fillStyle = '#000';
  for (const x of [WINDOW.wallX, WINDOW.wallX - WINDOW.thickness]) {
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.rect(...rect(WINDOW.y, WINDOW.z, toWindowPlane(new Vector3(x, 0, 0))));
    ctx.fill('evenodd');
  }
  if (!withCurtain) return canvas;

  // 커튼: 벽에서 띄워 걸려 있어 창 면으로 거슬러 옮긴다. 주름마다 빛이 비치는 몫이 조금씩 달라진다.
  ctx.filter = 'none';
  const lift = toWindowPlane(new Vector3(curtain.x, 0, 0));
  const top = pz(curtain.rodZ + lift[1]);
  const bottom = pz(curtain.hemZ + lift[1]);
  for (const panel of curtain.panels) {
    const from = px(panel.y[0] + lift[0]);
    const to = px(panel.y[1] + lift[0]);
    const foldPixels = px(panel.fold) - px(0);
    for (let x = Math.floor(from); x < to; x++) {
      const k = curtain.transmit * (0.7 + 0.3 * Math.cos(((x - from) / foldPixels) * Math.PI * 2));
      const g = Math.round(255 * k);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x, top, 1, bottom - top);
    }
  }
  // 커튼 가장자리도 번지게: 그린 그림을 한 번 더 흐려 얹는다
  const soft = document.createElement('canvas');
  soft.width = soft.height = size;
  const softCtx = soft.getContext('2d')!;
  softCtx.filter = `blur(${blur}px)`;
  softCtx.drawImage(canvas, 0, 0);
  return soft;
}

let mask: LightMask | null = null;
let behindCurtain: LightMask | null = null;

const maskTexture = (canvas: HTMLCanvasElement): CanvasTexture => {
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  return texture;
};

/** 책상 장면이 함께 쓰는 창빛 가림 그림 (처음 부를 때 만든다). 행렬은 월드 자리 → 그림 자리 */
export function windowLightMask(): LightMask {
  if (mask) return mask;
  mask = { texture: maskTexture(drawWindowMask()), matrix: maskMatrix() };
  return mask;
}

/**
 * 커튼이 받는 뒤쪽 빛의 가림 그림: 창 구멍과 창짝만 있고 커튼은 없다 (천이 제 뒤에서 든 빛을 비쳐 낸다, `deskRoom.ts`의 비침).
 * 커튼 뒤가 창이면 밝고 벽이면 어둡다. 가장자리만 보면 되어 작게(256²) 그린다. 행렬은 `windowLightMask`와 같은 자리다.
 */
export function curtainLightMask(): LightMask {
  if (behindCurtain) return behindCurtain;
  const size = 256;
  behindCurtain = { texture: maskTexture(drawWindowMask(size, size * WINDOW.curtain.behindBlur, false)), matrix: windowLightMask().matrix };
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
