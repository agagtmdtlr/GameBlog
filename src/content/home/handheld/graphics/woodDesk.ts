import { CanvasTexture, Mesh, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three';
import { createPbrMaterial } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 게임기와 잡지를 올려 둔 나무 책상 (2026-11-30 사용자 요청, 그림자만 받던 투명 바닥을 대체).
 * 나뭇결이 잘 보이게(2026-11-30 사용자 요청) 캔버스로 그린 호두나무 널 그림(`drawWoodGrain`)을 공용 PBR의 바탕 그림(`map`)으로 입히고,
 * 그림의 밝기를 요철(`mapBump`)로 써서 짙은 결이 살짝 파인 것처럼 창빛을 받는다. 바니시 칠한 면이라 거칠기를 낮춰 노을 방이 흐릿하게 비친다.
 * 공용 PBR 재질은 그림자를 받지 않아, 게임기 그림자는 바로 위에 깐 그림자 판(`handheldView`)이 받는다.
 */
export const DESK = {
  /** 한 변 길이 (화면 끝까지 덮게 넉넉히). CRT 모니터 구도는 카메라가 멀어 2026-12-10에 16에서 넓혔다 */
  size: 26,
  /** 결 그림 한 장이 덮는 길이 (그림을 되풀이해 깐다). 널 두 장이 들어간다 */
  tile: 4,
  /** 결 그림 크기 (px) */
  pixels: 1024,
  /** 바니시 면의 거칠기 */
  roughness: 0.34,
  /** 결 요철 높이 (미터) */
  bump: 0.0005,
  /**
   * 창 틈새로 든 햇빛(빛줄기)을 책상에서 더 밝게 받는 배율 (2026-11-30 사용자 요청).
   * 짙은 호두나무 판이라 게임기와 같은 세기로는 빛줄기가 흐려, 책상만 해 빛을 키운다. 빛줄기 밖은 그대로 어둡다.
   */
  sunBoost: 5,
  /** 월드 단위 1이 몇 미터인지 (게임기 너비 9cm와 같은 비율) */
  metersPerUnit: 0.09,
} as const;

/** 되풀이해도 이음매가 없는 값 노이즈 (격자 주기 가로 `px`, 세로 `py`. 그림 한 장에 넣는 배율과 같게 준다) */
function tileNoise(seed: number, px: number, py: number) {
  const hash = (x: number, y: number) => {
    const ix = ((x % px) + px) % px;
    const iy = ((y % py) + py) % py;
    let h = (ix * 374761393 + iy * 668265263 + seed * 144665) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
    const b = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * 호두나무 널 두 장을 가로(결 방향 x)로 놓은 그림. 가로·세로로 되풀이해도 이어진다.
 * 널마다 나이테 중심이 달라 판결(산 모양 무늬)이 생기고, 늦재의 짙은 띠, 결을 따라 길게 늘인 물관 점, 널 사이 홈을 그린다.
 */
export function drawWoodGrain(size: number = DESK.pixels): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(size, size);
  const boards = 2;
  // 노이즈 배율: 가로(결 방향)는 낮게, 세로는 높게 해서 결을 따라 길게 늘인다.
  const warp = tileNoise(11, 3, 4 * boards);
  const figure = tileNoise(23, 2, 3 * boards);
  const pores = tileNoise(37, 40, 260 * boards);
  const streak = tileNoise(41, 6, 160 * boards);
  const sway = tileNoise(53, 3, boards);
  // 밝은 이른재와 짙은 늦재 (sRGB, 호두나무)
  const light = [132, 92, 62];
  const dark = [52, 33, 22];
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const board = Math.floor(v * boards);
    const across = v * boards - board; // 널 안의 세로 자리 0..1
    const boardTone = board % 2 ? 0.9 : 1.04;
    // 널마다 나이테 중심(널 바깥쪽)과 굵기를 달리한다.
    const center = board % 2 ? -0.7 : 1.6;
    const ringScale = board % 2 ? 16 : 19;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 결: 나이테 중심에서의 거리를 x를 따라 천천히 휘게 해 가운데가 불룩한 판결(산 무늬)을 만든다.
      const bend = 0.12 * Math.sin(2 * Math.PI * (u + board * 0.37)) + 0.22 * (sway(u * 3, board) - 0.5);
      const t =
        Math.abs(across - center + bend + 0.1 * (warp(u * 3, v * 4 * boards) - 0.5)) * ringScale +
        0.9 * figure(u * 2, v * 3 * boards);
      const ring = t - Math.floor(t);
      // 늦재: 나이테 한 바퀴 끝에서 짙어지는 가는 띠
      const late = smooth(0.7, 0.93, ring) * (1 - smooth(0.96, 1, ring));
      // 물관: 결을 따라 짧게 끊긴 짙은 줄, 가는 결 줄무늬
      const pore = smooth(0.8, 0.9, pores(u * 40, v * 260 * boards));
      const line = streak(u * 6, v * 160 * boards);
      const k = Math.min(1, Math.max(0, 0.12 + 0.62 * late + 0.3 * (line - 0.5) + 0.3 * pore));
      // 널 사이 홈: 가장자리가 어둡다.
      const seam = 1 - smooth(0, 0.008, Math.min(across, 1 - across));
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = mix(light[c], dark[c], k) * boardTone * (1 - 0.75 * seam);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function createWoodDesk(): Mesh {
  const texture = new CanvasTexture(drawWoodGrain());
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  // 공용 PBR은 텍스처의 repeat 행렬을 쓰지 않아 uv를 직접 늘린다.
  const geometry = new PlaneGeometry(DESK.size, DESK.size);
  const repeat = DESK.size / DESK.tile;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeat, uv.getY(i) * repeat);
  const material = createPbrMaterial({
    baseColor: [1, 1, 1],
    roughness: DESK.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor.map((v) => v * DESK.sunBoost) as [number, number, number],
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    metersPerUnit: DESK.metersPerUnit,
    map: texture,
    mapBump: DESK.bump,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
  const desk = new Mesh(geometry, material);
  desk.name = 'desk';
  return desk;
}
