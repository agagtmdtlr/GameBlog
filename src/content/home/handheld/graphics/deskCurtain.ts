import { BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, type Material, Mesh } from 'three';
import { createPbrMaterial } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { SCREEN_LIGHTS } from './screenLight';
import { DESK, paintCanvas, smooth, textureOf, tileNoise } from './studentDesk';
import { SUN_SHADOW } from './sunShadow';
import { WINDOW, curtainLightMask } from './windowLight';

/**
 * 창가 커튼 (2026-12-13 사용자 요청: 부드러운 면 소재로). 봉에 걸린 자락 두 장이 고르지 않은 둥근 주름으로 늘어지고,
 * 아랫단으로 갈수록 주름이 깊고 넓게 퍼지며, 봉 고리 사이가 살짝 처진다. 창틀 아래 창턱에 닿는 자리는 천이 창턱 앞으로 걸쳐 내려간다.
 * 재질은 공용 PBR에 면의 보풀 광택(`sheen`)과 비침(`translucency`)을 더한 것이다: 커튼 뒤가 창인 자리는 노을빛이 천으로 배어 나오고
 * (창틀·창짝 막대 그림자도 흐리게 비친다), 벽인 자리는 어둡다. 바탕 그림은 올·굵은 실 마디·얼룩이 있는 면 결이다.
 * 창으로 든 바람에 아랫단이 방 쪽으로 천천히 밀렸다 돌아온다 (`update`, 움직임 줄이기면 부르지 않아 멈춰 있다).
 * 자리·폭·주름 간격은 `windowLight.ts`의 `WINDOW.curtain`(창빛 그림과 같은 값), 천의 모습은 아래 `CURTAIN`이다. 판 좌표(x 방 쪽, y 안쪽, z 위).
 */
export const CURTAIN = {
  /** 천 색 (sRGB). 결 그림의 평균 밝기로 나눠 넣어 그림을 입혀도 평균 색은 이 색이다 */
  cloth: 0xb58a62,
  /** 면: 거칠기, 보풀 광택 (선형 회색 몫), 광택 퍼짐, 비침 (뒤에서 든 빛이 배어 나오는 몫) */
  roughness: 1,
  sheen: 0.3,
  sheenRoughness: 0.65,
  translucency: 0.32,
  /** 결 그림 한 장이 덮는 길이 (월드, 약 20cm), 결 요철 높이 (미터) */
  weaveTile: 2.2,
  weaveBump: 0.0001,
  /**
   * 늘어진 모양: 주름 하나를 나누는 칸, 높이 칸 수, 주름마다 깊이·간격이 흔들리는 몫, 아랫단 폭이 넓어지는 몫,
   * 봉 고리 사이 처짐 (월드), 아랫단 주름 마루가 들리는 높이 (월드)
   */
  foldSegments: 14,
  rows: 44,
  jitter: 0.35,
  flare: 0.07,
  scallop: 0.1,
  hemCurl: 0.06,
  /** 창턱: 천이 창턱 앞 끝에서 띄우는 거리 (월드). 창턱 위 이만큼 높이부터 천을 앞으로 내민다 */
  sillGap: 0.05,
  sillReach: 0.9,
  /**
   * 바람 (2026-12-13): 아랫단이 방 쪽으로 밀리는 가장 큰 폭 (월드, 약 2cm), 주름을 따라 오르는 물결 폭, 옆으로 쏠리는 폭,
   * 바람이 세졌다 잦아드는 빠르기 (rad/s). 모아 둔 뒤 자락은 `gatheredSway`만큼만 움직인다.
   */
  sway: { push: 0.24, ripple: 0.05, drift: 0.06, speed: 0.5 },
  gatheredSway: 0.45,
} as const;

/** 창턱 (`WINDOW.sill`, `deskWindow.ts`가 만든다): 방 쪽 앞 끝 x, 윗면 z, y 범위 */
const SILL = {
  front: WINDOW.wallX + WINDOW.sill.reach,
  top: WINDOW.z[0] + WINDOW.sill.rise,
  y: [WINDOW.y[0] - WINDOW.sill.overhang, WINDOW.y[1] + WINDOW.sill.overhang],
} as const;

export interface DeskCurtain {
  readonly group: Group;
  /** 바람에 흔들린다 (초). 부르지 않으면 바람 없이 늘어진 모양 그대로다 */
  update(seconds: number): void;
}

export function createDeskCurtain(): DeskCurtain {
  const group = new Group();
  group.name = 'curtain';
  const { map, average } = weaveTexture();
  const base = linear(CURTAIN.cloth).map((c) => c / average) as [number, number, number];
  const material = createPbrMaterial({
    baseColor: base,
    roughness: CURTAIN.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    metersPerUnit: DESK.metersPerUnit,
    map,
    mapBump: CURTAIN.weaveBump,
    sheen: [CURTAIN.sheen, CURTAIN.sheen, CURTAIN.sheen],
    sheenRoughness: CURTAIN.sheenRoughness,
    translucency: [CURTAIN.translucency, CURTAIN.translucency, CURTAIN.translucency],
    // 커튼 뒤 창 구멍: 창이면 노을이 비치고 벽이면 어둡다
    lightMask: curtainLightMask(),
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
    side: DoubleSide,
  });
  const { panels } = WINDOW.curtain;
  // 가장 넓은 자락이 바람을 다 받고, 모아 둔 좁은 자락은 덜 움직인다
  const widest = Math.max(...panels.map((p) => p.y[1] - p.y[0]));
  const parts = panels.map((panel, i) =>
    curtainPanel(panel.y[0], panel.y[1], panel.fold, panel.depth, i * 7 + 3, panel.y[1] - panel.y[0] < widest ? CURTAIN.gatheredSway : 1, material),
  );
  for (const part of parts) {
    part.mesh.position.x = WINDOW.curtain.x;
    part.mesh.castShadow = false;
    group.add(part.mesh);
  }
  let last = Number.NaN;
  return {
    group,
    update(seconds) {
      if (seconds === last) return;
      last = seconds;
      for (const part of parts) part.update(seconds);
    },
  };
}

function linear(hex: number): [number, number, number] {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

/** 바람의 세기 0 ~ 1: 느린 두 물결을 겹쳐 세졌다 잦아든다 */
export function gust(seconds: number): number {
  const w = CURTAIN.sway.speed * seconds;
  const g = 0.5 - 0.5 * Math.cos(w) * (0.65 + 0.35 * Math.cos(w * 0.37 + 1.3));
  return Math.min(1, Math.max(0, g));
}

/** 시드로 정한 느린 물결 두 개의 합 (-1 ~ 1 둘레). 주름마다 깊이·간격을 흔든다 */
function wobble(seed: number): (s: number) => number {
  const r = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const f1 = 1.1 + r(1) * 0.8;
  const f2 = 2.6 + r(2) * 1.6;
  const p1 = r(3) * Math.PI * 2;
  const p2 = r(4) * Math.PI * 2;
  return (s) => 0.62 * Math.sin(Math.PI * 2 * f1 * s + p1) + 0.38 * Math.sin(Math.PI * 2 * f2 * s + p2);
}

export interface CurtainPanel {
  readonly mesh: Mesh;
  update(seconds: number): void;
}

/**
 * 자락 한 장: y 범위(봉 쪽 폭), 주름 간격·깊이. 격자(가로 s, 세로 t: 0 아랫단 ~ 1 봉)의 바람 없는 자리를 미리 구해 두고,
 * `update`는 바람 몫만 더해 자리와 법선(격자 이웃 차분)을 고친다.
 */
export function curtainPanel(from: number, to: number, fold: number, depth: number, seed: number, swayScale: number, material: Material): CurtainPanel {
  const { rodZ, hemZ } = WINDOW.curtain;
  const c = CURTAIN;
  const width = to - from;
  const center = (from + to) / 2;
  const folds = width / fold;
  const columns = Math.max(4, Math.round(folds * c.foldSegments));
  const rows = c.rows;
  const stride = columns + 1;
  const count = stride * (rows + 1);
  const phaseJitter = wobble(seed);
  const depthJitter = wobble(seed + 1);
  const leanJitter = wobble(seed + 2);

  // 바람 없는 자리와 바람이 미는 몫의 무게
  const restX = new Float32Array(count);
  const restY = new Float32Array(count);
  const restZ = new Float32Array(count);
  /** 주름 몫 (바람이 세면 주름이 조금 펴진다) */
  const foldX = new Float32Array(count);
  /** 창턱 앞으로 내미는 무게 0 ~ 1 */
  const sillWeight = new Float32Array(count);
  const columnS = new Float32Array(stride);
  const rowLoose = new Float32Array(rows + 1);
  const rowSin = new Float32Array(rows + 1);
  const rowCos = new Float32Array(rows + 1);
  const uvs: number[] = [];

  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    // 봉에서 멀수록 천이 자유롭다 (바람·주름 펴짐 무게)
    rowLoose[j] = Math.pow(1 - t, 1.6);
    rowSin[j] = Math.sin(3 * t);
    rowCos[j] = Math.cos(3 * t);
    const rowWidth = width * (1 + c.flare * Math.pow(1 - t, 1.5));
    // 봉 가까이는 고리에 잡혀 주름이 얕고 고르며, 아래로 갈수록 깊고 제각각이다
    const settle = smooth(0, 0.35, 1 - t);
    let arc = 0;
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i <= columns; i++) {
      const s = i / columns;
      columnS[i] = s;
      const phi = Math.PI * 2 * folds * s + c.jitter * 1.2 * phaseJitter(s) * (0.4 + 0.6 * settle);
      const amp = depth * (1 + c.jitter * depthJitter(s) * (0.3 + 0.7 * settle)) * (1.15 - 0.3 * t);
      // 둘째 물결로 주름이 한쪽으로 기운다 (마루가 둥글고 골이 조금 좁다)
      const shape = Math.sin(phi) + 0.18 * Math.sin(2 * phi + 1.2 * leanJitter(s));
      const x = amp * shape;
      const y = center + (s - 0.5) * rowWidth;
      // 고리 사이(방 쪽 마루)가 처지고, 아랫단 마루가 살짝 말려 들린다
      const sag = c.scallop * smooth(0.94, 1, t) * (0.5 + 0.5 * Math.sin(phi));
      const curl = c.hemCurl * Math.pow(1 - t, 10) * (0.5 + 0.5 * Math.sin(phi));
      const z = hemZ + (rodZ - hemZ) * t - sag + curl;
      const k = j * stride + i;
      foldX[k] = x;
      restY[k] = y;
      restZ[k] = z;
      // 창턱: 창턱 윗면 가까이와 그 아래에서, 창턱 y 범위 안이면 천을 창턱 앞 끝보다 앞에 둔다
      const below = 1 - smooth(SILL.top, SILL.top + c.sillReach, z);
      const inside = smooth(SILL.y[0] - 0.3, SILL.y[0], y) * (1 - smooth(SILL.y[1], SILL.y[1] + 0.3, y));
      sillWeight[k] = below * inside;
      restX[k] = x;
      if (i > 0) arc += Math.hypot(x - prevX, y - prevY);
      prevX = x;
      prevY = y;
      // 결은 천을 따라 붙는다: 가로는 주름을 따라 잰 길이, 세로는 높이
      uvs.push(arc / c.weaveTile, (z - hemZ) / c.weaveTile);
    }
  }

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const index: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * stride + i;
      const b = a + stride;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  // 배열을 그대로 감싼다 (Float32BufferAttribute는 복사해 `shapeAt`이 고친 값이 닿지 않는다)
  const positionAttribute = new BufferAttribute(positions, 3);
  const normalAttribute = new BufferAttribute(normals, 3);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('normal', normalAttribute);
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);

  const sillLocal = SILL.front + c.sillGap - WINDOW.curtain.x;
  const columnPush = new Float32Array(stride);
  const columnRippleSin = new Float32Array(stride);
  const columnRippleCos = new Float32Array(stride);

  /** 바람 세기 g, 시각 w로 자리를 채운다 */
  const shapeAt = (g: number, w: number) => {
    const { push, ripple, drift } = c.sway;
    for (let i = 0; i <= columns; i++) {
      const s = columnS[i];
      columnPush[i] = push * swayScale * g * (0.85 + 0.15 * Math.sin(Math.PI * 2 * 0.8 * s + w * 0.7 + seed));
      const a = Math.PI * 2 * 1.5 * s - w * 1.1;
      columnRippleSin[i] = Math.sin(a) * ripple * swayScale * g;
      columnRippleCos[i] = Math.cos(a) * ripple * swayScale * g;
    }
    const side = drift * swayScale * g * Math.sin(w * 0.4 + seed);
    for (let j = 0; j <= rows; j++) {
      const loose = rowLoose[j];
      const open = 1 - 0.1 * g * loose;
      for (let i = 0; i <= columns; i++) {
        const k = j * stride + i;
        // 물결 sin(a + 3t)을 열·행 값으로 나눠 구한다
        const wave = columnRippleSin[i] * rowCos[j] + columnRippleCos[i] * rowSin[j];
        let x = foldX[k] * open + (columnPush[i] + wave) * loose;
        const weight = sillWeight[k];
        if (weight > 0) {
          // 부드러운 최댓값: 창턱 앞 끝보다 뒤로 가지 않게 둥글게 밀어낸다
          const d = x - sillLocal;
          const lifted = (x + sillLocal + Math.sqrt(d * d + 0.12 * 0.12)) / 2;
          x += (lifted - x) * weight;
        }
        positions[k * 3] = x;
        positions[k * 3 + 1] = restY[k] + side * loose * loose;
        positions[k * 3 + 2] = restZ[k];
      }
    }
    // 법선: 격자 이웃 차분 (가로 차분 × 세로 차분, 면 감김 방향과 같다)
    for (let j = 0; j <= rows; j++) {
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, rows);
      for (let i = 0; i <= columns; i++) {
        const i0 = Math.max(i - 1, 0);
        const i1 = Math.min(i + 1, columns);
        const r = (j * stride + i1) * 3;
        const l = (j * stride + i0) * 3;
        const u = (j1 * stride + i) * 3;
        const d = (j0 * stride + i) * 3;
        const sx = positions[r] - positions[l];
        const sy = positions[r + 1] - positions[l + 1];
        const sz = positions[r + 2] - positions[l + 2];
        const tx = positions[u] - positions[d];
        const ty = positions[u + 1] - positions[d + 1];
        const tz = positions[u + 2] - positions[d + 2];
        let nx = sy * tz - sz * ty;
        let ny = sz * tx - sx * tz;
        let nz = sx * ty - sy * tx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const k = (j * stride + i) * 3;
        normals[k] = nx;
        normals[k + 1] = ny;
        normals[k + 2] = nz;
      }
    }
    positionAttribute.needsUpdate = true;
    normalAttribute.needsUpdate = true;
  };

  shapeAt(0, 0);
  geometry.computeBoundingSphere();
  // 바람에 밀려도 화면 밖으로 잘려 나가지 않게 경계 구를 넉넉히 둔다
  if (geometry.boundingSphere) geometry.boundingSphere.radius += c.sway.push + c.sway.ripple + c.sway.drift;
  const mesh = new Mesh(geometry, material);
  mesh.name = 'curtainPanel';
  return {
    mesh,
    update(seconds) {
      shapeAt(gust(seconds), CURTAIN.sway.speed * seconds);
    },
  };
}

/**
 * 면 결 그림 (회색, 되풀이 이음매 없음): 세로 날실·가로 씨실의 굵기 차, 가로로 길쭉한 굵은 실 마디, 큰 얼룩, 평직 올의 잔 체크.
 * 평균 선형 밝기를 함께 돌려준다 (바탕색을 그만큼 나눠 평균 색을 지킨다).
 */
function weaveTexture(): { map: ReturnType<typeof textureOf>; average: number } {
  const size = 256;
  const warp = tileNoise(301, size, 3);
  const weft = tileNoise(307, 3, size);
  const slub = tileNoise(311, 10, 128);
  const mottle = tileNoise(313, 4, 4);
  let sum = 0;
  const canvas = paintCanvas(size, (u, v) => {
    const x = Math.round(u * size);
    const y = Math.round(v * size);
    const k =
      0.955 +
      0.035 * (warp(u * size, v * 3) - 0.5) +
      0.045 * (weft(u * 3, v * size) - 0.5) +
      0.05 * smooth(0.7, 0.92, slub(u * 10, v * 128)) +
      0.03 * (mottle(u * 4, v * 4) - 0.5) +
      0.012 * ((x + y) % 2 ? 1 : -1);
    const g = Math.min(255, Math.max(0, Math.round(255 * k)));
    const l = g / 255;
    sum += l <= 0.04045 ? l / 12.92 : Math.pow((l + 0.055) / 1.055, 2.4);
    return [g, g, g];
  });
  return { map: textureOf(canvas), average: sum / (size * size) || 1 };
}
