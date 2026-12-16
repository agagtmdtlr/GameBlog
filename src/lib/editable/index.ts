/**
 * 편집 대상 등록부 (docs/tools/editor.md). 콘텐츠가 화면에서 고를 수 있는 오브젝트를 밝히면,
 * 편집기(`src/editor/`)가 콘텐츠를 모른 채 고르기·표시·목록을 한다. three.js·DOM에 의존하지 않는다 (캔버스는 타입만).
 *
 * ```ts
 * const stop = defineEditScene({
 *   content: 'home',
 *   canvas: () => renderer.domElement,
 *   viewProjection: () => camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements,
 *   pick: (x, y, limit) => picker.pick(root, camera, targets, x, y, limit), // graphics/pixelPicker.ts
 *   objects: () => [{ id: 'magazine', label: '잡지', bounds: () => boxOf(magazine) }],
 * });
 * // 보기를 치울 때 stop()
 * ```
 */
import type { CameraPose } from './camera';
import type { Bounds, Vec3 } from './pick';
import type { PlacementSpace, Sphere } from './place';
import type { RigPose } from './rig';

export * from './camera';
export * from './gizmo';
export * from './pick';
export * from './place';
export * from './rig';

/** 편집기에서 고를 수 있는 오브젝트 하나 */
export interface EditableObject {
  /** 콘텐츠 안에서 유일. 뒤 단계에서 저장 값의 키가 된다 (예: `magazine`) */
  readonly id: string;
  /** 목록에 보일 이름 */
  readonly label: string;
  /** 목록의 무리 이름 (예: 소품) */
  readonly group?: string;
  /**
   * 지금 경계 상자(제 좌표 상자 + 월드 행렬, 또는 월드 상자). 가리킨 것·고른 것 표시, `F`(고른 것 보기), 날기 빠르기에 쓴다.
   * 보이지 않거나 없으면 `null` (목록에서 흐리게 막힌다). 고르기 자체는 장면의 `pick`(픽셀 고르기)이 한다
   */
  bounds(): Bounds | null;
  /**
   * 기준 자리를 편집기에서 바꿀 수 있으면 (단계 3·5): 값이 있는 튜닝(페이지·키, 값 종류 `transform`)과 놓이는 공간.
   * 판이면 `frame()`(판 좌표 → 월드 행렬, 판 좌표 z = 0이 놓이는 면), 구 표면이면 `sphere()`(가운데·반지름). 없으면 고르기만 된다.
   */
  readonly placement?: EditablePlacement;
  /** 재질 슬롯 (단계 4): 값이 있는 튜닝(페이지·키, 값 종류 `material`)과 패널에 보일 이름. 콘텐츠가 값 바뀜을 받아 재질을 바꾼다 */
  readonly materials?: readonly EditableMaterial[];
  /**
   * 카메라 개체면 (추상화 보기의 메인 카메라): 판 위 기준 자리 대신 3D로 옮기고(축 셋·화면 평면) 돌리고(좌우·숙이기) 시야각을 바꾼다.
   * `placement`와 함께 두지 않는다
   */
  readonly rig?: EditableRig;
}

/** 카메라 개체 하나 (docs/tools/editor/objects.md "카메라 개체 바꾸기"). 몸체와 겨누는 곳이 같은 값을 나눠 쓴다 */
export interface EditableRig {
  /** 이 개체가 무엇인지: 몸체(`eye`, 자리)나 겨누는 곳(`target`) */
  readonly part: 'eye' | 'target';
  /** 지금 값 */
  get(): RigPose;
  /** 값을 넣는다 (콘텐츠가 튜닝 값으로 바꿔 저장 대상이 된다) */
  set(pose: RigPose): void;
  /** 옮기기 축 셋 (월드 단위 벡터, 빨강·초록·파랑 차례). 셋째가 위쪽 기준이다 */
  axes(): readonly [Vec3, Vec3, Vec3];
  /** 숫자로 고칠 튜닝 페이지 (패널의 "숫자로 고치기") */
  readonly page?: string;
  /** 지금 끌 수 없으면 그 까닭 (예: 그 카메라로 보고 있다). 그동안 손잡이를 그리지 않는다 */
  locked?(): string | null;
}

export interface EditableMaterial {
  readonly page: string;
  readonly key: string;
  readonly label: string;
}

export type EditablePlacement = {
  readonly page: string;
  readonly key: string;
} & ({ frame(): readonly number[]; sphere?: never } | { sphere(): Sphere; frame?: never });

/** 기준 자리의 지금 놓이는 공간 */
export const placementSpace = (placement: EditablePlacement): PlacementSpace =>
  placement.sphere ? { kind: 'sphere', sphere: placement.sphere() } : { kind: 'plane', frame: placement.frame!() };

/** 콘텐츠 하나의 편집 장면 */
export interface EditScene {
  /** 콘텐츠 id (튜닝과 같은 `?content=` 값, 메인 페이지는 `home`) */
  readonly content: string;
  /**
   * 콘텐츠 화면을 덮는 다른 그림인지 (편집기의 추상화 보기, docs/tools/abstractView.md). 올라가 있는 동안 편집기는 이것을 쓰고,
   * 콘텐츠가 올린 장면은 그대로 남아 이것을 내리면 돌아온다
   */
  readonly cover?: boolean;
  /** 고르기를 받고 표시를 겹쳐 그릴 캔버스. 지금 안 보이면 `null` */
  canvas(): HTMLCanvasElement | null;
  /** 지난 프레임을 그린 카메라의 투영 × 뷰 행렬 (열 우선 16개, three.js `elements`). 없으면 `null` */
  viewProjection(): readonly number[] | null;
  /**
   * 화면의 한 점(캔버스 NDC, -1~1, y 위)에 그려진 편집 대상 id를 앞에서 뒤로, `limit`개까지 (픽셀 고르기, 결정 C5).
   * 콘텐츠가 오브젝트마다 번호를 주고 그 점 한 픽셀만 ID 그림으로 그려 읽는다 (`lib/editable/graphics/pixelPicker.ts`).
   * 앞의 것을 빼고 다시 그려 뒤에 겹친 것을 찾는다. 고를 수 없는 것이 앞을 가리면 거기서 멈춘다. 아무것도 없으면 빈 배열
   */
  pick(ndcX: number, ndcY: number, limit: number): readonly string[];
  /** 고를 수 있는 오브젝트 (목록 차례) */
  objects(): readonly EditableObject[];
  /** 편집기 자유 카메라를 받으면 (오브젝트 모드의 카메라 바꾸기). 없으면 콘텐츠 카메라만 쓴다 */
  readonly camera?: EditCamera;
}

/**
 * 콘텐츠가 편집기 자유 카메라를 받는 창구. 콘텐츠는 자기 카메라 상태(구도, 플레이어 시점)를 그대로 두고
 * 덮어쓴 자리가 있는 동안만 그 자리로 그린다. 그래서 `override(null)`이면 원래 카메라로 돌아간다.
 * 투영(시야각·가깝고 먼 면)은 콘텐츠 카메라 그대로다. `viewProjection()`은 덮어쓴 자리로 그린 행렬을 돌려준다.
 */
export interface EditCamera {
  /** 콘텐츠 카메라의 지금 자리와 보는 방향 (자유 카메라를 처음 켤 때 여기서 시작한다). 그리기 전이면 `null` */
  current(): { position: Vec3; forward: Vec3 } | null;
  /** 이 자리로 그린다 (다음 프레임부터). `null`이면 콘텐츠 카메라로 돌아간다 */
  override(pose: CameraPose | null): void;
  /** 세로 시야각 (rad). F(고른 것 보기)가 물러설 거리를 잰다. 없으면 60° */
  fovY?(): number;
  /**
   * 월드 점에서 위쪽 기준 (단위 벡터). 자유 카메라는 이 둘레로 돌고 화면 위를 이쪽에 맞춘다 (행성은 표면 법선).
   * 없으면 월드 +Y
   */
  up?(position: Vec3): Vec3;
}

const scenes = new Map<string, EditScene>();
/** 콘텐츠 화면을 덮은 장면 (`cover`). 있으면 이것이 먼저다 */
const covers = new Map<string, EditScene>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

/** 편집 장면을 올린다. 같은 콘텐츠면 바꾼다. 내리는 함수를 돌려준다 (그사이 다른 장면으로 바뀌었으면 아무것도 안 한다). */
export function defineEditScene(scene: EditScene): () => void {
  const map = scene.cover ? covers : scenes;
  map.set(scene.content, scene);
  changed();
  return () => {
    if (map.get(scene.content) !== scene) return;
    map.delete(scene.content);
    changed();
  };
}

export const findEditScene = (content: string): EditScene | undefined => covers.get(content) ?? scenes.get(content);

/** 다른 그림이 콘텐츠 화면을 덮었는지 (편집기의 추상화 보기). 콘텐츠는 그동안 그리지 않는다 */
export const isContentCovered = (content: string): boolean => covers.has(content);

/** 등록부가 바뀌면 부른다. 끊는 함수를 돌려준다. */
export function onEditScenesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let editorOpen = false;
const openListeners = new Set<(open: boolean) => void>();

/**
 * 편집기 패널이 열렸는지 (편집기가 알린다). 콘텐츠는 열린 동안 마우스를 숨기거나 잡아 두지 않는다
 * (엔진의 포인터 잠금 등, 2026-12-04 사용자 요청: 편집 모드에서는 마우스가 보여 고칠 수 있게).
 */
export const isEditorOpen = (): boolean => editorOpen;

/** 편집기가 열고 닫을 때 부른다. */
export function setEditorOpen(open: boolean): void {
  if (open === editorOpen) return;
  editorOpen = open;
  for (const listener of openListeners) listener(open);
}

/** 편집기가 열리고 닫히면 부른다. 끊는 함수를 돌려준다. */
export function onEditorOpenChanged(listener: (open: boolean) => void): () => void {
  openListeners.add(listener);
  return () => openListeners.delete(listener);
}
