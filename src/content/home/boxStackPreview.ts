import { cross, dot, normalize, sub, type Vec3 } from '../../lib/math/math';

/**
 * 메인 페이지 목록에 놓는 "상자 쌓기"(`?content=box-stack`)의 그린 미리 보기 (docs/content/home/drawnPreview.md).
 * 메인 페이지는 다른 콘텐츠를 가져오지 않으므로(결정 R5) 쌓는 모양·색은 상자 쌓기의 2026-12-14 값을 옮겨 적었다
 * (`src/content/box-stack/tuning.json`, `world.ts`의 `stackLayout`). 거기를 바꿔도 이 그림은 따라 바뀌지 않는다.
 * 그림은 상자마다 보이는 면을 툰 세 단계로 칠한 다각형 목록이고, 캔버스에 칠하는 일은 `drawnPreviews.ts`가 한다.
 * DOM과 three.js를 쓰지 않는다 (테스트에서 그대로 돈다).
 */

type Rgb = readonly [number, number, number];

/** 상자 쌓기의 보이는 값 (2026-12-14 `tuning.json`, sRGB) */
const LOOK = {
  boxes: [
    [0.93, 0.62, 0.36],
    [0.86, 0.45, 0.38],
    [0.95, 0.8, 0.5],
  ] as const satisfies readonly Rgb[],
  ball: [0.3, 0.42, 0.62] as Rgb,
  ground: [0.62, 0.78, 0.5] as Rgb,
  sky: [0.66, 0.82, 0.9] as Rgb,
  sun: normalize([0.45, 0.8, 0.4]),
  /** 툰 재질의 밝기 경계와 단계 (`boxStackLayer.ts`) */
  shadeEdges: [0.55, 0.15],
  shadeLevels: [1, 0.8, 0.62],
};

/** 쌓는 모양 (2026-12-14 `tuning.json`의 `stack`, 상자 한 변 1) */
const PYRAMID_LEVELS = 6;
const TOWER_HEIGHT = 10;
const TOWER_OFFSET = 6;

/** 미리 보기 카메라: 피라미드를 오른쪽 앞 위에서 조금 내려다본다. 4:3 모니터와 10:9 액정 가운데에 피라미드가 온다 */
const CAMERA = { eye: [4.2, 8.2, 16.5] as Vec3, target: [0, 4.2, 0] as Vec3, fovDegrees: 50 };

/** 공: 카메라 쪽 위에서 피라미드 꼭대기로 날아가는 중 (`from`은 날아온 쪽) */
const BALL = { center: [0.6, 7.6, 9] as Vec3, radius: 0.35, from: [-2, 9.2, 13] as Vec3 };

export interface PreviewPolygon {
  /** 캔버스 픽셀 좌표 (왼쪽 위가 0) */
  readonly points: readonly (readonly [number, number])[];
  /** sRGB 0~1 */
  readonly color: Rgb;
  /** 외곽선 색 (없으면 그리지 않는다) */
  readonly line?: Rgb;
}

export interface PreviewPicture {
  readonly width: number;
  readonly height: number;
  /** 하늘 위·아래 색과 지평선 높이(픽셀) */
  readonly sky: { readonly top: Rgb; readonly bottom: Rgb; readonly horizon: number };
  readonly ground: { readonly near: Rgb; readonly far: Rgb };
  /** 뒤에서 앞 순서로 칠한다 */
  readonly polygons: readonly PreviewPolygon[];
  /** 공 (원) */
  readonly ball: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly color: Rgb;
    readonly shade: Rgb;
    /** 날아온 쪽 (화면 단위 벡터). 그 쪽으로 짧은 바람 줄을 긋는다 */
    readonly from: readonly [number, number];
  };
}

/** 피라미드(맨 아래 `levels`×`levels`)와 양옆 기둥의 상자 가운데. 상자 쌓기 `stackLayout`과 같은 순서다 */
export function boxCenters(): Vec3[] {
  const centers: Vec3[] = [];
  for (let level = 0; level < PYRAMID_LEVELS; level++) {
    const side = PYRAMID_LEVELS - level;
    const start = -(side - 1) / 2;
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) centers.push([start + i, 0.5 + level, start + j]);
  }
  const offset = Math.max(TOWER_OFFSET, (PYRAMID_LEVELS + 1) / 2 + 1);
  for (const x of [-offset, offset]) for (let k = 0; k < TOWER_HEIGHT; k++) centers.push([x, 0.5 + k, 0]);
  return centers;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
/** sRGB 색에 선형 밝기를 곱한다 */
const shade = (color: Rgb, level: number): Rgb =>
  color.map((c) => Math.min(1, toSrgb(toLinear(c) * level))) as unknown as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((c, i) => c + (b[i] - c) * t) as unknown as Rgb;

/** 툰 단계: 해와 면이 이룬 코사인으로 세 단계 중 하나 */
export function toonLevel(normal: Vec3): number {
  const lambert = dot(normal, LOOK.sun);
  return lambert > LOOK.shadeEdges[0] ? LOOK.shadeLevels[0] : lambert > LOOK.shadeEdges[1] ? LOOK.shadeLevels[1] : LOOK.shadeLevels[2];
}

/** 원근 카메라: 월드 점 → 캔버스 픽셀과 깊이 */
function makeCamera(width: number, height: number) {
  const forward = normalize(sub(CAMERA.target, CAMERA.eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const focal = height / 2 / Math.tan((CAMERA.fovDegrees * Math.PI) / 360);
  return {
    eye: CAMERA.eye,
    forward,
    up,
    focal,
    project(p: Vec3): [number, number, number] {
      const d = sub(p, CAMERA.eye);
      const z = dot(d, forward);
      return [width / 2 + (dot(d, right) / z) * focal, height / 2 - (dot(d, up) / z) * focal, z];
    },
  };
}

/** 정육면체 면: 법선과 네 꼭짓점 (가운데 기준 ±0.5) */
const FACES: { normal: Vec3; corners: Vec3[] }[] = [
  { normal: [1, 0, 0], corners: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
  { normal: [-1, 0, 0], corners: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
  { normal: [0, 1, 0], corners: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
  { normal: [0, 0, 1], corners: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { normal: [0, 0, -1], corners: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
];

/** `width`×`height` 캔버스에 칠할 상자 쌓기 그림 */
export function boxStackPicture(width: number, height: number): PreviewPicture {
  const camera = makeCamera(width, height);
  const centers = boxCenters();
  // 먼 상자부터 칠한다 (같은 크기 상자가 격자로 붙어 있어 가운데 거리 순서면 겹침이 맞다).
  const order = centers.map((center, index) => ({ center, index, distance: Math.hypot(...sub(center, camera.eye)) }));
  order.sort((a, b) => b.distance - a.distance);
  const polygons: PreviewPolygon[] = [];
  for (const { center, index } of order) {
    const base = LOOK.boxes[(index * 7) % 3];
    for (const face of FACES) {
      const faceCenter: Vec3 = [center[0] + face.normal[0] * 0.5, center[1] + face.normal[1] * 0.5, center[2] + face.normal[2] * 0.5];
      if (dot(face.normal, sub(camera.eye, faceCenter)) <= 0) continue;
      const color = shade(base, toonLevel(face.normal));
      polygons.push({
        points: face.corners.map((c) => {
          const [x, y] = camera.project([center[0] + c[0], center[1] + c[1], center[2] + c[2]]);
          return [x, y] as const;
        }),
        color,
        line: shade(base, 0.42),
      });
    }
  }
  // 지평선: 카메라 높이의 먼 땅이 화면에 닿는 높이
  const far: Vec3 = [camera.eye[0] + camera.forward[0] * 1000, camera.eye[1], camera.eye[2] + camera.forward[2] * 1000];
  const horizon = camera.project(far)[1];
  const [bx, by, bz] = camera.project(BALL.center);
  const [fx, fy] = camera.project(BALL.from);
  const fromLength = Math.hypot(fx - bx, fy - by) || 1;
  return {
    width,
    height,
    sky: { top: shade(LOOK.sky, 0.82), bottom: mix(LOOK.sky, [1, 1, 1], 0.35), horizon },
    ground: { near: shade(LOOK.ground, 0.9), far: mix(LOOK.ground, LOOK.sky, 0.35) },
    polygons,
    ball: {
      x: bx,
      y: by,
      radius: (BALL.radius / bz) * camera.focal,
      color: LOOK.ball,
      shade: shade(LOOK.ball, LOOK.shadeLevels[2]),
      from: [(fx - bx) / fromLength, (fy - by) / fromLength],
    },
  };
}
