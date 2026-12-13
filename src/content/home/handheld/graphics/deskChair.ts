import { BufferGeometry, Group, type Material, Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createChairFigure } from './chairFigure';

/**
 * 방 의자 자리 (2026-12-13 사용자 요청: 3D 모델 의자를 없애고 의자와 앉은 사람을 한 장의 2D 일러스트로).
 * 의자와 사람을 함께 그린 납작한 그림판 하나(`chairFigure.ts`)뿐이고 3D 부품은 없다. 배치 파일의 종류 `chair`와 놓이는 곳(`room`)은 그대로다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 의자 기둥 아래 바닥, x 오른쪽, y 앞(앉은 사람이 보는 쪽, 돌림 0이면 책상 쪽), z 위.
 */
export interface DeskChair {
  readonly group: Group;
  /** 그림을 다 불러오면 풀린다 (부르는 쪽이 다시 그린다) */
  readonly loaded: Promise<void>;
}

/** 의자 그림 하나. 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskObjects.ts`). */
export function createDeskChair(): DeskChair {
  const group = new Group();
  group.name = 'chair';
  const figure = createChairFigure();
  group.add(figure.mesh);
  return { group, loaded: figure.loaded };
}

/**
 * 부품을 재질마다 한 메시로 합친다: 그리기 호출이 재질 수만큼만 든다. 부품 자리는 정점에 굽는다.
 * 모두 그림자를 드리운다. 선풍기(`deskFan.ts`)·에어컨(`deskAircon.ts`)이 쓴다.
 */
export function mergeByMaterial(parts: Group): Group {
  parts.updateMatrixWorld(true);
  const toGroup = new Matrix4().copy(parts.matrixWorld).invert();
  const byMaterial = new Map<Material, BufferGeometry[]>();
  parts.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = (object.geometry as BufferGeometry).index ? (object.geometry as BufferGeometry).toNonIndexed() : (object.geometry as BufferGeometry).clone();
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(toGroup, object.matrixWorld));
    const material = object.material as Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry]);
    (object.geometry as BufferGeometry).dispose();
  });
  const merged = new Group();
  merged.name = parts.name;
  for (const [material, geometries] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(geometries), material);
    for (const geometry of geometries) geometry.dispose();
    mesh.castShadow = true;
    merged.add(mesh);
  }
  return merged;
}
