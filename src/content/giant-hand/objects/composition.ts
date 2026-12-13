/**
 * 원화 구도를 큐브로 옮긴 배치 (docs/content/giantHand.md "배치"). 자리와 굵기는 원화의 픽셀로, 앞뒤는 깊이로 적는다.
 * GPU와 DOM에 의존하지 않는다.
 */
import { at, lengthAt, onPlane, type Vec3 } from './view';
import { groundAt } from './terrain';

export type Kind = 'skin' | 'nail' | 'coat' | 'patch' | 'hair' | 'boot' | 'skirt' | 'bird' | 'rock' | 'rib' | 'moss' | 'farMountain';

/** 큐브 하나. `from`→`to`가 긴 축(세로)이고 `width`는 화면에서 보이는 폭, `thickness`는 앞뒤 두께 */
export interface Block {
  kind: Kind;
  from: Vec3;
  to: Vec3;
  width: number;
  thickness: number;
}

/** 원화의 점: [u, v, 깊이] */
type Joint = readonly [number, number, number];

/** 두 점을 잇는 큐브. 폭·두께는 두 점 깊이의 가운데에서 잰 원화 픽셀 */
function bar(kind: Kind, a: Joint, b: Joint, width: number, thickness = width): Block {
  const depth = (a[2] + b[2]) / 2;
  return { kind, from: at(...a), to: at(...b), width: lengthAt(width, depth), thickness: lengthAt(thickness, depth) };
}

/** 마디를 차례로 잇는 큐브 줄. `widths`는 마디 사이마다 하나 */
function chain(kind: Kind, joints: readonly Joint[], widths: readonly number[]): Block[] {
  return widths.map((width, i) => bar(kind, joints[i], joints[i + 1], width));
}

/** 거인의 손: 왼쪽에서 뻗은 엄지, 오른쪽에 선 네 손가락, 연못을 두른 뒤쪽 */
const HAND: Block[] = [
  // 엄지
  ...chain('skin', [[-40, 515, 10], [95, 660, 8.5], [215, 772, 7.7], [340, 855, 7.25]], [175, 165, 130]),
  bar('nail', [262, 822, 6.85], [335, 862, 6.8], 68, 14),
  // 손바닥과 손바닥 아래
  bar('skin', [230, 800, 9], [520, 850, 8.9], 130, 120),
  bar('skin', [340, 885, 8.6], [560, 880, 8.5], 110, 90),
  // 앞쪽 큰 손가락
  ...chain('skin', [[520, 905, 8.4], [575, 775, 8], [578, 665, 7.8], [592, 560, 7.7]], [150, 135, 118]),
  bar('nail', [600, 572, 7.3], [603, 648, 7.3], 52, 12),
  // 가운데 손가락
  ...chain('skin', [[560, 780, 9.6], [638, 655, 9.2], [652, 555, 9.1], [660, 460, 9]], [115, 108, 92]),
  bar('nail', [680, 478, 8.55], [680, 545, 8.55], 34, 10),
  // 뒤쪽 손가락
  ...chain('skin', [[510, 580, 11], [560, 505, 10.6], [590, 440, 10.4], [598, 370, 10.3]], [100, 95, 82]),
  bar('nail', [622, 385, 9.85], [622, 440, 9.85], 26, 8),
  // 아래쪽 손가락
  ...chain('skin', [[540, 905, 9], [635, 830, 8.6], [672, 740, 8.4], [692, 650, 8.35]], [105, 100, 85]),
  bar('nail', [700, 665, 7.95], [690, 715, 7.95], 30, 8),
  // 연못 뒤를 두르는 마디
  ...chain('skin', [[560, 535, 11.6], [470, 508, 12.4], [390, 500, 12.8], [330, 505, 13]], [75, 62, 52]),
];

/** 소녀 (원화 키 약 415px) */
const GIRL: Block[] = [
  bar('boot', [447, 1165, 7.38], [450, 1112, 7.38], 30, 40),
  bar('boot', [488, 1168, 7.38], [486, 1112, 7.38], 30, 40),
  bar('skirt', [467, 1118, 7.38], [467, 1070, 7.38], 100, 60),
  bar('coat', [470, 1080, 7.38], [462, 815, 7.38], 118, 70),
  bar('patch', [460, 1060, 7.12], [460, 1008, 7.12], 44, 6),
  bar('patch', [502, 1000, 7.12], [502, 965, 7.12], 28, 6),
  bar('patch', [447, 885, 7.12], [447, 860, 7.12], 26, 6),
  bar('hair', [462, 822, 7.35], [452, 757, 7.35], 70, 65),
  // 엄지에 댄 팔
  bar('coat', [435, 840, 7.3], [375, 866, 7.2], 36),
  bar('skin', [375, 866, 7.2], [358, 815, 7.1], 20),
];

/** 나는 새: [u, v, 날개 폭, 깊이] */
const FLYING: readonly (readonly [number, number, number, number])[] = [
  [240, 260, 34, 13],
  [226, 284, 26, 13],
  [210, 343, 28, 12],
  [290, 366, 34, 11.5],
  [388, 344, 34, 12],
  [397, 420, 36, 11.5],
  [486, 296, 30, 13],
  [544, 340, 32, 12.5],
  [508, 203, 28, 14],
  [352, 246, 12, 16],
];

/** 새 한 마리: V 꼴로 벌린 두 날개 */
function flyingBird([u, v, span, depth]: (typeof FLYING)[number]): Block[] {
  const half = span / 2;
  return [
    bar('bird', [u - half, v - half * 0.8, depth], [u, v + 2, depth], 8, 6),
    bar('bird', [u, v + 2, depth], [u + half, v - half * 0.5, depth], 8, 6),
  ];
}

/** 연못 물 높이 (m) */
export const WATER_HEIGHT = 1.45;

/** 연못 둘레 (원화 픽셀, 시계 방향) */
const POND_OUTLINE: readonly (readonly [number, number])[] = [
  [185, 562],
  [245, 540],
  [345, 532],
  [450, 540],
  [548, 555],
  [515, 615],
  [440, 645],
  [350, 675],
  [270, 650],
  [210, 610],
];

export const POND: readonly Vec3[] = POND_OUTLINE.map(([u, v]) => onPlane(u, v, WATER_HEIGHT));

/** 물 위의 새 [u, v] (v는 새의 발밑) */
const SWIMMING: readonly (readonly [number, number])[] = [
  [272, 582],
  [330, 598],
  [358, 592],
  [397, 577],
  [413, 589],
  [443, 588],
  [469, 576],
  [492, 585],
];

function swimmingBird([u, v]: (typeof SWIMMING)[number]): Block {
  const foot = onPlane(u, v, WATER_HEIGHT);
  const size = 0.11;
  return { kind: 'bird', from: foot, to: [foot[0], foot[1] + size * 1.4, foot[2]], width: size, thickness: size };
}

/** 땅에 놓는 덩어리: [u, v, 폭, 높이] (원화 픽셀, v는 밑면 가운데) */
type Patch = readonly [number, number, number, number];

/** 앞 풀밭의 납작한 돌 */
const ROCKS: readonly Patch[] = [
  [600, 1000, 105, 45],
  [690, 950, 70, 30],
  [650, 1060, 80, 30],
  [610, 1095, 115, 40],
  [700, 1125, 70, 30],
  [650, 1195, 130, 48],
  [690, 1270, 140, 55],
  [560, 1300, 110, 40],
  [90, 960, 170, 60],
  [60, 1190, 170, 65],
  [180, 1265, 200, 70],
  [60, 1300, 140, 45],
  [310, 1015, 70, 30],
  [240, 990, 60, 25],
  [200, 1130, 70, 28],
  [370, 1235, 75, 30],
  [330, 1100, 45, 20],
];

/** 이끼·풀 덩어리 */
const MOSS: readonly Patch[] = [
  // 앞 풀밭
  [60, 1110, 130, 40],
  [110, 990, 110, 45],
  [40, 1170, 90, 35],
  [130, 1215, 70, 30],
];

/** 손 위에 덮인 이끼와 연못가 바위·풀: 두 점을 잇는 큐브 */
const ON_HAND: Block[] = [
  // 왼쪽 위 이끼 둔덕
  ...chain('moss', [[-30, 300, 10.6], [90, 345, 10.6], [150, 440, 10.4], [210, 520, 10.6]], [110, 85, 60]),
  bar('moss', [145, 360, 14], [330, 450, 13.6], 60, 80),
  bar('moss', [330, 465, 13.4], [500, 478, 13.4], 30, 60),
  // 연못 왼쪽 뒤의 바위
  bar('rock', [160, 440, 13], [300, 490, 13], 70, 60),
  bar('rock', [300, 495, 13.2], [350, 510, 13.2], 45),
  // 연못 왼쪽·앞 가장자리의 풀
  ...chain('moss', [[120, 540, 9.6], [200, 630, 9.1], [300, 700, 8.9], [400, 745, 8.6]], [70, 65, 80]),
  bar('moss', [360, 672, 9.3], [455, 650, 9.3], 45),
  // 연못 앞 돌
  bar('rock', [345, 700, 8.9], [425, 715, 8.9], 45),
  bar('rock', [440, 645, 9.6], [500, 660, 9.6], 48),
  bar('rock', [450, 715, 9.2], [515, 690, 9.2], 55),
  // 엄지 위 이끼
  bar('moss', [0, 610, 8.1], [85, 660, 8], 45, 60),
  bar('moss', [95, 685, 7.3], [170, 690, 7.2], 35, 40),
];

function onGround(kind: Kind, [u, v, width, height]: Patch): Block[] {
  const foot = groundAt(u, v);
  if (!foot) return [];
  const depth = -foot[2];
  const tall = lengthAt(height, depth);
  return [{ kind, from: [foot[0], foot[1] - tall * 0.4, foot[2]], to: [foot[0], foot[1] + tall * 0.6, foot[2]], width: lengthAt(width, depth), thickness: lengthAt(width, depth) * 0.6 }];
}

/** 비탈을 따라 눕는 띠: 원화의 점들을 잇는 선을 땅 위에 깐다. `width`는 띠의 폭(원화 픽셀) */
type Band = readonly [points: readonly (readonly [number, number])[], width: number];

/** 산비탈의 바위 결: 왼쪽 위에서 오른쪽 아래로 흐른다 */
const RIBS: readonly Band[] = [
  [[[20, 5], [110, 75], [215, 140], [320, 235]], 34],
  [[[120, 0], [240, 85], [330, 190], [420, 270], [500, 390]], 46],
  [[[300, 5], [390, 80], [500, 190], [560, 270], [640, 385]], 40],
  [[[440, 5], [530, 90], [610, 175], [680, 260], [736, 350]], 36],
  [[[590, 130], [650, 215], [736, 300]], 22],
];

/** 산비탈의 이끼 띠 */
const LEDGES: readonly Band[] = [
  [[[5, 70], [55, 115], [130, 160], [190, 225], [265, 285], [330, 335]], 42],
  [[[305, 90], [340, 130], [375, 165]], 26],
  [[[390, 195], [440, 250], [505, 290]], 30],
  [[[420, 305], [450, 345], [490, 375]], 24],
  [[[575, 235], [620, 290], [690, 315], [736, 350]], 34],
  [[[600, 45], [650, 105], [700, 165], [736, 215]], 30],
  [[[680, 415], [736, 470]], 34],
];

/** 띠를 촘촘히 나눠 조각마다 땅에 눕힌다. `lift`만큼 땅에서 띄운다 */
function onSlope(kind: Kind, [points, width]: Band, lift: number): Block[] {
  const blocks: Block[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [u0, v0] = points[i];
    const [u1, v1] = points[i + 1];
    const parts = 3;
    for (let j = 0; j < parts; j++) {
      const a = groundAt(u0 + ((u1 - u0) * j) / parts, v0 + ((v1 - v0) * j) / parts);
      const b = groundAt(u0 + ((u1 - u0) * (j + 1)) / parts, v0 + ((v1 - v0) * (j + 1)) / parts);
      if (!a || !b) continue;
      const size = lengthAt(width, -(a[2] + b[2]) / 2);
      blocks.push({ kind, from: [a[0], a[1] + lift, a[2]], to: [b[0], b[1] + lift, b[2]], width: size, thickness: size * 0.45 });
    }
  }
  return blocks;
}

/** 오른쪽 위 하늘 아래의 먼 산 */
const FAR_MOUNTAINS: Block[] = [
  bar('farMountain', [700, 190, 60], [705, 65, 60], 110, 40),
  bar('farMountain', [775, 190, 62], [760, 45, 62], 80, 40),
  bar('farMountain', [630, 200, 58], [640, 110, 58], 100, 40),
];

/** 장면의 모든 큐브 */
export const BLOCKS: readonly Block[] = [
  ...HAND,
  ...ON_HAND,
  ...GIRL,
  ...FLYING.flatMap(flyingBird),
  ...SWIMMING.map(swimmingBird),
  ...ROCKS.flatMap((rock) => onGround('rock', rock)),
  ...MOSS.flatMap((moss) => onGround('moss', moss)),
  ...RIBS.flatMap((band) => onSlope('rib', band, 0.05)),
  ...LEDGES.flatMap((band) => onSlope('moss', band, 0.2)),
  ...FAR_MOUNTAINS,
];
