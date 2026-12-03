/**
 * 편집 대상 등록부 (docs/plans/contentEditor.md "5.2"). 콘텐츠가 화면에서 고를 수 있는 오브젝트를 밝히면,
 * 편집기(`src/editor/`)가 콘텐츠를 모른 채 고르기·표시·목록을 한다. three.js·DOM에 의존하지 않는다 (캔버스는 타입만).
 *
 * ```ts
 * const stop = defineEditScene({
 *   content: 'home',
 *   canvas: () => renderer.domElement,
 *   viewProjection: () => camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements,
 *   objects: () => [{ id: 'magazine', label: '잡지', bounds: () => boxOf(magazine) }],
 * });
 * // 보기를 치울 때 stop()
 * ```
 */
import type { Bounds } from './pick';
import type { PlacementSpace, Sphere } from './place';

export * from './pick';
export * from './place';

/** 편집기에서 고를 수 있는 오브젝트 하나 */
export interface EditableObject {
  /** 콘텐츠 안에서 유일. 뒤 단계에서 저장 값의 키가 된다 (예: `magazine`) */
  readonly id: string;
  /** 목록에 보일 이름 */
  readonly label: string;
  /** 목록의 무리 이름 (예: 소품) */
  readonly group?: string;
  /** 지금 경계 상자(제 좌표 상자 + 월드 행렬, 또는 월드 상자). 보이지 않거나 없으면 `null` (고를 수 없다) */
  bounds(): Bounds | null;
  /**
   * 기준 자리를 편집기에서 바꿀 수 있으면 (단계 3·5): 값이 있는 튜닝(페이지·키, 값 종류 `transform`)과 놓이는 공간.
   * 판이면 `frame()`(판 좌표 → 월드 행렬, 판 좌표 z = 0이 놓이는 면), 구 표면이면 `sphere()`(가운데·반지름). 없으면 고르기만 된다.
   */
  readonly placement?: EditablePlacement;
  /** 재질 슬롯 (단계 4): 값이 있는 튜닝(페이지·키, 값 종류 `material`)과 패널에 보일 이름. 콘텐츠가 값 바뀜을 받아 재질을 바꾼다 */
  readonly materials?: readonly EditableMaterial[];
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
  /** 콘텐츠 id (튜닝과 같은 `?scene=`, `?game=` 값, 메인 페이지는 `home`) */
  readonly content: string;
  /** 고르기를 받고 표시를 겹쳐 그릴 캔버스. 지금 안 보이면 `null` */
  canvas(): HTMLCanvasElement | null;
  /** 지난 프레임을 그린 카메라의 투영 × 뷰 행렬 (열 우선 16개, three.js `elements`). 없으면 `null` */
  viewProjection(): readonly number[] | null;
  /** 고를 수 있는 오브젝트 (목록 차례) */
  objects(): readonly EditableObject[];
}

const scenes = new Map<string, EditScene>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

/** 편집 장면을 올린다. 같은 콘텐츠면 바꾼다. 내리는 함수를 돌려준다 (그사이 다른 장면으로 바뀌었으면 아무것도 안 한다). */
export function defineEditScene(scene: EditScene): () => void {
  scenes.set(scene.content, scene);
  changed();
  return () => {
    if (scenes.get(scene.content) !== scene) return;
    scenes.delete(scene.content);
    changed();
  };
}

export const findEditScene = (content: string): EditScene | undefined => scenes.get(content);

/** 등록부가 바뀌면 부른다. 끊는 함수를 돌려준다. */
export function onEditScenesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
