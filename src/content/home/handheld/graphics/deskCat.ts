import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  DataTexture,
  Group,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  RGBAFormat,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from './studentDesk';

/**
 * 주인공 CRT 모니터 위에서 자는 고양이 (2026-12-13 사용자 요청: 모니터 위 장식으로 고른 "잠자는 고양이",
 * 이어서 "둥글게 몸을 말고 자는 걸로", "더 사실적으로, 털 텍스처를 전체에").
 * 따뜻한 CRT 뒤 몸통 윗면에서 도넛처럼 몸을 말고 자는 치즈 줄무늬 고양이다. 등은 엉덩이에서 어깨까지 둥글게 돌고,
 * 머리는 앞발 위에 얹어 보는 쪽(오른쪽 앞)으로 기울였고, 꼬리는 엉덩이에서 나와 몸 앞을 감아 턱 밑에서 끝난다.
 * 흰 가슴·앞발·뒷발·주둥이, 분홍 귀 안·코, 감은 눈. 몸은 숨 쉬듯 부풀었다 가라앉고 꼬리 끝이 가끔 까딱인다.
 * 장패드 그림의 지붕 위 고양이(`deskMatArt.ts`)와 짝이다. 리소스 없음, 실제 고양이·캐릭터를 본뜨지 않았다.
 *
 * 털: 털 그림(512², 털 결 따라 짧은 획 수만 개, 물결진 줄무늬, 얼룩)과 그 획의 높이로 만든 노멀 맵을 몸 전체에 씌우고
 * 보풀 광택(sheen)으로 윤곽을 부옇게 한다. 그 위에 털 껍질(shell) 4겹을 덧씌운다: 털 부품을 노멀 방향으로 조금씩 부풀린
 * 사본에 털 끝 그림(겹마다 성기게, 알파 자르기)을 입혀 털이 선 것처럼 보이게 한다. 멀리서는 밉맵에서 털 끝이 흐려져 겹이 사라진다.
 *
 * 메시: 몸(숨 쉼)과 꼬리 끝(까딱임), 그리고 각자의 털 껍질 (자식이라 숨·까딱임을 따른다). 동작 줄이기 설정이면 멈춘 자세로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 몸 바닥 가운데(모니터 몸통 윗면에 닿는 곳), x 오른쪽, y 뒤, z 위.
 * 말린 몸 위의 자리는 극좌표 [각(rad, +x에서 시계 반대), 말린 가운데에서 떨어진 거리, 높이]로 적는다.
 */
export const CAT = {
  /** 말린 몸: 가운데(x·y), 등뼈가 도는 반지름, 엉덩이 끝 각 → 어깨 끝 각 (시계 반대로 돈다. 엉덩이 오른쪽 앞, 어깨 왼쪽 앞) */
  curl: { center: [0, 0.02], radius: 0.68, from: -0.85, to: 3.95 },
  /** 몸 단면 (엉덩이 → 어깨): 가로 반폭, 세로 반높이(엉덩이·등 가운데·어깨), 둥근 끝이 차지하는 몫 (엉덩이 쪽, 어깨 쪽). 약 25cm 지름, 10cm 높이 */
  section: { width: [0.6, 0.5], height: [0.5, 0.6, 0.5], ends: [0.1, 0.08] },
  /** 뒷다리 허벅지 (엉덩이 위 바깥쪽 불룩함): 극좌표, 반지름(바깥·앞뒤·위) */
  thigh: { at: [-0.42, 0.84, 0.55], radii: [0.38, 0.56, 0.42] },
  /** 흰 발 (극좌표, 반지름 바깥·앞뒤·위): 머리 밑 앞발 둘, 꼬리 옆 뒷발 */
  paws: [
    { at: [4.52, 0.9, 0.1], radii: [0.15, 0.27, 0.11] },
    { at: [4.78, 0.94, 0.1], radii: [0.15, 0.26, 0.11] },
    { at: [5.08, 0.98, 0.1], radii: [0.15, 0.3, 0.11] },
  ],
  /** 흰 가슴 털 (어깨 끝 안쪽, 머리 밑) */
  bib: { at: [4.1, 0.6, 0.28], radii: [0.36, 0.3, 0.3] },
  /** 머리: 극좌표, 반지름(가로·앞뒤·세로, 약 10cm 너비), 얼굴이 보는 쪽으로 돌린 각(+면 오른쪽), 숙인 각, 기울인 각 */
  head: { at: [4.32, 0.72, 0.6], radii: [0.54, 0.48, 0.46], turn: 0.8, nod: 0.32, roll: 0.28 },
  /** 볼 (머리 제 좌표, 양옆): 고양이 얼굴 아래쪽을 넓힌다 */
  cheek: { center: [0.27, -0.2, -0.12], radii: [0.28, 0.26, 0.24] },
  /** 귀 (머리 제 좌표): 밑 반지름, 높이(약 4cm), 꼭짓점 자리 x·y·z, 바깥으로 벌린 각 */
  ear: { radius: 0.22, height: 0.42, tip: [0.38, 0.05, 0.76], splay: 0.32 },
  /** 꼬리: 뿌리·끝 굵기 반지름, 엉덩이 속에서 몸 앞을 감아 턱 밑까지 (극좌표), 까딱이는 끝이 시작하는 점 번호 */
  tail: {
    radius: [0.17, 0.11],
    path: [
      [5.55, 0.6, 0.36],
      [5.45, 0.95, 0.22],
      [5.2, 1.16, 0.165],
      [4.95, 1.2, 0.155],
      [4.7, 1.2, 0.16],
      [4.52, 1.16, 0.19],
      [4.42, 1.12, 0.21],
    ],
    joint: 3,
  },
  /** 털 껍질: 겹 수, 털 길이(약 9mm), 겹마다 털이 남는 몫(아래 → 위), 겹 색을 어둡게 하는 몫 (속털 그늘) */
  fur: { layers: 4, length: 0.1, coverage: [0.46, 0.36, 0.26, 0.16], shade: [0.78, 0.86, 0.93, 1] },
  /** 숨: 한 번 쉬는 초, 위아래로 부푸는 몫, 옆으로 부푸는 몫 */
  breath: { period: 3.6, rise: 0.02, swell: 0.012 },
  /** 꼬리 끝 까딱임: 느린 흔들림·잔 흔들림의 크기(rad)와 빠르기(rad/초). 마디를 지나는 z축으로 돈다 (윗면을 따라 옆으로) */
  sway: { slow: [0.06, 0.6], quick: [0.025, 1.9] },
  /** sRGB: 털 배(밝은 크림)·옆(치즈)·등(짙은 치즈)·줄무늬, 흰 털, 분홍(귀 안), 코, 짙은(감은 눈) */
  colors: { belly: '#f1d5ad', side: '#e29a5b', back: '#c86c33', stripe: '#97461c', white: '#f3ece0', pink: '#e2a19c', nose: '#c9827c', dark: '#3a2a24' },
  /** 방 빛 배율: 저녁 방 남색 빛에서도 치즈색이 읽히게 모니터 케이스(`roomBoost` 2.4)만큼 받는다 */
  boost: 1.6,
  fill: 2.4,
  /** 털 광택: 보풀 광택 세기·퍼짐, 털 결 노멀 세기 */
  sheen: 0.35,
  sheenRoughness: 0.6,
  normalScale: 0.6,
} as const;

export interface DeskCat {
  readonly group: Group;
}

type Vec3 = readonly [number, number, number];

/** 털 그림 크기와 칸 (그림 위쪽 띠 = v 위쪽). 털 무늬는 v 0 ~ `FUR_TOP`에 그린다. 칸은 128px 넷: 흰 털·분홍·코·짙은 */
const TEXTURE = 512;
const SWATCH_ROWS = 64;
const FUR_ROW = 80;
const FUR_TOP = 1 - FUR_ROW / TEXTURE;
const SWATCHES = { white: 0, pink: 1, nose: 2, dark: 3 } as const;
type Swatch = keyof typeof SWATCHES;
const SWATCH_WIDTH = TEXTURE / 4;
/** 칸 안의 uv (흰 털은 털 결이 보이게 칸 안에서 펼친다) */
const swatchUv = (swatch: Swatch, s = 0.5, t = 0.5): [number, number] => [
  (SWATCHES[swatch] * SWATCH_WIDTH + 8 + s * (SWATCH_WIDTH - 16)) / TEXTURE,
  1 - (8 + t * (SWATCH_ROWS - 16)) / TEXTURE,
];

/** 털 무늬 v: 높이 z(월드)를 털 그림의 밝은 배 → 짙은 등으로 */
export const furV = (z: number): number => Math.min(Math.max(z / 1.2, 0), 1) * (FUR_TOP - 0.03) + 0.01;

const CURL_CENTER = CAT.curl.center;
/** 극좌표 [각, 거리, 높이] → 그룹 좌표 */
export function polar([angle, distance, height]: readonly number[]): Vector3 {
  return new Vector3(CURL_CENTER[0] + distance * Math.cos(angle), CURL_CENTER[1] + distance * Math.sin(angle), height);
}
/** 등뼈 위 몫 t (0 엉덩이 ~ 1 어깨) → 각 */
const arcAngle = (t: number) => CAT.curl.from + (CAT.curl.to - CAT.curl.from) * t;
/** 그룹 좌표 점의 등뼈 몫 (가까운 각 `near` 둘레로 풀어서 잰다) */
function arcT(x: number, y: number, near: number): number {
  let a = Math.atan2(y - CURL_CENTER[1], x - CURL_CENTER[0]);
  while (a - near > Math.PI) a -= Math.PI * 2;
  while (a - near < -Math.PI) a += Math.PI * 2;
  return (a - CAT.curl.from) / (CAT.curl.to - CAT.curl.from);
}
/** 몸 털 uv: 줄무늬가 등뼈를 가로지르고(u = 등뼈 몫) 아래로 갈수록 옅어진다(v = 높이) */
const bodyUv = (t: number, z: number): [number, number] => [0.04 + 0.84 * Math.min(Math.max(t, -0.04), 1.04), furV(z)];

/** 바닥(z 0) 아래로 나온 점을 바닥에 눌러 평평하게 한다 (모니터 윗면에 닿는 배) */
function flattenBottom(geometry: BufferGeometry): BufferGeometry {
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) p.setZ(i, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** 타원체 (가운데, 반지름, 수평 돌림) */
function ellipsoid(center: Vec3 | Vector3, radii: Vec3, segments = 20, turn = 0): BufferGeometry {
  const g = new SphereGeometry(1, segments, Math.round(segments * 0.6));
  g.rotateX(Math.PI / 2);
  g.scale(...radii);
  if (turn) g.rotateZ(turn);
  if (center instanceof Vector3) g.translate(center.x, center.y, center.z);
  else g.translate(...center);
  return g;
}

/** 말린 몸 위 타원체: 극좌표 자리, 반지름(바깥·앞뒤·위). 바깥 축이 말린 가운데에서 바깥을 본다 */
const curlEllipsoid = (at: readonly number[], radii: Vec3, segments = 18) => ellipsoid(polar(at), radii, segments, at[0]);

/** 점마다 uv를 정한다 (위치 → uv) */
function setUv(geometry: BufferGeometry, uvOf: (x: number, y: number, z: number) => [number, number]): BufferGeometry {
  const p = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ...uvOf(p.getX(i), p.getY(i), p.getZ(i)));
  return geometry;
}

const fract = (x: number) => x - Math.floor(x);
/** 말린 몸 위에 놓인 털 부품: 등뼈 몫으로 u, 높이로 v */
const curlFur = (g: BufferGeometry, near: number) => setUv(g, (x, y, z) => bodyUv(arcT(x, y, near), z));
/** 흰 털 칸: 칸 안에서 x·y로 펼친다 (흰 털에도 털 결이 보이게) */
const whiteFur = (g: BufferGeometry, scale = 1.2) => setUv(g, (x, y) => swatchUv('white', fract(x * scale + 0.5), fract(y * scale * 0.7 + 0.5)));
/** 한 칸 색 */
const solid = (g: BufferGeometry, swatch: Swatch) => {
  const [u, v] = swatchUv(swatch);
  return setUv(g, () => [u, v]);
};

/** 점·uv·면 번호로 메시 꼴을 만든다 (노멀은 면에서) */
function gridGeometry(positions: number[], uvs: number[], columns: number, rows: number): BufferGeometry {
  const index: number[] = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j;
      const b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * 말린 몸통: 등뼈 원호를 따라 타원 단면을 쓸어 만든다. 단면은 엉덩이 쪽이 넓고 등 가운데가 높으며, 양 끝은 둥글게 닫힌다.
 * 단면 이음매는 바닥(평평하게 눌린 곳)에 둔다.
 */
function curlBody(rings = 40, around = 18): BufferGeometry {
  const { curl, section } = CAT;
  const [h0, h1, h2] = section.height;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const angle = arcAngle(t);
    // 둥근 끝: 끝에서 이 몫 안쪽은 반지름이 원처럼 줄어든다
    const edge = Math.min(t / section.ends[0], (1 - t) / section.ends[1], 1);
    const round = Math.sqrt(Math.max(0, 1 - (1 - edge) ** 2));
    const hump = Math.sin(Math.PI * t);
    const middle = t < 0.5 ? h0 + (h1 - h0) * hump : h2 + (h1 - h2) * hump;
    const width = (section.width[0] + (section.width[1] - section.width[0]) * t) * round;
    const height = middle * round;
    const lift = 0.8 * middle;
    for (let j = 0; j <= around; j++) {
      const phi = -Math.PI / 2 + (j / around) * Math.PI * 2;
      const r = curl.radius + width * Math.cos(phi);
      const z = Math.max(lift + height * Math.sin(phi), 0);
      positions.push(curl.center[0] + r * Math.cos(angle), curl.center[1] + r * Math.sin(angle), z);
      uvs.push(...bodyUv(t, z));
    }
  }
  return gridGeometry(positions, uvs, around, rings);
}

/** 꼬리 길 (그룹 좌표) */
const tailCurve = () => new CatmullRomCurve3(CAT.tail.path.map(polar));
/** 꼬리 길 위 몫: 까딱이는 끝이 시작하는 곳 */
const tailJointS = () => CAT.tail.joint / (CAT.tail.path.length - 1);

/**
 * 가늘어지는 꼬리 관 (길 몫 s0 ~ s1, `cap`이면 끝을 둥글게 오므린다). uv u = 길이(고리 줄무늬), v = 둘레(등 쪽이 짙다).
 * 이음매는 아래쪽에 둔다. `origin`을 빼서 그 점 기준 좌표로 돌려준다.
 */
function tailTube(s0: number, s1: number, origin: Vector3, cap: boolean, steps = 22, around = 10): BufferGeometry {
  const curve = tailCurve();
  const [r0, r1] = CAT.tail.radius;
  const positions: number[] = [];
  const uvs: number[] = [];
  const up = new Vector3(0, 0, 1);
  for (let i = 0; i <= steps; i++) {
    const s = s0 + ((s1 - s0) * i) / steps;
    const p = curve.getPointAt(s);
    const tangent = curve.getTangentAt(s);
    const side = new Vector3().crossVectors(tangent, up).normalize();
    const lift = new Vector3().crossVectors(side, tangent).normalize();
    const tip = cap ? Math.min((1 - s) / 0.08, 1) : 1;
    const radius = (r0 + (r1 - r0) * s) * Math.sqrt(Math.max(0, 1 - (1 - tip) ** 2));
    for (let j = 0; j <= around; j++) {
      const phi = -Math.PI / 2 + (j / around) * Math.PI * 2;
      const q = p.clone().addScaledVector(side, radius * Math.cos(phi)).addScaledVector(lift, radius * Math.sin(phi)).sub(origin);
      positions.push(q.x, q.y, q.z);
      uvs.push(0.08 + s * 0.8, 0.36 + 0.3 * (0.5 + 0.5 * Math.sin(phi)));
    }
  }
  return gridGeometry(positions, uvs, around, steps);
}

/** 꼬리 끝이 까딱이는 마디 (그룹 좌표) */
export const catTailJoint = (): Vector3 => tailCurve().getPointAt(tailJointS());

/** 머리 겉면 앞쪽 y (머리 제 좌표 x·z에서) */
function headFront(x: number, z: number): number {
  const [a, b, c] = CAT.head.radii;
  return -b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - (z / c) ** 2));
}

/** 머리 털 (머리 제 좌표): 이마에 세로 줄무늬가 서게 x로 펼치고, 높이로 짙어진다 */
const headFur = (g: BufferGeometry) => setUv(g, (x, _y, z) => [0.5 + x * 0.32, furV(z * 1.1 + 0.62)]);

/** 머리를 제 좌표에서 자리로: 숙이고(코가 아래로), 옆으로 기울이고(볼을 앞발에), 보는 쪽으로 돌려 어깨 앞에 얹는다 */
function headPlace(): Matrix4 {
  const { head } = CAT;
  return new Matrix4()
    .makeTranslation(polar(head.at))
    .multiply(new Matrix4().makeRotationZ(head.turn))
    .multiply(new Matrix4().makeRotationY(head.roll))
    .multiply(new Matrix4().makeRotationX(head.nod));
}

/** 머리와 얼굴 (그룹 좌표). 털 부품과 털 없는 부품(귀 안·코·눈)을 나눠 준다 */
function headGeometry(): { fur: BufferGeometry; bare: BufferGeometry } {
  const { head, ear, cheek } = CAT;
  const fur: BufferGeometry[] = [headFur(ellipsoid([0, 0, 0], head.radii, 24))];
  const bare: BufferGeometry[] = [];
  for (const side of [-1, 1]) fur.push(headFur(ellipsoid([side * cheek.center[0], cheek.center[1], cheek.center[2]], cheek.radii, 16)));
  // 귀: 앞뒤로 납작한 원뿔을 바깥으로 벌린다. 앞에 붙인 분홍 안쪽은 꼭짓점이 같고 앞뒤 기울기가 같은 좁은 원뿔을 조금 앞으로 낸 것
  for (const side of [-1, 1]) {
    const place = (radius: number, height: number, depth: number, forward: number) => {
      const g = new ConeGeometry(radius, height, 12, 1);
      g.translate(0, -height / 2, 0); // 꼭짓점이 원점
      g.scale(1, 1, depth);
      g.rotateX(Math.PI / 2);
      g.rotateY(side * ear.splay);
      g.translate(side * ear.tip[0], ear.tip[1] + forward, ear.tip[2]);
      return g;
    };
    fur.push(headFur(place(ear.radius, ear.height, 0.5, 0)));
    const innerRadius = ear.radius * 0.62;
    const innerHeight = ear.height * 0.85;
    const depth = (0.5 * ear.radius * innerHeight) / (ear.height * innerRadius);
    bare.push(solid(place(innerRadius, innerHeight, depth, -0.012), 'pink'));
  }
  // 흰 주둥이 둘과 턱, 그 위 코 (위가 넓은 세모꼴이 되게 납작한 타원체 둘)
  for (const side of [-1, 1]) fur.push(whiteFur(ellipsoid([side * 0.1, -0.43, -0.15], [0.135, 0.13, 0.12], 14)));
  fur.push(whiteFur(ellipsoid([0, -0.37, -0.26], [0.11, 0.1, 0.085], 12)));
  bare.push(solid(ellipsoid([0, -0.555, -0.06], [0.07, 0.035, 0.035], 10), 'nose'));
  bare.push(solid(ellipsoid([0, -0.55, -0.1], [0.035, 0.03, 0.035], 8), 'nose'));
  // 감은 눈: 얼굴 겉면을 따라 아래로 휜 짧은 선
  for (const side of [-1, 1]) {
    const points: Vector3[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 4 - 1;
      const x = side * 0.2 + t * 0.1;
      const z = 0.06 - 0.03 * (1 - t * t);
      points.push(new Vector3(x, headFront(x, z) - 0.012, z));
    }
    bare.push(solid(new TubeGeometry(new CatmullRomCurve3(points), 10, 0.018, 5), 'dark'));
  }
  const place = headPlace();
  const merge = (parts: BufferGeometry[]) => {
    const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
    for (const g of parts) g.dispose();
    merged.applyMatrix4(place);
    return merged;
  };
  return { fur: merge(fur), bare: merge(bare) };
}

/** 몸의 털 부품 (털 껍질도 이것으로 만든다): 몸통, 허벅지, 흰 가슴·발, 꼬리 뿌리 쪽, 머리 털. 그룹 좌표 */
export function catFurGeometry(): BufferGeometry {
  const { thigh, paws, bib } = CAT;
  const parts: BufferGeometry[] = [
    curlBody(),
    curlFur(flattenBottom(curlEllipsoid(thigh.at, thigh.radii)), thigh.at[0]),
    whiteFur(flattenBottom(curlEllipsoid(bib.at, bib.radii, 14))),
  ];
  for (const paw of paws) parts.push(whiteFur(flattenBottom(curlEllipsoid(paw.at, paw.radii, 14)), 2.4));
  parts.push(tailTube(0, tailJointS(), new Vector3(), false));
  parts.push(headGeometry().fur);
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const g of parts) g.dispose();
  return merged;
}

/** 숨 쉬는 몸 전체 (털 부품 + 털 없는 귀 안·코·눈). 그룹 좌표 */
export function catBodyGeometry(): BufferGeometry {
  const fur = catFurGeometry();
  const { bare } = headGeometry();
  const merged = mergeGeometries([fur, bare]);
  fur.dispose();
  bare.dispose();
  return merged;
}

/** 까딱이는 꼬리 끝 (마디 기준 좌표, 끝에 둥근 마개) */
export function catTailGeometry(): BufferGeometry {
  const tube = tailTube(tailJointS(), 1, catTailJoint(), true, 18);
  const g = tube.toNonIndexed();
  tube.dispose();
  return g;
}

/**
 * 털 껍질: 털 부품을 노멀 방향으로 겹마다 조금씩 부풀린 사본들. uv v는 털 끝 그림의 겹 칸(`furTextures`의 shellMap)으로 옮긴다.
 * 바닥 아래로 내려간 점은 바닥(`floor`, 이 좌표에서의 z) 바로 위에 둔다.
 */
export function furShells(geometry: BufferGeometry, floor = 0): BufferGeometry {
  const { layers, length } = CAT.fur;
  const shells: BufferGeometry[] = [];
  for (let k = 0; k < layers; k++) {
    const g = geometry.clone();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    const h = (length * (k + 1)) / layers;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) + n.getX(i) * h, p.getY(i) + n.getY(i) * h, Math.max(p.getZ(i) + n.getZ(i) * h, floor + 0.004));
      uv.setY(i, (k + uv.getY(i)) / layers);
    }
    shells.push(g);
  }
  const merged = mergeGeometries(shells);
  for (const g of shells) g.dispose();
  return merged;
}

// ---- 털 그림 ----

/** 고정된 씨앗의 가짜 난수 (그림이 매번 같다) */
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
/** 정수 격자 해시 → 0~1 */
function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 부드러운 값 잡음 (격자 크기 `cell` 픽셀) */
function noise(x: number, y: number, cell: number, seed: number): number {
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash(a + seed * 131, b + seed * 71);
  const top = h(ix, iy) + (h(ix + 1, iy) - h(ix, iy)) * sx;
  const bottom = h(ix, iy + 1) + (h(ix + 1, iy + 1) - h(ix, iy + 1)) * sx;
  return top + (bottom - top) * sy;
}

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 털 무늬 바탕 색 (그림 픽셀 x, 줄 row): 배 → 등 그러데이션, 잡음에 물결진 줄무늬, 등 줄, 얼룩 */
export function furBase(x: number, row: number): [number, number, number] {
  const { colors } = CAT;
  const u = x / TEXTURE;
  const v = 1 - row / TEXTURE;
  const t = v / FUR_TOP;
  const base = t < 0.25 ? rgb(colors.belly) : t < 0.55 ? mix(rgb(colors.belly), rgb(colors.side), (t - 0.25) / 0.3) : mix(rgb(colors.side), rgb(colors.back), (t - 0.55) / 0.45);
  // 줄무늬: 등뼈를 가로지르는 띠 (u 방향으로 15개쯤), 잡음으로 굽고 끊긴다. 배 쪽에서는 사라진다
  const warp = (noise(x, row, 48, 1) - 0.5) * 1.1 + (noise(x, row, 14, 2) - 0.5) * 0.35;
  const band = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (u * 15 + warp));
  const strength = smooth(0.32, 0.7, t);
  const stripe = smooth(0.55, 0.82, band) * strength * (0.75 + 0.25 * noise(x, row, 20, 3));
  // 등 줄: 맨 위가 조금 더 짙다
  const spine = smooth(0.85, 1, t) * 0.35;
  const mottle = 0.92 + 0.16 * noise(x, row, 9, 4);
  const c = mix(base, rgb(colors.stripe), Math.min(stripe * 0.85 + spine, 0.9));
  return c.map((value) => Math.min(255, value * mottle)) as [number, number, number];
}

interface FurTextures {
  readonly map: Texture;
  readonly normalMap: Texture;
  readonly shellMap: Texture;
}

/**
 * 털 그림 셋을 만든다 (문서·캔버스가 없으면 null).
 * - 색: 바탕 무늬 위에 털 결(−u, 꼬리 쪽) 따라 짧은 획 약 3만 개. 획 색은 뿌리 자리 바탕 색에 밝기를 흔들고 끝을 밝게.
 * - 노멀: 같은 획을 높이로 그린 그림의 기울기.
 * - 털 끝: 겹 칸 넷(자료 줄 0 = v 0부터 쌓음)에 색 그림을 눌러 담고, 알파는 픽셀마다 털이 그 겹까지 자랐는지 (위 겹일수록 성기다).
 *   캔버스는 알파 0인 픽셀의 색을 버리므로 자료 그림(`DataTexture`)으로 만든다.
 */
function furTextures(): FurTextures | null {
  if (typeof document === 'undefined') return null;
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TEXTURE;
    return canvas;
  };
  const colorCanvas = make();
  const heightCanvas = make();
  const ctx = colorCanvas.getContext('2d');
  const hctx = heightCanvas.getContext('2d');
  if (!ctx || !hctx) return null;
  const { colors } = CAT;

  // 바탕: 털 무늬와 칸
  const base = ctx.createImageData(TEXTURE, TEXTURE);
  const swatchNames = Object.keys(SWATCHES) as Swatch[];
  for (let row = 0; row < TEXTURE; row++)
    for (let x = 0; x < TEXTURE; x++) {
      let c: readonly number[];
      if (row < FUR_ROW - 16) {
        const swatch = swatchNames[Math.floor(x / SWATCH_WIDTH)];
        c = rgb(colors[swatch]);
        if (swatch !== 'dark') c = c.map((value) => value * (0.94 + 0.08 * noise(x, row, 6, 5)));
      } else c = furBase(x, Math.max(row, FUR_ROW));
      const i = (row * TEXTURE + x) * 4;
      base.data[i] = c[0];
      base.data[i + 1] = c[1];
      base.data[i + 2] = c[2];
      base.data[i + 3] = 255;
    }
  ctx.putImageData(base, 0, 0);
  hctx.fillStyle = '#000';
  hctx.fillRect(0, 0, TEXTURE, TEXTURE);

  // 털 획: 털 무늬 자리와 흰 털 칸에만 (칸 밖으로 번지지 않게 자른다)
  const rand = random(7);
  const regions: [number, number, number, number, number][] = [
    [0, FUR_ROW - 8, TEXTURE, TEXTURE - FUR_ROW + 8, 30000],
    [0, 0, SWATCH_WIDTH, SWATCH_ROWS, 2500],
  ];
  for (const [rx, ry, rw, rh, count] of regions) {
    for (const c of [ctx, hctx]) {
      c.save();
      c.beginPath();
      c.rect(rx, ry, rw, rh);
      c.clip();
      c.lineCap = 'round';
    }
    for (let k = 0; k < count; k++) {
      const x = rx + rand() * rw;
      const y = ry + rand() * rh;
      const length = 4 + rand() * 9;
      // 털 결: 꼬리 쪽(−u, 왼쪽)으로 눕고 조금 아래로 (흰 털 칸은 아래로)
      const angle = (ry === 0 ? Math.PI / 2 : Math.PI + 0.25) + (rand() - 0.5) * 0.7;
      const ex = x + Math.cos(angle) * length;
      const ey = y + Math.sin(angle) * length;
      const pi = (Math.floor(Math.min(y, TEXTURE - 1)) * TEXTURE + Math.floor(Math.min(x, TEXTURE - 1))) * 4;
      const shade = 0.82 + rand() * 0.34;
      const root = [base.data[pi], base.data[pi + 1], base.data[pi + 2]].map((value) => Math.min(255, Math.round(value * shade)));
      const tip = root.map((value) => Math.min(255, Math.round(value * 1.12 + 10)));
      const gradient = ctx.createLinearGradient(x, y, ex, ey);
      gradient.addColorStop(0, `rgba(${root[0]},${root[1]},${root[2]},0.75)`);
      gradient.addColorStop(1, `rgba(${tip[0]},${tip[1]},${tip[2]},0.55)`);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 0.8 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + ex) / 2 + (rand() - 0.5) * 2, (y + ey) / 2 + (rand() - 0.5) * 2, ex, ey);
      ctx.stroke();
      hctx.strokeStyle = `rgba(255,255,255,${0.25 + rand() * 0.2})`;
      hctx.lineWidth = 1.2;
      hctx.beginPath();
      hctx.moveTo(x, y);
      hctx.lineTo(ex, ey);
      hctx.stroke();
    }
    ctx.restore();
    hctx.restore();
  }

  // 노멀: 높이 그림의 기울기 (캔버스 아래쪽 = v 아래쪽이라 v 기울기는 줄 방향의 반대). 털 없는 칸은 평평하게
  const heights = hctx.getImageData(0, 0, TEXTURE, TEXTURE).data;
  const normals = hctx.createImageData(TEXTURE, TEXTURE);
  const at = (x: number, y: number) => heights[(Math.min(Math.max(y, 0), TEXTURE - 1) * TEXTURE + Math.min(Math.max(x, 0), TEXTURE - 1)) * 4] / 255;
  for (let y = 0; y < TEXTURE; y++)
    for (let x = 0; x < TEXTURE; x++) {
      const i = (y * TEXTURE + x) * 4;
      const bare = y < FUR_ROW - 8 && x >= SWATCH_WIDTH;
      const du = bare ? 0 : (at(x + 1, y) - at(x - 1, y)) * 1.6;
      const dv = bare ? 0 : -(at(x, y + 1) - at(x, y - 1)) * 1.6;
      const len = Math.hypot(du, dv, 1);
      normals.data[i] = Math.round((-du / len) * 127.5 + 127.5);
      normals.data[i + 1] = Math.round((-dv / len) * 127.5 + 127.5);
      normals.data[i + 2] = Math.round((1 / len) * 127.5 + 127.5);
      normals.data[i + 3] = 255;
    }
  hctx.putImageData(normals, 0, 0);

  // 털 끝: 겹 칸 k는 자료 줄 k × 칸 높이부터. 칸 안의 줄 → 색 그림의 v
  const colorData = ctx.getImageData(0, 0, TEXTURE, TEXTURE).data;
  const { layers, coverage, shade } = CAT.fur;
  const tile = TEXTURE / 2;
  const shell = new Uint8Array(TEXTURE * tile * layers * 4);
  for (let k = 0; k < layers; k++)
    for (let r = 0; r < tile; r++) {
      const row = Math.min(TEXTURE - 1, Math.floor((1 - (r + 0.5) / tile) * TEXTURE));
      for (let x = 0; x < TEXTURE; x++) {
        const src = (row * TEXTURE + x) * 4;
        const dst = ((k * tile + r) * TEXTURE + x) * 4;
        const furred = row >= FUR_ROW - 8 || x < SWATCH_WIDTH;
        // 같은 털은 겹마다 같은 해시라 위로 갈수록 가늘게 끝난다
        shell[dst] = colorData[src] * shade[k];
        shell[dst + 1] = colorData[src + 1] * shade[k];
        shell[dst + 2] = colorData[src + 2] * shade[k];
        shell[dst + 3] = furred && hash(x, r) < coverage[k] ? 255 : 0;
      }
    }

  const map = new CanvasTexture(colorCanvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = new CanvasTexture(heightCanvas);
  normalMap.anisotropy = 4;
  const shellMap = new DataTexture(shell, TEXTURE, tile * layers, RGBAFormat);
  shellMap.colorSpace = SRGBColorSpace;
  shellMap.generateMipmaps = true;
  shellMap.minFilter = LinearMipmapLinearFilter;
  shellMap.anisotropy = 4;
  shellMap.needsUpdate = true;
  return { map, normalMap, shellMap };
}

let textures: FurTextures | null | undefined;

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 자는 고양이 하나. 자리는 부르는 쪽이 정한다 (책상 판 위, 모니터 몸통 윗면 높이로 들어 올린다. `deskObjects.ts`) */
export function createDeskCat(): DeskCat {
  if (textures === undefined) textures = furTextures();
  const lit = { roughness: 0.9, boost: CAT.boost, fill: CAT.fill, sheen: CAT.sheen, sheenRoughness: CAT.sheenRoughness } as const;
  const fur = finish({ ...lit, map: textures?.map, normalMap: textures?.normalMap, normalScale: CAT.normalScale, wear: 'fabric' });
  const shellFur = textures ? finish({ ...lit, map: textures.shellMap, alphaTest: 0.5 }) : null;

  const group = new Group();
  group.name = 'cat';
  const body = new Mesh(catBodyGeometry(), fur);
  body.castShadow = true;
  group.add(body);
  const joint = catTailJoint();
  const tailGeometry = catTailGeometry();
  const tail = new Mesh(tailGeometry, fur);
  tail.position.copy(joint);
  tail.castShadow = true;
  group.add(tail);
  if (shellFur) {
    const furGeometry = catFurGeometry();
    body.add(new Mesh(furShells(furGeometry), shellFur));
    tail.add(new Mesh(furShells(tailGeometry, -joint.z), shellFur));
    furGeometry.dispose();
  }

  // 그리기 직전에 시각으로 자세를 정한다 (선풍기 날개처럼 장면 갱신 고리 없이). 시각이 같으면 몇 번 불려도 같은 자세다.
  const still = reduceMotion();
  const { breath, sway } = CAT;
  const breathe = () => {
    const t = still ? 0 : performance.now() / 1000;
    const s = Math.sin((t / breath.period) * Math.PI * 2);
    body.scale.set(1 + breath.swell * s, 1 + breath.swell * s, 1 + breath.rise * s);
    body.updateMatrixWorld(true);
  };
  const swing = () => {
    const t = still ? 0 : performance.now() / 1000;
    tail.rotation.z = sway.slow[0] * Math.sin(t * sway.slow[1]) + sway.quick[0] * Math.sin(t * sway.quick[1] + 1) ** 3;
    tail.updateMatrixWorld(true);
  };
  body.onBeforeRender = breathe;
  tail.onBeforeRender = swing;
  breathe();
  swing();
  return { group };
}
