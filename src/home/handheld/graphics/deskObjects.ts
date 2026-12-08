import type { Object3D } from 'three';
import type { Bounds } from '../../../lib/editable';
import type { KindDef, Spot } from '../../../lib/sceneObjects';
import { DESK_KIND_SPECS, type DeskKind } from '../deskLayout';
import { createDeskDiscs, type DeskDiscs } from './deskDiscs';
import { createDeskEarphones, type DeskEarphones } from './deskEarphones';
import { createDeskKeyboard, type DeskKeyboard } from './deskKeyboard';
import { createDeskMagazine, type DeskMagazine } from './deskMagazine';
import { placeOnDesk } from './deskPlacement';

/** 책상 소품 하나 (종류가 만드는 것) */
export type DeskObject =
  | { readonly kind: 'magazine'; readonly prop: DeskMagazine }
  | { readonly kind: 'keyboard'; readonly prop: DeskKeyboard }
  | { readonly kind: 'discs'; readonly prop: DeskDiscs }
  | { readonly kind: 'earphones'; readonly prop: DeskEarphones };

/** 종류 이름 → 소품 */
export interface DeskProps {
  magazine: DeskMagazine;
  keyboard: DeskKeyboard;
  discs: DeskDiscs;
  earphones: DeskEarphones;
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
  /** 지금 잡지 자리. 디스크 무더기는 잡지 위로도 떨어뜨려 쌓는다 */
  magazineSpot(): Spot;
  /** 소품 그룹의 편집기 고르기 상자 */
  bounds(object: Object3D): Bounds | null;
}

/**
 * 책상 소품의 종류 (종류 명세 `deskLayout.ts`에 만들기·옮기기·고르기 상자를 붙인 것, `lib/sceneObjects`).
 * 배치 파일의 자리로 만들고 `placeOnDesk`로 책상 판 위에 놓는다. 디스크 무더기는 자리가 바뀌면 잡지와 함께 다시 떨어뜨려 쌓는다.
 */
export function deskKinds({ title, floorZ, magazineSpot, bounds }: DeskKindsOptions): Readonly<Record<DeskKind, KindDef<Record<string, never>, DeskObject>>> {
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
    if (object.kind === 'discs') object.prop.place(spot, magazineSpot());
  };
  return {
    magazine: kind('magazine', () => ({ kind: 'magazine', prop: createDeskMagazine(title) })),
    keyboard: kind('keyboard', () => ({ kind: 'keyboard', prop: createDeskKeyboard() })),
    discs: kind('discs', () => ({ kind: 'discs', prop: createDeskDiscs(floorZ) }), placeDiscs),
    earphones: kind('earphones', () => ({ kind: 'earphones', prop: createDeskEarphones() })),
  };
}
