import {
  AdditiveBlending,
  type Camera,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Shape,
  type ShaderMaterial,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPbrMaterial, SURFACE_KINDS } from '../../../lib/shading';
import { type ClockReading, SEGMENTS, type Segment, clockReading, digitSegments, sameReading } from '../clockFace';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 책상 위 디지털 탁상 시계 (2026-12-02 사용자 요청). 화면에 늘 보이는 자리(넓은 화면은 게임기 왼쪽 아래, `CLOCK.spots`)에 두고,
 * 보는 사람의 기기 시각을 보인다. 숫자 창은 피사계 심도가 선명하게 둔다 (`screenPasses.ts`의 `keepSharp`).
 * 80년대 LED 탁상 시계 꼴이다: 앞면이 뒤로 비스듬히 누운 짙은 쐐기꼴 몸체, 앞면 검은 광택 판 위 연기빛 아크릴 창 안에
 * 빨간 7세그먼트 숫자 넷(24시간 `HH:MM`)과 1초마다 깜빡이는 콜론, 위에 알람 끄는 막대 버튼. 숫자 빛이 앞 책상에 붉게 번진다.
 * 특정 회사의 상표·로고는 넣지 않는다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비).
 * 자리: 그룹 원점은 시계 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤(사용자에게서 멀어지는 쪽), z는 위다.
 */
export const CLOCK = {
  /**
   * 놓을 자리 후보: 게임기 가운데 기준 책상(바닥) 위 눕힌 판의 x·y, 돌린 각(시계 반대, 앞면이 화면 가운데 쪽을 보게), 크기 배율,
   * 곁에 둔 물컵(`deskGlass.ts`, 2026-12-03 사용자 요청)의 자리 `glass`(시계 좌표, 배율 전. 시계와 함께 돌고 커진다).
   * 화면 크기가 바뀔 때마다 앞에서부터 시계 몸체가 화면 안(가장자리 `margin` 안쪽)에 다 들어오고 물컵 가운데 기둥(바닥·입)도 보이는 첫 자리를 고르고 (`place`),
   * 없으면 시계 숫자 창과 물컵 기둥이 보이는 첫 자리, 그것도 없으면 숫자 창만이라도 보이는 첫 자리를 고른다 (몸체는 다른 소품처럼 화면 가장자리에 걸친다).
   * 넓은 화면은 게임기 왼쪽 아래(컵은 시계 뒤 조금 왼쪽), 좁아질수록 더 작게, 세로 휴대폰은 게임기 아래 앞 책상,
   * 아래 책상이 거의 안 보이는 세로 화면(9:16~0.85)은 게임기 너머 오른쪽 책상이다(컵은 시계 왼쪽 뒤).
   * 비율 0.46~2.4에서 시계·컵이 게임기·키보드·잡지·디스크와 겹쳐 보이지 않고, 컵이 숫자 창을 가리지 않고, 위쪽 가운데 ⚙ 버튼을 가리지 않게
   * 개발 서버의 실제 카메라로 비춰 보며 골랐다.
   */
  spots: [
    // 16:9보다 넓은 화면
    { x: -1.02, y: -0.84, turn: 0.32, scale: 0.9, glass: { x: -0.4, y: 0.95 } },
    // 16:10, 3:2
    { x: -0.78, y: -0.9, turn: 0.32, scale: 0.8, glass: { x: -0.4, y: 0.95 } },
    // 4:3 안팎
    { x: -0.9, y: -0.96, turn: 0.05, scale: 0.7, glass: { x: 0, y: 0.95 } },
    { x: -0.75, y: -0.96, turn: 0.05, scale: 0.7, glass: { x: -0.1, y: 0.95 } },
    { x: -0.72, y: -0.96, turn: 0.05, scale: 0.6, glass: { x: -0.1, y: 0.95 } },
    // 정사각형 안팎
    { x: -0.72, y: -0.84, turn: -0.15, scale: 0.5, glass: { x: -0.3, y: 0.95 } },
    { x: -0.6, y: -0.84, turn: 0.05, scale: 0.45, glass: { x: 0, y: 0.95 } },
    // 세로 휴대폰: 게임기 아래 앞 책상 (컵은 시계 오른쪽 뒤)
    { x: -0.24, y: -1.46, turn: -0.15, scale: 0.7, glass: { x: 0.85, y: 0.4 } },
    { x: -0.36, y: -1.32, turn: 0.05, scale: 0.5, glass: { x: -0.3, y: 0.95 } },
    // 세로 태블릿·좁은 휴대폰: 아래가 모자라 게임기 너머 오른쪽 책상 (컵은 시계 왼쪽 뒤, ⚙ 버튼을 비켜)
    { x: 0.52, y: 0.98, turn: -0.2, scale: 0.4, glass: { x: -0.9, y: 0.2 } },
  ],
  /** 화면 가장자리 여백 (정규 장치 좌표, 화면 반폭이 1) */
  margin: 0.03,
  /** 몸체 크기: 너비 8cm, 깊이 5cm, 높이 3.4cm */
  width: 0.89,
  depth: 0.56,
  height: 0.38,
  /** 앞면이 뒤로 누운 각 (rad) */
  lean: (22 * Math.PI) / 180,
  /** sRGB 색: 몸체, 앞면 판, 막대 버튼, 연기빛 창 */
  colors: { body: 0x2e2a27, face: 0x0e0c0c, snooze: 0x26211e, glass: 0x2a1414 },
  /** 숫자 빛 (sRGB): 켜진 세그먼트, 빛 번짐, 꺼진 세그먼트(희미하게 비침) */
  led: { on: '#ff3a1c', core: '#ff9070', glow: '#ff2200', ghost: 'rgba(255, 50, 25, 0.07)' },
  /** 앞 책상에 번지는 붉은 빛의 세기 (더하기 섞기 불투명도) */
  spill: 0.32,
  /** 방 빛(환경 맵)을 더 받는 배율. 짙은 몸체가 노을 그늘에 묻히지 않게 한다 (`KEYBOARD.roomBoost`와 같은 꾀) */
  roomBoost: 1.6,
} as const;

/** 앞면 기울기에 따른 앞 윗가장자리의 뒤로 물러난 거리 */
const FACE_SETBACK = CLOCK.height * Math.tan(CLOCK.lean);
/** 앞면 비스듬한 길이 */
const FACE_LENGTH = CLOCK.height / Math.cos(CLOCK.lean);
/** 숫자 창 크기 (앞면 위, 월드) */
const DISPLAY = { width: CLOCK.width * 0.76, height: FACE_LENGTH * 0.56 };
/** 숫자 창 그림 크기 (px) */
const CANVAS = { width: 768, height: Math.round((768 * DISPLAY.height) / DISPLAY.width) };

/** 공유 방 빛 세기에 `roomBoost`를 곱한 값 (맵을 나중에 넣어도 따라간다) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * CLOCK.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(color: number, options: { surface?: number; roughness?: number; opacity?: number } = {}): ShaderMaterial {
  const c = new Color(color);
  return createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    roughness: options.roughness ?? 0.5,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: options.surface,
    metersPerUnit: 0.09,
    opacity: options.opacity ?? 1,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    shadow: SUN_SHADOW,
  });
}

/**
 * 쐐기꼴 몸체: 옆에서 본 사다리꼴(앞면이 뒤로 누움)을 x로 밀어 만들고 모서리를 둥글게 깎는다.
 * 원점은 앞쪽 바닥 가장자리 가운데다.
 */
function bodyGeometry(): ExtrudeGeometry {
  const { width, depth, height } = CLOCK;
  const bevel = 0.025;
  const r = 0.06;
  const s = FACE_SETBACK;
  // 옆 그림: x는 뒤쪽(y), y는 위(z). 밀기 모서리 둥글림(bevel)만큼 안쪽으로 줄여 그린다.
  const shape = new Shape();
  shape.moveTo(bevel, bevel);
  shape.lineTo(depth - bevel, bevel);
  shape.lineTo(depth - bevel, height - bevel - r);
  shape.quadraticCurveTo(depth - bevel, height - bevel, depth - bevel - r, height - bevel);
  shape.lineTo(s + bevel + r * 0.6, height - bevel);
  shape.quadraticCurveTo(s + bevel * 0.4, height - bevel, s + bevel * 0.2 - r * 0.25, height - bevel - r * 0.9);
  shape.lineTo(bevel, bevel);
  const geometry = new ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  // 그림 (x, y, 밀기 z) → 시계 (밀기 → x, 그림 x → y, 그림 y → z)
  geometry.applyMatrix4(new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -box.min.z);
  return geometry;
}

type Point = readonly [number, number];

/** 끝을 뾰족하게 깎은 세그먼트 한 줄 (육각형) */
function segmentPath(ctx: Pick<CanvasPath, 'moveTo' | 'lineTo' | 'closePath'>, from: Point, to: Point, thickness: number, gap: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const n: Point = [-u[1], u[0]];
  const half = thickness / 2;
  const a: Point = [from[0] + u[0] * gap, from[1] + u[1] * gap];
  const b: Point = [to[0] - u[0] * gap, to[1] - u[1] * gap];
  const at = (p: Point, along: number, across: number): Point => [p[0] + u[0] * along + n[0] * across, p[1] + u[1] * along + n[1] * across];
  const points = [a, at(a, half, half), at(b, -half, half), b, at(b, -half, -half), at(a, half, -half)];
  ctx.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
}

/** 숫자 칸 하나의 세그먼트 양 끝 (칸 왼쪽 위 x·y, 너비·높이, 굵기) */
function segmentEnds(x: number, y: number, w: number, h: number, t: number): Record<Segment, [Point, Point]> {
  const left = x + t / 2;
  const right = x + w - t / 2;
  const top = y + t / 2;
  const mid = y + h / 2;
  const bottom = y + h - t / 2;
  return {
    a: [[left, top], [right, top]],
    b: [[right, top], [right, mid]],
    c: [[right, mid], [right, bottom]],
    d: [[left, bottom], [right, bottom]],
    e: [[left, mid], [left, bottom]],
    f: [[left, top], [left, mid]],
    g: [[left, mid], [right, mid]],
  };
}

/** 숫자 창 그림: 짙은 바탕에 꺼진 세그먼트가 희미하게 비치고, 켜진 세그먼트는 붉게 빛난다. */
export function drawClockDisplay(canvas: HTMLCanvasElement, reading: ClockReading): void {
  const { width: W, height: H } = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const back = ctx.createLinearGradient(0, 0, 0, H);
  back.addColorStop(0, '#1a0807');
  back.addColorStop(1, '#0c0404');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, W, H);

  // 숫자는 살짝 오른쪽으로 기운 꼴이다.
  const digitH = H * 0.72;
  const digitW = digitH * 0.52;
  const t = digitH * 0.13;
  const gap = t * 0.16;
  const space = digitW * 0.3;
  const colonW = digitW * 0.55;
  const total = digitW * 4 + space * 2 + colonW;
  const top = (H - digitH) / 2;
  let x = (W - total) / 2;
  const slant = 0.09;
  ctx.setTransform(1, 0, -slant, 1, slant * (H / 2), 0);

  const lit = new Path2D();
  const ghost = new Path2D();
  reading.digits.forEach((digit, i) => {
    const on = digitSegments(digit);
    const ends = segmentEnds(x, top, digitW, digitH, t);
    for (const segment of SEGMENTS) {
      const path = new Path2D();
      segmentPath(path, ends[segment][0], ends[segment][1], t, gap);
      (on.has(segment) ? lit : ghost).addPath(path);
    }
    x += digitW + (i === 1 ? space + colonW + space : space * 0.55);
  });
  // 콜론: 두 점 (2·3번째 숫자 사이)
  const colonX = (W - total) / 2 + digitW * 2 + space * 0.55 + space + colonW / 2;
  const dots = new Path2D();
  for (const k of [0.32, 0.68]) {
    const cy = top + digitH * k;
    dots.rect(colonX - t * 0.45, cy - t * 0.45, t * 0.9, t * 0.9);
  }

  ctx.fillStyle = CLOCK.led.ghost;
  ctx.fill(ghost);
  if (!reading.colon) ctx.fill(dots);
  if (reading.colon) lit.addPath(dots);

  // 빛 번짐 → 세그먼트 → 밝은 속
  ctx.save();
  ctx.shadowColor = CLOCK.led.glow;
  ctx.shadowBlur = t * 1.4;
  ctx.fillStyle = CLOCK.led.on;
  ctx.fill(lit);
  ctx.fill(lit);
  ctx.restore();
  ctx.save();
  ctx.clip(lit);
  ctx.strokeStyle = CLOCK.led.core;
  ctx.lineWidth = t * 0.28;
  ctx.globalAlpha = 0.55;
  ctx.stroke(lit);
  ctx.restore();

  // 창 위쪽에 아크릴 결: 아주 옅은 가로 줄
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
}

/** 앞 책상에 번지는 붉은 빛 그림 (가운데가 밝은 타원) */
function drawSpill(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.setTransform(1, 0, 0, 0.5, 0, 0);
  const glow = ctx.createRadialGradient(128, 256, 0, 128, 256, 128);
  glow.addColorStop(0, 'rgba(255, 60, 30, 1)');
  glow.addColorStop(0.35, 'rgba(255, 40, 20, 0.45)');
  glow.addColorStop(1, 'rgba(255, 30, 10, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

export interface DeskClock {
  readonly group: Group;
  /** 숫자 창 (피사계 심도가 이 자리를 선명하게 둔다) */
  readonly display: Object3D;
  /** 이 카메라(지금 구도)로 볼 때 화면 안에 다 들어오는 자리로 옮긴다 (`CLOCK.spots`). 그룹이 장면에 들어간 뒤 부른다. */
  place(camera: Camera): void;
  /** 이 시각으로 숫자 창을 맞춘다. 보이는 것이 바뀌었으면 참이다 (그때만 다시 그리면 된다). `blink`가 거짓이면 콜론이 깜빡이지 않는다. */
  update(time: Date, blink: boolean): boolean;
}

/**
 * 책상 위 디지털 탁상 시계. 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다.
 * `cup`(곁에 둔 물컵, 원점이 바닥 가운데이고 높이 `height`)을 주면 시계 그룹에 넣어 자리마다 `spot.glass`에 세운다.
 */
export function createDeskClock(floorZ: number, cup?: { readonly object: Object3D; readonly height: number }): DeskClock {
  const { width, depth, height, lean, colors } = CLOCK;
  const group = new Group();
  group.name = 'clock';
  group.position.z = floorZ;

  const body = new Mesh(bodyGeometry(), material(colors.body, { surface: SURFACE_KINDS.plastic }));
  body.castShadow = true;
  group.add(body);

  // 앞면: 누운 면 가운데에 붙인 판들. 판의 +z가 앞면 바깥, +y가 앞면 위쪽이다.
  const face = new Group();
  face.position.set(0, FACE_SETBACK / 2, height / 2);
  face.rotation.x = Math.PI / 2 - lean;
  face.translateZ(0.002);
  group.add(face);

  const plate = new Mesh(
    new RoundedBoxGeometry(width - 0.09, FACE_LENGTH - 0.09, 0.012, 3, 0.02),
    material(colors.face, { surface: SURFACE_KINDS.glossyPlastic, roughness: 0.25 }),
  );
  face.add(plate);

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const display = new Mesh(new PlaneGeometry(DISPLAY.width, DISPLAY.height), new MeshBasicMaterial({ map: texture, toneMapped: false }));
  display.name = 'clockDisplay';
  display.position.z = 0.0065;
  face.add(display);

  // 연기빛 아크릴 창: 숫자 위를 덮어 방과 창빛이 비친다.
  const glass = new Mesh(
    new RoundedBoxGeometry(DISPLAY.width + 0.04, DISPLAY.height + 0.04, 0.008, 2, 0.006),
    material(colors.glass, { surface: SURFACE_KINDS.glass, roughness: 0.08, opacity: 0.18 }),
  );
  glass.position.z = 0.012;
  face.add(glass);

  // 위의 알람 끄는 막대 버튼
  const snooze = new Mesh(
    new RoundedBoxGeometry(width * 0.5, 0.11, 0.04, 3, 0.015),
    material(colors.snooze, { surface: SURFACE_KINDS.plastic, roughness: 0.6 }),
  );
  snooze.position.set(0, FACE_SETBACK + (depth - FACE_SETBACK) * 0.42, height + 0.005);
  snooze.castShadow = true;
  group.add(snooze);

  // 숫자 빛이 앞 책상에 붉게 번진다 (더하기 섞기).
  const spillTexture = new CanvasTexture(drawSpill());
  spillTexture.colorSpace = SRGBColorSpace;
  const spill = new Mesh(
    new PlaneGeometry(width * 1.5, 0.75),
    new MeshBasicMaterial({
      map: spillTexture,
      transparent: true,
      opacity: CLOCK.spill,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  // 그림의 아래 가장자리(가장 밝은 곳)가 시계 앞 가장자리에 온다.
  spill.position.set(0, -0.75 / 2 + 0.02, 0.003);
  spill.rotation.z = Math.PI;
  group.add(spill);

  let shown: ClockReading | null = null;
  const update = (time: Date, blink: boolean): boolean => {
    const reading = clockReading(time, blink);
    if (sameReading(shown, reading)) return false;
    shown = reading;
    drawClockDisplay(canvas, reading);
    texture.needsUpdate = true;
    return true;
  };
  update(new Date(), true);

  if (cup) group.add(cup.object);

  // 몸체를 감싼 상자의 꼭짓점 (그룹 좌표), 숫자 창의 네 귀퉁이 (숫자 창 좌표), 물컵 가운데 기둥의 바닥·입 (물컵 좌표)
  const bodyCorners: Vector3[] = [];
  for (const x of [-width / 2, width / 2]) for (const y of [0, depth]) for (const z of [0, height]) bodyCorners.push(new Vector3(x, y, z));
  const displayCorners: Vector3[] = [];
  for (const x of [-DISPLAY.width / 2, DISPLAY.width / 2]) for (const y of [-DISPLAY.height / 2, DISPLAY.height / 2]) displayCorners.push(new Vector3(x, y, 0));
  const cupColumn = cup ? [new Vector3(0, 0, 0), new Vector3(0, 0, cup.height)] : [];
  const point = new Vector3();
  const inView = (camera: Camera, owner: Object3D, corners: readonly Vector3[]): boolean => {
    const limit = 1 - CLOCK.margin;
    return corners.every((corner) => {
      point.copy(corner).applyMatrix4(owner.matrixWorld).project(camera);
      return Math.abs(point.x) <= limit && Math.abs(point.y) <= limit && point.z < 1;
    });
  };
  const put = (spot: (typeof CLOCK.spots)[number]) => {
    group.position.x = spot.x;
    group.position.y = spot.y;
    group.rotation.z = spot.turn;
    group.scale.setScalar(spot.scale);
    cup?.object.position.set(spot.glass.x, spot.glass.y, 0);
    group.updateMatrixWorld(true);
  };
  const cupInView = (camera: Camera) => !cup || inView(camera, cup.object, cupColumn);
  // 몸체와 컵 기둥이 다 들어가는 첫 자리, 없으면 숫자 창과 컵 기둥, 그다음 숫자 창만, 그것도 없으면 첫 자리
  const place = (camera: Camera) => {
    group.parent?.updateMatrixWorld(true);
    const found =
      CLOCK.spots.find((spot) => (put(spot), inView(camera, group, bodyCorners) && cupInView(camera))) ??
      CLOCK.spots.find((spot) => (put(spot), inView(camera, display, displayCorners) && cupInView(camera))) ??
      CLOCK.spots.find((spot) => (put(spot), inView(camera, display, displayCorners))) ??
      CLOCK.spots[0];
    put(found);
  };
  put(CLOCK.spots[0]);

  return { group, display, place, update };
}
