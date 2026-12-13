import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, LinearMipmapLinearFilter, Mesh, SRGBColorSpace, type ShaderMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPbrMaterial } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';

/**
 * 라디오 위 화분 옆 카세트테이프 더미 (2026-12-13 사용자 요청·결정: 화분 옆 장식으로 카세트테이프 더미).
 * 케이스에 든 테이프 둘을 비뚤게 쌓고 맨 위에 알맹이 테이프 하나를 얹었다. 케이스 등에는 손글씨 제목을 적은 속지가, 알맹이 테이프 윗면에는
 * 손글씨 라벨과 릴 창이 보인다. 그림은 모두 캔버스에 그린 것이고 상표·로고는 없다. 리소스 없음.
 *
 * 그림 한 장(`ATLAS`)에 등·속지·라벨·민색 칸을 모아 그리고 상자 면마다 그 칸의 uv를 찍어 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 맨 아래 케이스 바닥 가운데, x는 테이프 긴 쪽, y는 짧은 쪽(+y가 케이스 등), z는 위다.
 */
export const CASSETTES = {
  /** 케이스: 길이 11cm, 폭 7cm, 두께 1.7cm */
  box: { length: 1.21, width: 0.78, height: 0.19 },
  /** 알맹이 테이프: 길이 10cm, 폭 6.4cm, 두께 1.2cm */
  tape: { length: 1.115, width: 0.71, height: 0.133 },
  /** 쌓인 셋: 아래에서부터 (x, y 밀림, 돌린 각) */
  stack: [
    { kind: 'box', art: 'teal', x: 0, y: 0, turn: -0.02 },
    { kind: 'box', art: 'sunset', x: 0.03, y: 0, turn: 0.03 },
    { kind: 'tape', art: 'label', x: -0.03, y: 0, turn: 0.1 },
  ],
  /** 방 빛(환경 맵)을 더 받는 배율 (필기도구·화분과 같은 꾀) */
  roomBoost: 1.6,
  roughness: 0.38,
} as const;

/** 그림 한 장의 칸 (캔버스 픽셀, 왼쪽 위 기준) */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS = { width: 512, height: 256 } as const;
const RECTS = {
  spineSunset: { x: 0, y: 0, w: 320, h: 50 },
  spineTeal: { x: 0, y: 54, w: 320, h: 50 },
  tapeEdge: { x: 328, y: 0, w: 176, h: 22 },
  coverSunset: { x: 0, y: 108, w: 160, h: 100 },
  coverTeal: { x: 164, y: 108, w: 160, h: 100 },
  label: { x: 328, y: 108, w: 160, h: 100 },
} as const satisfies Record<string, Rect>;

/** 민색 칸: 16 × 16 픽셀, 아래 줄 (밉맵에서 옆 칸이 번지지 않게 가운데만 쓴다) */
const SOLIDS = {
  caseClear: '#5d5f66',
  caseBack: '#4a4c52',
  sunsetEdge: '#d8734a',
  tealEdge: '#2f7f80',
  shell: '#2a2a2e',
  shellUnder: '#1f1f22',
} as const;
type Solid = keyof typeof SOLIDS;
const SOLID_SIZE = 16;
const SOLID_ROW = 224;

function solidRect(name: Solid): Rect {
  const i = Object.keys(SOLIDS).indexOf(name);
  return { x: i * SOLID_SIZE * 2 + SOLID_SIZE / 2 - 2, y: SOLID_ROW + SOLID_SIZE / 2 - 2, w: 4, h: 4 };
}

const HANDWRITING = '"Segoe Print", "Bradley Hand", "Marker Felt", "Comic Sans MS", cursive';

/** 그림 한 장: 등 둘, 테이프 옆, 속지 앞 둘, 라벨, 민색 칸 */
export function drawCassetteAtlas(ctx: CanvasRenderingContext2D): void {
  const { spineSunset, spineTeal, tapeEdge, coverSunset, coverTeal, label } = RECTS;
  // 등: 바탕색, 위아래 가는 띠, 손글씨 제목
  const spine = (r: Rect, base: string, band: string, ink: string, title: string) => {
    ctx.fillStyle = base;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = band;
    ctx.fillRect(r.x, r.y + 3, r.w, 4);
    ctx.fillRect(r.x, r.y + r.h - 7, r.w, 4);
    ctx.fillStyle = ink;
    ctx.font = `bold 24px ${HANDWRITING}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(title, r.x + 16, r.y + r.h / 2 + 1);
  };
  spine(spineSunset, '#f2d9b0', '#d8734a', '#5a2a1a', "sunset mix '97");
  spine(spineTeal, '#cfe3dc', '#2f7f80', '#1d3c40', 'rainy day b-sides');

  // 속지 앞: 노을은 해와 가로 줄무늬, 비 오는 날은 청록 바탕에 물결
  const cover = coverSunset;
  const sky = ctx.createLinearGradient(0, cover.y, 0, cover.y + cover.h);
  sky.addColorStop(0, '#f7c77e');
  sky.addColorStop(1, '#e46a5a');
  ctx.fillStyle = sky;
  ctx.fillRect(cover.x, cover.y, cover.w, cover.h);
  ctx.fillStyle = '#fbe6a6';
  ctx.beginPath();
  ctx.arc(cover.x + cover.w * 0.62, cover.y + cover.h * 0.58, 24, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#b8476a';
  for (let i = 0; i < 4; i++) ctx.fillRect(cover.x, cover.y + cover.h * 0.6 + i * 9, cover.w, 4);
  ctx.fillStyle = '#5a2a1a';
  ctx.font = `bold 15px ${HANDWRITING}`;
  ctx.fillText('sunset mix', cover.x + 10, cover.y + 20);

  const teal = coverTeal;
  ctx.fillStyle = '#2f7f80';
  ctx.fillRect(teal.x, teal.y, teal.w, teal.h);
  ctx.strokeStyle = '#a9d6cf';
  ctx.lineWidth = 3;
  for (let row = 0; row < 4; row++) {
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const x = teal.x + (teal.w * i) / 32;
      const y = teal.y + 40 + row * 14 + Math.sin(i * 0.8 + row) * 3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#f1efe4';
  ctx.font = `bold 15px ${HANDWRITING}`;
  ctx.fillText('rainy day', teal.x + 10, teal.y + 20);

  // 알맹이 테이프 윗면: 검은 몸통 위 크림색 라벨(빨간 띠, 손글씨, 줄), 가운데 릴 창과 흰 릴 둘
  const l = label;
  ctx.fillStyle = SOLIDS.shell;
  ctx.fillRect(l.x, l.y, l.w, l.h);
  const pad = { x: 8, y: 7 };
  ctx.fillStyle = '#efe6cf';
  ctx.fillRect(l.x + pad.x, l.y + pad.y, l.w - pad.x * 2, l.h * 0.68);
  ctx.fillStyle = '#d0533e';
  ctx.fillRect(l.x + pad.x, l.y + pad.y + l.h * 0.42, l.w - pad.x * 2, 7);
  ctx.strokeStyle = '#b9b09a';
  ctx.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(l.x + pad.x + 6, l.y + pad.y + 22 + i * 12);
    ctx.lineTo(l.x + l.w - pad.x - 6, l.y + pad.y + 22 + i * 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#2b2a6a';
  ctx.font = `bold 15px ${HANDWRITING}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('late night radio', l.x + pad.x + 6, l.y + pad.y + 19);
  ctx.font = `bold 13px ${HANDWRITING}`;
  ctx.fillText('A', l.x + l.w - pad.x - 16, l.y + pad.y + 33);
  // 릴 창 (라벨 아래쪽 띠 위를 가로지른다)
  const win = { x: l.x + l.w * 0.3, y: l.y + l.h * 0.47, w: l.w * 0.4, h: l.h * 0.17 };
  ctx.fillStyle = '#121214';
  ctx.fillRect(win.x, win.y, win.w, win.h);
  ctx.fillStyle = '#4a3226';
  ctx.fillRect(win.x + win.w * 0.18, win.y + 3, win.w * 0.64, win.h - 6);
  ctx.fillStyle = '#e8e4da';
  for (const fx of [0.2, 0.8]) {
    ctx.beginPath();
    ctx.arc(l.x + l.w * (0.5 + (fx - 0.5) * 0.62), win.y + win.h / 2, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // 아래 사다리꼴 테이프 길 자리
  ctx.fillStyle = '#1b1b1e';
  ctx.beginPath();
  ctx.moveTo(l.x + l.w * 0.2, l.y + l.h);
  ctx.lineTo(l.x + l.w * 0.26, l.y + l.h * 0.82);
  ctx.lineTo(l.x + l.w * 0.74, l.y + l.h * 0.82);
  ctx.lineTo(l.x + l.w * 0.8, l.y + l.h);
  ctx.fill();

  // 테이프 옆면: 검은 몸통에 작은 나사 자리 둘
  ctx.fillStyle = SOLIDS.shell;
  ctx.fillRect(tapeEdge.x, tapeEdge.y, tapeEdge.w, tapeEdge.h);
  ctx.fillStyle = '#3a3a40';
  ctx.fillRect(tapeEdge.x, tapeEdge.y + tapeEdge.h / 2 - 1, tapeEdge.w, 2);

  // 민색 칸
  Object.values(SOLIDS).forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(i * SOLID_SIZE * 2, SOLID_ROW, SOLID_SIZE, SOLID_SIZE);
  });
}

/** 판 하나: origin에서 right·up 방향 네모. 그림 칸의 왼쪽 아래가 origin, 위가 up 쪽. 바깥은 right × up */
function face(origin: Vector3, right: Vector3, up: Vector3, rect: Rect): BufferGeometry {
  const a = origin;
  const b = origin.clone().add(right);
  const c = b.clone().add(up);
  const d = origin.clone().add(up);
  const u0 = rect.x / ATLAS.width;
  const u1 = (rect.x + rect.w) / ATLAS.width;
  const vTop = 1 - rect.y / ATLAS.height;
  const vBottom = 1 - (rect.y + rect.h) / ATLAS.height;
  const n = right.clone().cross(up).normalize();
  const corners = [a, b, c, a, c, d];
  const uvs = [
    [u0, vBottom],
    [u1, vBottom],
    [u1, vTop],
    [u0, vBottom],
    [u1, vTop],
    [u0, vTop],
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(() => [n.x, n.y, n.z]), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs.flat(), 2));
  return geometry;
}

/** 상자 여섯 면. 바닥 가운데가 원점, x 길이, y 폭, z 높이. 면마다 그림 칸 (그림 위는 윗면에서 −y로 등 쪽에서 읽히고, 옆면에서 +z) */
function boxGeometry(
  size: { length: number; width: number; height: number },
  rects: { top: Rect; bottom: Rect; front: Rect; back: Rect; left: Rect; right: Rect },
): BufferGeometry {
  const lx = size.length / 2;
  const wy = size.width / 2;
  const h = size.height;
  const X = (s: number) => new Vector3(s, 0, 0);
  const Y = (s: number) => new Vector3(0, s, 0);
  const Z = (s: number) => new Vector3(0, 0, s);
  const parts = [
    // 윗면: 등(+y) 쪽에서 읽히게 그림 위가 −y, 오른쪽이 −x
    face(new Vector3(lx, wy, h), X(-size.length), Y(-size.width), rects.top),
    face(new Vector3(-lx, wy, 0), X(size.length), Y(-size.width), rects.bottom),
    // 등 (+y): 바깥에서 보면 오른쪽이 −x
    face(new Vector3(lx, wy, 0), X(-size.length), Z(h), rects.back),
    face(new Vector3(-lx, -wy, 0), X(size.length), Z(h), rects.front),
    face(new Vector3(lx, -wy, 0), Y(size.width), Z(h), rects.right),
    face(new Vector3(-lx, wy, 0), Y(-size.width), Z(h), rects.left),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 쌓인 하나의 상자 (돌리고 밀어 놓기 전) */
function itemGeometry(item: (typeof CASSETTES.stack)[number]): BufferGeometry {
  if (item.kind === 'tape') {
    const shell = solidRect('shell');
    return boxGeometry(CASSETTES.tape, {
      top: RECTS.label,
      bottom: solidRect('shellUnder'),
      front: RECTS.tapeEdge,
      back: RECTS.tapeEdge,
      left: shell,
      right: shell,
    });
  }
  const sunset = item.art === 'sunset';
  const edge = solidRect(sunset ? 'sunsetEdge' : 'tealEdge');
  return boxGeometry(CASSETTES.box, {
    top: sunset ? RECTS.coverSunset : RECTS.coverTeal,
    bottom: solidRect('caseBack'),
    back: sunset ? RECTS.spineSunset : RECTS.spineTeal,
    front: solidRect('caseClear'),
    left: edge,
    right: edge,
  });
}

/** 쌓인 셋의 바닥 높이 */
export function stackBases(): number[] {
  let z = 0;
  return CASSETTES.stack.map((item) => {
    const base = z;
    z += CASSETTES[item.kind].height;
    return base;
  });
}

/** 더미 전체 높이 */
export const stackHeight = (): number => CASSETTES.stack.reduce((sum, item) => sum + CASSETTES[item.kind].height, 0);

/** 쌓인 셋의 바닥 네 귀퉁이 (그룹 좌표, 맨 아래 케이스 바닥 가운데가 원점) */
export function stackCorners(): { x: number; y: number }[][] {
  return CASSETTES.stack.map((item) => {
    const { length, width } = CASSETTES[item.kind];
    const c = Math.cos(item.turn);
    const s = Math.sin(item.turn);
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => {
      const x = (sx * length) / 2;
      const y = (sy * width) / 2;
      return { x: item.x + c * x - s * y, y: item.y + s * x + c * y };
    });
  });
}

/** 셋을 한 지오메트리로 */
export function cassettesGeometry(): BufferGeometry {
  const bases = stackBases();
  const parts = CASSETTES.stack.map((item, i) => {
    const g = itemGeometry(item);
    g.rotateZ(item.turn);
    g.translate(item.x, item.y, bases[i]);
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 재질 ----

const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * CASSETTES.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function atlasTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.width;
  canvas.height = ATLAS.height;
  const ctx = canvas.getContext('2d');
  if (ctx) drawCassetteAtlas(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

function cassettesMaterial(): ShaderMaterial {
  return createPbrMaterial({
    baseColor: [1, 1, 1],
    roughness: CASSETTES.roughness,
    metallic: 0,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    metersPerUnit: 0.09,
    map: atlasTexture(),
    wear: wear('plasticGlossy'),
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

export interface DeskCassettes {
  readonly group: Group;
}

/** 라디오 위 카세트테이프 더미. 원점은 맨 아래 케이스 바닥 가운데 */
export function createDeskCassettes(): DeskCassettes {
  const group = new Group();
  group.name = 'cassettes';
  const mesh = new Mesh(cassettesGeometry(), cassettesMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}
