import { Box3, Group, Matrix4, Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import type { Bounds, EditableObject } from '../../../lib/editable';
import { editableObjects, followTuning, spawnLayout, type Kinds, type SpawnedObject, type Spot } from '../../../lib/sceneObjects';
import { BODY, MODEL_SCALE, POSE } from '../layout';
import { DESK_LAYOUT, deskSpace } from '../deskLayout';
import { HOME_TUNING, TUNED } from '../tuning';
import { createDeskClock, type DeskClock } from './deskClock';
import { createDeskGlass } from './deskGlass';
import { deskGroup, deskKinds, deskProp, type DeskObject, type DeskProps } from './deskObjects';
import { createHandheldModel, type HandheldModel } from './handheldModel';
import { createWoodDesk } from './woodDesk';

export interface DeskSceneOptions {
  /** 액정 그림 */
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리에 붙일 제목 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 블로그 제목 (책상 위 잡지의 마스트헤드) */
  readonly title: string;
}

/** 메인 페이지의 책상 장면: 눕힌 책상 판 위의 게임기·나무 책상·소품·시계 */
export interface DeskScene {
  /** 장면에 넣을 뿌리 (눕힌 책상 판. 판 좌표 z = `floorZ`가 책상 윗면) */
  readonly root: Group;
  readonly model: HandheldModel;
  /** 책상 윗면 높이 (판 좌표 z) */
  readonly floorZ: number;
  readonly desk: Object3D;
  readonly clock: DeskClock;
  /** 배치 파일로 만든 책상 소품 */
  readonly deskObjects: readonly SpawnedObject<DeskObject>[];
  readonly kinds: Kinds;
  /** 종류 이름 → 소품 */
  prop<K extends DeskObject['kind']>(kind: K): DeskProps[K];
  /** 편집기에서 고를 수 있는 것 (게임기, 소품, 시계, 책상) */
  readonly editables: readonly EditableObject[];
  /** 카메라 구도를 맞출 게임기 (`cameraLayout.ts`의 `frameCamera`) */
  readonly cameraBody: {
    readonly radius: number;
    readonly aim: readonly [number, number];
    readonly outline: readonly number[];
    readonly outlineCenter: readonly [number, number];
  };
  /** 오브젝트의 고르기 상자 (제 방향 좌표, 크기는 뺀 월드 단위) */
  boundsOf(object: Object3D): () => Bounds | null;
  /** 튜닝 `objects`가 바뀌면 소품을 옮긴다 (잡지가 움직이면 디스크 무더기도 다시 쌓는다). 떼는 함수를 돌려준다 */
  follow(): () => void;
}

/**
 * 메인 페이지의 책상 장면을 만든다 (docs/analysis/home.md). 게임기 보기(`handheldView.ts`)와 배치 앱(`objects.ts`, docs/analysis/layoutApp.md)이
 * 같은 장면을 쓴다. 빛·그림자·후처리·먼지·누르기는 보기 쪽 몫이다.
 */
export function createDeskScene(options: DeskSceneOptions): DeskScene {
  // 책상 위에 눕힌다: 정면에서 돌린 뒤(turnZ) 위쪽이 멀어지게 눕힌다(tiltX).
  const root = new Group();
  root.rotation.x = -POSE.tiltX;
  const turn = new Group();
  turn.rotation.z = POSE.turnZ;
  root.add(turn);

  const model = createHandheldModel(options.lcdCanvas, options.titleCanvas);
  turn.add(model.root);

  // 책상 윗면 높이 (게임기 뒷면 바로 아래)
  const floorZ = -BODY.depth * MODEL_SCALE - 0.002;

  // 나무 책상
  const desk = createWoodDesk();
  desk.position.z = floorZ - 0.001;
  root.add(desk);

  // 책상 소품: 배치 파일 `layout.json`의 차례대로 만든다 (`lib/sceneObjects`, 종류는 `deskObjects.ts`). 자리는 튜닝 `objects` 값이다.
  // - 잡지: 게임기 옆 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다.
  // - 옛 키보드 (2026-12-01 사용자 요청): 이것도 가장자리에 걸친다. 키캡은 누르면 눌린다 (2026-12-03 사용자 요청).
  // - 게임 디스크 무더기 (2026-12-01 사용자 요청): 떨어뜨린 듯 어지럽게 쌓이고 잡지 아래쪽에 걸친다.
  // - 유선 이어폰 (2026-12-04 사용자 요청, 외부 모델. 저작권 표시는 `src/home/credits.ts`): 모델은 따로 불러온다.
  const deskObjects: SpawnedObject<DeskObject>[] = [];
  const spotOf = (id: string): Spot => deskObjects.find((o) => o.id === id)?.spot ?? (TUNED.objects[id as keyof typeof TUNED.objects] as Spot);
  const boundsOf = createBounds();
  const kinds = deskKinds({ title: options.title, floorZ, magazineSpot: () => spotOf('magazine'), bounds: (object) => boundsOf(object)() });
  deskObjects.push(...spawnLayout<DeskObject>(DESK_LAYOUT, kinds, TUNED.objects));
  for (const { instance } of deskObjects) root.add(deskGroup(instance));
  const prop = <K extends DeskObject['kind']>(kind: K) => deskProp(deskObjects, kind);

  // 책상 위 디지털 탁상 시계 (2026-12-02 사용자 요청). 보는 사람의 기기 시각을 보이고, 화면 크기·방향과 상관없이 한 자리에 둔다 (2026-12-06 사용자 요청, 가장자리에 걸치거나 안 보여도 된다).
  // 시계 곁에는 투명한 물컵을 둔다 (2026-12-03 사용자 요청). 시계 그룹에 들어가 시계 곁 한 자리에 선다.
  const clock = createDeskClock(floorZ, { object: createDeskGlass() });
  root.add(clock.group);

  // 세로 화면 맞추기용: 게임기 모든 꼭짓점의 월드 자리 (누르는 버튼이 들어가도 윤곽은 같다). 뿌리는 장면 바로 아래라 제 행렬이 월드다.
  root.updateMatrixWorld(true);
  const outline: number[] = [];
  const vertex = new Vector3();
  model.root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      outline.push(vertex.x, vertex.y, vertex.z);
    }
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < outline.length; i += 3) {
    minX = Math.min(minX, outline[i]);
    maxX = Math.max(maxX, outline[i]);
    minY = Math.min(minY, outline[i + 1]);
    maxY = Math.max(maxY, outline[i + 1]);
  }
  // 구도를 맞출 게임기: 눕힌 게임기는 세운 것보다 화면에서 짧아 보여 공 반지름을 조금 줄여 맞춘다. 가로 화면은 몸체 가운데 조금 아래를 겨눈다.
  const cameraBody = {
    radius: (Math.hypot(BODY.width, BODY.height) / 2) * MODEL_SCALE * 1.08,
    aim: [0, -0.06] as const,
    outline,
    outlineCenter: [(minX + maxX) / 2, (minY + maxY) / 2] as const,
  };

  // 책상 소품의 기준 자리는 튜닝 `objects`(배치 파일)에 있고 편집기가 끌어 바꾼다. 놓이는 판은 눕힌 책상 판의 바닥 면이다 (판 좌표 z = 0).
  const deskFrame = new Matrix4();
  const floorLift = new Matrix4().makeTranslation(0, 0, floorZ);
  const deskSpaces = {
    desk: deskSpace(() => {
      root.updateWorldMatrix(true, false);
      return deskFrame.multiplyMatrices(root.matrixWorld, floorLift).elements;
    }),
  };
  const editables: EditableObject[] = [
    { id: 'handheld', label: '게임기', bounds: boundsOf(model.root) },
    ...editableObjects(deskObjects, { kinds, spaces: deskSpaces, page: 'objects', group: '책상 소품', materialsPage: 'materials' }),
    { id: 'clock', label: '탁상 시계', group: '책상 소품', bounds: boundsOf(clock.group) },
    { id: 'desk', label: '나무 책상', group: '바닥', bounds: boundsOf(desk) },
  ];

  return {
    root,
    model,
    floorZ,
    desk,
    clock,
    deskObjects,
    kinds,
    prop,
    editables,
    cameraBody,
    boundsOf,
    follow: () =>
      followTuning(HOME_TUNING, 'objects', deskObjects, kinds, ({ id }) => {
        if (id === 'magazine') prop('discs').place(spotOf('discs'), spotOf('magazine'));
      }),
  };
}

/**
 * 편집기 고르기 상자. 상자는 오브젝트 제 방향(크기는 뺀 자리·회전) 좌표로 잰다. 월드 축이나 판 축 상자는 기운 판·돌린 소품 때문에 부풀어 몸에 붙지 않는다.
 * 크기를 빼므로 상자 크기는 월드 단위다.
 */
function createBounds(): (object: Object3D) => () => Bounds | null {
  const box = new Box3();
  const part = new Box3();
  const ownFrame = new Matrix4();
  const fromFrame = new Matrix4();
  const toFrame = new Matrix4();
  const framePosition = new Vector3();
  const frameRotation = new Quaternion();
  const frameScale = new Vector3();
  const unitScale = new Vector3(1, 1, 1);
  return (object) => () => {
    if (!object.visible) return null;
    object.updateWorldMatrix(true, true);
    object.matrixWorld.decompose(framePosition, frameRotation, frameScale);
    ownFrame.compose(framePosition, frameRotation, unitScale);
    fromFrame.copy(ownFrame).invert();
    box.makeEmpty();
    object.traverseVisible((child) => {
      const geometry = (child as Mesh).geometry;
      if (!geometry) return;
      geometry.boundingBox ?? geometry.computeBoundingBox();
      if (!geometry.boundingBox) return;
      // 부품 → 제 좌표를 한 행렬로 묶어 한 번만 옮긴다 (월드를 거치면 상자가 두 번 부푼다).
      part.copy(geometry.boundingBox).applyMatrix4(toFrame.multiplyMatrices(fromFrame, child.matrixWorld));
      box.union(part);
    });
    return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray(), matrix: ownFrame.toArray() };
  };
}
