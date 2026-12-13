import { Matrix4, type Object3D } from 'three';
import { TUNED } from '../tuning';

/**
 * 책상 소품의 기준 자리 (튜닝 `objects`, 배치 파일 `layout.json`, docs/lib/sceneObjects.md): 눕힌 책상 판 좌표의 x·y, 판 법선 둘레로 돌린 각, 고른 크기, 책상 윗면에서 들어 올린 높이.
 * 편집기의 오브젝트 모드에서 끌어 바꾸고 배치 파일에 저장한다.
 */
export type DeskPlacement = readonly [x: number, y: number, turn: number, scale: number, lift: number];

/** 소품을 바닥 판 위(`floorZ`) 기준 자리에 놓는다 (높이만큼 들어 올린다) */
export function placeOnDesk(object: Object3D, [x, y, turn, scale, lift]: DeskPlacement, floorZ: number): void {
  object.position.set(x, y, floorZ + lift);
  object.rotation.set(0, 0, turn);
  object.scale.setScalar(scale);
}

/**
 * 창 벽 좌표 → 판 좌표 (z는 책상 윗면 기준): 벽 x축은 판 +y(방 안에서 창 벽을 볼 때 오른쪽), 벽 y축은 판 +z(위), 벽 법선은 판 +x(방 쪽)이고
 * 원점은 창 벽 안쪽 면의 책상 윗면 높이다 (`deskLayout.ts`의 `windowWallSpace`).
 */
export function windowWallBasis(wallX: number): Matrix4 {
  return new Matrix4().set(0, 0, 1, wallX, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
}

const wallLocal = new Matrix4();
const wallTurn = new Matrix4();

/** 벽에 붙이는 소품을 창 벽 위 기준 자리에 세운다 (높이는 벽에서 띄운 거리, 돌림은 벽 면 안에서 기울인 각) */
export function placeOnWindowWall(object: Object3D, [x, y, turn, scale, lift]: DeskPlacement, floorZ: number, wallX: number): void {
  wallLocal.copy(windowWallBasis(wallX)).multiply(wallTurn.makeTranslation(x, y, lift)).multiply(wallTurn.makeRotationZ(turn));
  wallLocal.elements[14] += floorZ;
  object.matrixAutoUpdate = true;
  wallLocal.decompose(object.position, object.quaternion, object.scale);
  object.scale.setScalar(scale);
}

/** 배치 파일에 둔 책상 소품 id (종류 이름과 같다) */
export type DeskPropId = 'magazine' | 'keyboard' | 'discs' | 'earphones';

/** 지금 튜닝의 기준 자리 */
export const deskPlacement = (id: DeskPropId): DeskPlacement => TUNED.objects[id] as unknown as DeskPlacement;
