import { Group, type Intersection, type Mesh, type Object3D, Vector3 } from 'three';
import { BODY, DPAD, type DpadDirection, FACE_BUTTONS, MODEL_SCALE, PILLS, dpadDirection } from '../layout';
import { createBezel } from './parts/bezel';
import { createCase } from './parts/caseShell';
import { createDisplay } from './parts/display';
import { createDpad } from './parts/dpad';
import { createFaceButton } from './parts/faceButton';
import { createLed } from './parts/led';
import { createLens } from './parts/lens';
import { createPillButton } from './parts/pillButton';
import { createSockets } from './parts/sockets';
import { createTitlePlate } from './parts/titlePlate';
import type { HandheldSkin } from './skin';

/** 누를 수 있는 곳 */
export type HandheldControl = DpadDirection | 'a' | 'b' | 'select' | 'start' | 'screen';

export interface HandheldModelOptions {
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리의 제목 스티커 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 몸체 두께 (게임기 너비의 1%). 뒤로만 늘어난다. 기본 `BODY.depth` */
  readonly depth?: number;
}

export interface HandheldModel {
  /** 몸체 너비 1로 줄인 모델 (앞면이 +z, 위가 +y) */
  readonly root: Group;
  /** 고를 수 있는 메시. 누른 곳은 `controlAt`으로 찾는다. */
  readonly pickables: readonly Object3D[];
  /** 액정 캔버스를 다시 그린 뒤 부른다. */
  lcdChanged(): void;
  controlAt(hit: Intersection): HandheldControl | null;
  /** 버튼을 누르고 있는지 정한다. 움직임은 `update`가 따라간다. */
  hold(control: HandheldControl, held: boolean): void;
  /** 버튼 움직임을 한 프레임 나아간다. 아직 움직이는 중이면 true */
  update(dt: number): boolean;
}

/** 다가가는 빠르기 (1/초) */
const PRESS_SPEED = 30;

/**
 * 파츠를 따로 만들어 한 몸으로 합친다: 케이스, 화면 테두리, 액정, 표시등, 화면 렌즈, 제목, 십자 버튼, A·B, SELECT·START, 버튼·스피커 구멍 속.
 * 재질은 쓰는 콘텐츠가 `skin`으로 준다 (메인 페이지, 이끼 낀 게임기).
 * 파츠는 모두 앞면(z 0) 기준 모델 좌표로 만들어지므로 그대로 붙이면 된다.
 */
export function createHandheldModel(skin: HandheldSkin, { lcdCanvas, titleCanvas, depth = BODY.depth }: HandheldModelOptions): HandheldModel {
  const root = new Group();
  root.name = 'handheld';
  root.scale.setScalar(MODEL_SCALE);

  const display = createDisplay(skin, lcdCanvas);
  const dpad = createDpad(skin);
  const faceButtons = { a: createFaceButton(skin, FACE_BUTTONS.a), b: createFaceButton(skin, FACE_BUTTONS.b) };
  const pills = { select: createPillButton(skin, PILLS.select), start: createPillButton(skin, PILLS.start) };

  root.add(
    createCase(skin, depth),
    createBezel(skin),
    display.mesh,
    createLed(skin),
    createLens(skin),
    createTitlePlate(skin, titleCanvas),
    dpad.group,
    faceButtons.a.group,
    faceButtons.b.group,
    pills.select.group,
    pills.start.group,
    createSockets(skin),
  );

  const controls = new Map<Object3D, HandheldControl | 'dpad'>([
    [display.mesh, 'screen'],
    [faceButtons.a.cap, 'a'],
    [faceButtons.b.cap, 'b'],
    [pills.select.cap, 'select'],
    [pills.start.cap, 'start'],
    ...dpad.hitMeshes.map((mesh): [Mesh, 'dpad'] => [mesh, 'dpad']),
  ]);

  /** 누를 수 있는 캡과 그 높이(놓음·누름) */
  const caps = [
    { id: 'a', mesh: faceButtons.a.cap, up: FACE_BUTTONS.lift, down: FACE_BUTTONS.pressedLift },
    { id: 'b', mesh: faceButtons.b.cap, up: FACE_BUTTONS.lift, down: FACE_BUTTONS.pressedLift },
    { id: 'select', mesh: pills.select.cap, up: PILLS.lift, down: PILLS.pressedLift },
    { id: 'start', mesh: pills.start.cap, up: PILLS.lift, down: PILLS.pressedLift },
  ] as const;

  const held = new Set<HandheldControl>();
  const local = new Vector3();

  return {
    root,
    pickables: [...controls.keys()],
    lcdChanged: () => {
      display.texture.needsUpdate = true;
    },
    controlAt(hit) {
      const control = controls.get(hit.object);
      if (control !== 'dpad') return control ?? null;
      local.copy(hit.point);
      dpad.group.worldToLocal(local);
      return dpadDirection(local.x, local.y);
    },
    hold(control, isHeld) {
      if (isHeld) held.add(control);
      else held.delete(control);
    },
    update(dt) {
      const k = 1 - Math.exp(-dt * PRESS_SPEED);
      let moving = false;
      const approach = (value: number, target: number) => {
        const next = Math.abs(target - value) < 1e-3 ? target : value + (target - value) * k;
        if (next !== target) moving = true;
        return next;
      };
      for (const cap of caps) cap.mesh.position.z = approach(cap.mesh.position.z, held.has(cap.id) ? cap.down : cap.up);
      // 십자 버튼은 누른 팔 쪽이 내려가게 기운다 (오른쪽을 누르면 y축으로 +, 위를 누르면 x축으로 -).
      const tiltY = held.has('right') ? DPAD.tilt : held.has('left') ? -DPAD.tilt : 0;
      const tiltX = held.has('up') ? -DPAD.tilt : held.has('down') ? DPAD.tilt : 0;
      dpad.pivot.rotation.y = approach(dpad.pivot.rotation.y, tiltY);
      dpad.pivot.rotation.x = approach(dpad.pivot.rotation.x, tiltX);
      return moving;
    },
  };
}
