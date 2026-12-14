import type { Group, Object3D } from 'three';
import type { Bounds } from '../../../../lib/editable';
import type { KindDef, Spot } from '../../../../lib/sceneObjects';
import { DESK_KIND_SPECS, type DeskKind } from '../deskLayout';
import { BODY, MODEL_SCALE } from '../layout';
import { createDeskAircon, type DeskAircon } from './deskAircon';
import { createDeskBasketball, type DeskBasketball } from './deskBasketball';
import { createDeskCalendar, type DeskCalendar } from './deskCalendar';
import { createDeskDiary, DIARY, diaryTop, type DeskDiary } from './deskDiary';
import { CHAIR, createDeskChair, type DeskChair } from './deskChair';
import { createDeskClock, type DeskClock } from './deskClock';
import { createDeskComputer, type DeskComputer } from './deskComputer';
import { createDeskDiscs, type DeskDiscs } from './deskDiscs';
import { createDeskEarphones, type DeskEarphones } from './deskEarphones';
import { createDeskFan, type DeskFan } from './deskFan';
import { createDeskGamepad, type DeskGamepad } from './deskGamepad';
import { createDeskGlass } from './deskGlass';
import { createDeskKeyboard, keyboardSize, type DeskKeyboard } from './deskKeyboard';
import { createDeskMagazine, type DeskMagazine } from './deskMagazine';
import { createDeskMat, DESK_MAT, type DeskMat } from './deskMat';
import { createDeskMonitor, type DeskMonitor } from './deskMonitor';
import { createDeskMouse, type DeskMouse } from './deskMouse';
import { createDeskMug, type DeskMug } from './deskMug';
import { createDeskPhone, type DeskPhone } from './deskPhone';
import { createDeskPoster, type DeskPoster } from './deskPoster';
import { createDeskPowerStrip, type DeskPowerStrip } from './deskPowerStrip';
import { placeOnDesk, placeOnWindowWall } from './deskPlacement';
import { createDeskWorldMap, type DeskWorldMap } from './deskWorldMap';
import { createDeskRadio, type DeskRadio } from './deskRadio';
import { createDeskPlant, type DeskPlant } from './deskPlant';
import { createDeskCassettes, type DeskCassettes } from './deskCassettes';
import { createDeskBusinessCard, type DeskBusinessCard } from './deskBusinessCard';
import { createDeskStickyPads, type DeskStickyPads } from './deskStickyPads';
import { createDeskRobot, type DeskRobot } from './deskRobot';
import { createDeskSpeaker, type DeskSpeaker } from './deskSpeaker';
import { createDeskWebcam, type DeskWebcam } from './deskWebcam';
import { createEraser, createLoosePencil, createPencilCup, type DeskStationery } from './deskStationery';
import { ROOM, WINDOW } from './windowLight';

/** 책상 소품 하나 (종류가 만드는 것) */
/** 그룹 하나뿐인 소품 (게임기를 돌리는 그룹, 물컵) */
export interface DeskGroupProp {
  readonly group: Group;
}

export type DeskObject =
  | { readonly kind: 'handheld'; readonly prop: DeskGroupProp }
  | { readonly kind: 'magazine'; readonly prop: DeskMagazine }
  | { readonly kind: 'keyboard'; readonly prop: DeskKeyboard }
  | { readonly kind: 'mouse'; readonly prop: DeskMouse }
  | { readonly kind: 'discs'; readonly prop: DeskDiscs }
  | { readonly kind: 'earphones'; readonly prop: DeskEarphones }
  | { readonly kind: 'clock'; readonly prop: DeskClock }
  | { readonly kind: 'glass'; readonly prop: DeskGroupProp }
  | { readonly kind: 'monitor'; readonly prop: DeskMonitor }
  | { readonly kind: 'deskMat'; readonly prop: DeskMat }
  | { readonly kind: 'calendar'; readonly prop: DeskCalendar }
  | { readonly kind: 'speaker'; readonly prop: DeskSpeaker }
  | { readonly kind: 'computer'; readonly prop: DeskComputer }
  | { readonly kind: 'chair'; readonly prop: DeskChair }
  | { readonly kind: 'basketball'; readonly prop: DeskBasketball }
  | { readonly kind: 'mug'; readonly prop: DeskMug }
  | { readonly kind: 'fan'; readonly prop: DeskFan }
  | { readonly kind: 'phone'; readonly prop: DeskPhone }
  | { readonly kind: 'ringsPoster'; readonly prop: DeskPoster }
  | { readonly kind: 'heroPoster'; readonly prop: DeskPoster }
  | { readonly kind: 'pencilCup'; readonly prop: DeskStationery }
  | { readonly kind: 'pencil'; readonly prop: DeskStationery }
  | { readonly kind: 'eraser'; readonly prop: DeskStationery }
  | { readonly kind: 'powerStrip'; readonly prop: DeskPowerStrip }
  | { readonly kind: 'worldMap'; readonly prop: DeskWorldMap }
  | { readonly kind: 'aircon'; readonly prop: DeskAircon }
  | { readonly kind: 'gamepad'; readonly prop: DeskGamepad }
  | { readonly kind: 'radio'; readonly prop: DeskRadio }
  | { readonly kind: 'plant'; readonly prop: DeskPlant }
  | { readonly kind: 'cassettes'; readonly prop: DeskCassettes }
  | { readonly kind: 'cassettesCase'; readonly prop: DeskCassettes }
  | { readonly kind: 'businessCard'; readonly prop: DeskBusinessCard }
  | { readonly kind: 'stickyPads'; readonly prop: DeskStickyPads }
  | { readonly kind: 'diary'; readonly prop: DeskDiary }
  | { readonly kind: 'robot'; readonly prop: DeskRobot }
  | { readonly kind: 'webcam'; readonly prop: DeskWebcam };

/** 종류 이름 → 소품 */
export interface DeskProps {
  handheld: DeskGroupProp;
  magazine: DeskMagazine;
  keyboard: DeskKeyboard;
  mouse: DeskMouse;
  discs: DeskDiscs;
  earphones: DeskEarphones;
  clock: DeskClock;
  glass: DeskGroupProp;
  monitor: DeskMonitor;
  deskMat: DeskMat;
  calendar: DeskCalendar;
  speaker: DeskSpeaker;
  computer: DeskComputer;
  chair: DeskChair;
  basketball: DeskBasketball;
  mug: DeskMug;
  fan: DeskFan;
  phone: DeskPhone;
  ringsPoster: DeskPoster;
  heroPoster: DeskPoster;
  pencilCup: DeskStationery;
  pencil: DeskStationery;
  eraser: DeskStationery;
  powerStrip: DeskPowerStrip;
  worldMap: DeskWorldMap;
  aircon: DeskAircon;
  gamepad: DeskGamepad;
  radio: DeskRadio;
  plant: DeskPlant;
  cassettes: DeskCassettes;
  cassettesCase: DeskCassettes;
  businessCard: DeskBusinessCard;
  stickyPads: DeskStickyPads;
  diary: DeskDiary;
  robot: DeskRobot;
  webcam: DeskWebcam;
}

/** 만든 소품들 중 그 종류의 것 */
export function deskProp<K extends DeskKind>(objects: readonly { readonly instance: DeskObject }[], kind: K): DeskProps[K] {
  const found = objects.find((o) => o.instance.kind === kind);
  if (!found) throw new Error(`배치 파일에 ${kind} 종류의 소품이 없다`);
  return found.instance.prop as DeskProps[K];
}

/** 소품의 three.js 그룹 (책상 판에 붙인다) */
export const deskGroup = (object: DeskObject): Object3D => object.prop.group;

export interface DeskKindsOptions {
  /** 잡지 표지에 쓸 블로그 제목 */
  readonly title: string;
  /** 책상 윗면 높이 (눕힌 판 좌표 z) */
  readonly floorZ: number;
  /** 게임기 모델을 담은 그룹. 게임기 종류가 이 그룹을 책상 판 위에서 옮기고 돌린다 */
  readonly handheld: Group;
  /** 지금 게임기 자리. 디스크 무더기는 게임기 위로도 떨어뜨려 쌓는다 */
  handheldSpot(): Spot;
  /** 지금 잡지 자리. 디스크 무더기는 잡지 위로도 떨어뜨려 쌓는다 */
  magazineSpot(): Spot;
  /** 지금 장패드 자리. 키보드가 그 위에 있으면 두께만큼 들어 올린다 */
  matSpot(): Spot;
  /** 지금 다이어리 자리. 연필·지우개가 그 표지 위에 있으면 표지 윗면에 놓는다 */
  diarySpot(): Spot;
  /** 지금 의자 자리 (배치 파일에 없으면 없음). 농구공이 그 좌판 위에 있으면 좌판 윗면에 놓는다 */
  chairSpot(): Spot | undefined;
  /** 소품 그룹의 편집기 고르기 상자 */
  bounds(object: Object3D): Bounds | null;
}

/**
 * 책상 소품의 종류 (종류 명세 `deskLayout.ts`에 만들기·옮기기·고르기 상자를 붙인 것, `lib/sceneObjects`).
 * 배치 파일의 자리로 만들고 `placeOnDesk`로 책상 판 위에 놓는다. 디스크 무더기는 자리가 바뀌면 잡지·게임기와 함께 다시 떨어뜨려 쌓는다.
 * 게임기는 뒷면이 책상에 닿게(원점이 판 좌표 z = 0) 놓는다.
 */
export function deskKinds({ title, floorZ, handheld, handheldSpot, magazineSpot, matSpot, diarySpot, chairSpot, bounds }: DeskKindsOptions): Readonly<Record<DeskKind, KindDef<Record<string, never>, DeskObject>>> {
  const placeGroup = (object: DeskObject, spot: Spot) => placeOnDesk(deskGroup(object), spot, floorZ);
  const kind = (name: DeskKind, create: () => DeskObject, place: (object: DeskObject, spot: Spot) => void = placeGroup) => ({
    ...DESK_KIND_SPECS[name],
    build: (_: unknown, spot: Spot) => {
      const object = create();
      place(object, spot);
      return object;
    },
    place,
    bounds: (object: DeskObject) => bounds(deskGroup(object)),
  });
  const placeDiscs = (object: DeskObject, spot: Spot) => {
    if (object.kind === 'discs') object.prop.place(spot, magazineSpot(), handheldSpot());
  };
  // 게임기 모델 원점은 몸체 앞면 쪽이라 뒷면이 책상 윗면(`floorZ`)에 닿는 높이는 크기 1에서 0이다.
  const placeHandheld = (object: DeskObject, spot: Spot) => {
    placeOnDesk(deskGroup(object), spot, floorZ);
    deskGroup(object).position.z = -BODY.depth * MODEL_SCALE * (1 - spot[3]) + spot[4];
  };
  // 키보드 가운데(앞 가장자리에서 반 깊이 뒤)가 장패드 안이면 장패드 윗면에 놓는다
  const placeKeyboard = (object: DeskObject, spot: Spot) => {
    placeGroup(object, spot);
    if (object.kind !== 'keyboard') return;
    const [x, y, turn, scale] = spot;
    const half = (keyboardSize().depth * scale) / 2;
    // 장패드 위면 장패드 윗면(들어 올린 높이 + 크기만큼 두께)만큼 올린다
    const mat = matSpot();
    if (onMat(x - Math.sin(turn) * half, y + Math.cos(turn) * half, mat)) deskGroup(object).position.z += mat[4] + DESK_MAT.thickness * mat[3];
  };
  // 머그·스마트폰·필기도구·멀티탭·게임 컨트롤러는 바닥 가운데가 장패드 안이면 장패드 윗면에 놓는다 (키보드와 같다)
  const placeOnMatTop = (object: DeskObject, spot: Spot) => {
    placeGroup(object, spot);
    const mat = matSpot();
    if (onMat(spot[0], spot[1], mat)) deskGroup(object).position.z += mat[4] + DESK_MAT.thickness * mat[3];
  };
  // 연필·지우개는 바닥 가운데가 다이어리 표지 안이면 표지 윗면에, 아니면 머그처럼 장패드 위에 놓는다 (2026-12-13 사용자 요청: 다이어리 위에 연필과 지우개)
  const placeOnDiaryTop = (object: DeskObject, spot: Spot) => {
    const diary = diarySpot();
    if (!onDiary(spot[0], spot[1], diary)) return placeOnMatTop(object, spot);
    placeGroup(object, spot);
    deskGroup(object).position.z += diarySurface(diary, matSpot());
  };
  // 의자·농구공·선풍기는 방 바닥(놓이는 곳 room)에 놓는다: 판 좌표 z = 0이 장판 윗면이다
  const placeOnFloor = (object: DeskObject, spot: Spot) => placeOnDesk(deskGroup(object), spot, floorZ + ROOM.floor);
  // 농구공은 바닥 가운데가 의자 좌판 안이면 좌판 윗면에, 아니면 방 바닥에 놓는다 (2026-12-14 사용자 결정: 의자 위)
  const placeBasketball = (object: DeskObject, spot: Spot) => {
    placeOnFloor(object, spot);
    const chair = chairSpot();
    if (chair && onChairSeat(spot[0], spot[1], chair)) deskGroup(object).position.z += chairSeatSurface(chair);
  };
  // 포스터와 벽걸이 에어컨은 뒤 벽(놓이는 곳 wall)에 붙인다
  const placeWall = (object: DeskObject, spot: Spot) => placeOnWall(deskGroup(object), spot, floorZ);
  // 세계 지도 포스터는 창 벽(놓이는 곳 windowWall)에 세운다
  const placeWindowWall = (object: DeskObject, spot: Spot) => placeOnWindowWall(deskGroup(object), spot, floorZ, WINDOW.wallX);
  return {
    handheld: kind('handheld', () => ({ kind: 'handheld', prop: { group: handheld } }), placeHandheld),
    magazine: kind('magazine', () => ({ kind: 'magazine', prop: createDeskMagazine(title) })),
    keyboard: kind('keyboard', () => ({ kind: 'keyboard', prop: createDeskKeyboard() }), placeKeyboard),
    mouse: kind('mouse', () => ({ kind: 'mouse', prop: createDeskMouse() })),
    discs: kind('discs', () => ({ kind: 'discs', prop: createDeskDiscs(floorZ) }), placeDiscs),
    earphones: kind('earphones', () => ({ kind: 'earphones', prop: createDeskEarphones() })),
    clock: kind('clock', () => ({ kind: 'clock', prop: createDeskClock(floorZ) })),
    glass: kind('glass', () => ({ kind: 'glass', prop: { group: createDeskGlass() } })),
    monitor: kind('monitor', () => ({ kind: 'monitor', prop: createDeskMonitor() })),
    deskMat: kind('deskMat', () => ({ kind: 'deskMat', prop: createDeskMat() })),
    calendar: kind('calendar', () => ({ kind: 'calendar', prop: createDeskCalendar() })),
    speaker: kind('speaker', () => ({ kind: 'speaker', prop: createDeskSpeaker() })),
    computer: kind('computer', () => ({ kind: 'computer', prop: createDeskComputer() })),
    chair: kind('chair', () => ({ kind: 'chair', prop: createDeskChair() }), placeOnFloor),
    basketball: kind('basketball', () => ({ kind: 'basketball', prop: createDeskBasketball() }), placeBasketball),
    mug: kind('mug', () => ({ kind: 'mug', prop: createDeskMug() }), placeOnMatTop),
    fan: kind('fan', () => ({ kind: 'fan', prop: createDeskFan() }), placeOnFloor),
    phone: kind('phone', () => ({ kind: 'phone', prop: createDeskPhone() }), placeOnMatTop),
    ringsPoster: kind('ringsPoster', () => ({ kind: 'ringsPoster', prop: createDeskPoster('rings') }), placeWall),
    heroPoster: kind('heroPoster', () => ({ kind: 'heroPoster', prop: createDeskPoster('hero') }), placeWall),
    pencilCup: kind('pencilCup', () => ({ kind: 'pencilCup', prop: createPencilCup() }), placeOnMatTop),
    pencil: kind('pencil', () => ({ kind: 'pencil', prop: createLoosePencil() }), placeOnDiaryTop),
    eraser: kind('eraser', () => ({ kind: 'eraser', prop: createEraser() }), placeOnDiaryTop),
    powerStrip: kind('powerStrip', () => ({ kind: 'powerStrip', prop: createDeskPowerStrip() }), placeOnMatTop),
    worldMap: kind('worldMap', () => ({ kind: 'worldMap', prop: createDeskWorldMap() }), placeWindowWall),
    aircon: kind('aircon', () => ({ kind: 'aircon', prop: createDeskAircon() }), placeWall),
    gamepad: kind('gamepad', () => ({ kind: 'gamepad', prop: createDeskGamepad() }), placeOnMatTop),
    radio: kind('radio', () => ({ kind: 'radio', prop: createDeskRadio() })),
    plant: kind('plant', () => ({ kind: 'plant', prop: createDeskPlant() })),
    cassettes: kind('cassettes', () => ({ kind: 'cassettes', prop: createDeskCassettes('radio') })),
    cassettesCase: kind('cassettesCase', () => ({ kind: 'cassettesCase', prop: createDeskCassettes('case') })),
    businessCard: kind('businessCard', () => ({ kind: 'businessCard', prop: createDeskBusinessCard() }), placeOnMatTop),
    stickyPads: kind('stickyPads', () => ({ kind: 'stickyPads', prop: createDeskStickyPads() }), placeOnMatTop),
    diary: kind('diary', () => ({ kind: 'diary', prop: createDeskDiary() }), placeOnMatTop),
    robot: kind('robot', () => ({ kind: 'robot', prop: createDeskRobot() })),
    webcam: kind('webcam', () => ({ kind: 'webcam', prop: createDeskWebcam() })),
  };
}

/**
 * 뒤 벽 자리 → 눕힌 판 좌표 (놓이는 곳 wall, `deskLayout.ts`의 `wallSpace`). 벽 x는 판 x, 벽 y는 책상 윗면(`floorZ`)에서 잰 높이,
 * 높이 값은 벽(`ROOM.back`)에서 방 쪽(−y)으로 띄운 거리다. 소품 제 좌표는 x 오른쪽, y 위, z 방 쪽이고 돌림은 벽면 안에서 기운 각이다.
 * 판 행렬(`deskScene.ts`의 벽 `frame`)과 같은 셈이다: 벽 바탕 = (0, `ROOM.back`, `floorZ`)로 옮기고 x축으로 90° 세운 것.
 */
export function placeOnWall(object: Object3D, [x, y, turn, scale, lift]: Spot, floorZ: number): void {
  object.position.set(x, ROOM.back - lift, floorZ + y);
  object.rotation.set(Math.PI / 2, 0, turn);
  object.scale.setScalar(scale);
}

/** 책상 판의 점 (x, y)가 장패드 자리 `mat` 위에 있는지 (장패드 제 좌표로 돌려 잰다) */
export function onMat(x: number, y: number, [mx, my, turn, scale]: readonly number[]): boolean {
  const dx = x - mx;
  const dy = y - my;
  const u = dx * Math.cos(turn) + dy * Math.sin(turn);
  const v = -dx * Math.sin(turn) + dy * Math.cos(turn);
  return Math.abs(u) <= (DESK_MAT.width * scale) / 2 && Math.abs(v) <= (DESK_MAT.depth * scale) / 2;
}

/** 책상 판의 점 (x, y)가 다이어리 자리 `diary`의 표지 안에 있는지 (다이어리 제 좌표로 돌려 잰다) */
export function onDiary(x: number, y: number, [dx, dy, turn, scale]: readonly number[]): boolean {
  const ox = x - dx;
  const oy = y - dy;
  const u = ox * Math.cos(turn) + oy * Math.sin(turn);
  const v = -ox * Math.sin(turn) + oy * Math.cos(turn);
  return Math.abs(u) <= (DIARY.width * scale) / 2 && Math.abs(v) <= (DIARY.length * scale) / 2;
}

/** 방 바닥의 점 (x, y)가 의자 자리 `chair`의 좌판 안에 있는지 (의자 제 좌표로 돌려 잰다. 좌판 가운데는 기둥보다 `CHAIR.seat.forward` 앞) */
export function onChairSeat(x: number, y: number, [cx, cy, turn, scale]: readonly number[]): boolean {
  const ox = x - cx;
  const oy = y - cy;
  const u = ox * Math.cos(turn) + oy * Math.sin(turn);
  const v = -ox * Math.sin(turn) + oy * Math.cos(turn) - CHAIR.seat.forward * scale;
  return Math.abs(u) <= (CHAIR.seat.width * scale) / 2 && Math.abs(v) <= (CHAIR.seat.depth * scale) / 2;
}

/** 의자 좌판(천 쿠션) 윗면의 높이 (방 바닥에서): 의자 들어 올림, 크기만큼 좌판 높이에서 쿠션이 눌린 만큼 뺀 것 */
export function chairSeatSurface([, , , scale, lift = 0]: readonly number[]): number {
  return lift + (CHAIR.seat.top - CHAIR.seat.sink) * scale;
}

/** 다이어리 표지 윗면의 높이 (책상 윗면에서): 다이어리 들어 올림, 장패드 위면 장패드 윗면, 크기만큼 다이어리 두께 */
export function diarySurface(diary: readonly number[], mat: readonly number[]): number {
  const [x, y, , scale, lift = 0] = diary;
  const matTop = onMat(x, y, mat) ? (mat[4] ?? 0) + DESK_MAT.thickness * (mat[3] ?? 1) : 0;
  return lift + matTop + diaryTop() * scale;
}
