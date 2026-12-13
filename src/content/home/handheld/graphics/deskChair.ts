import { type BufferGeometry, CylinderGeometry, Group, type Material, Matrix4, Mesh } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { DESK, DESK_COLORS, Parts, drawSpeckle, finish, textureOf, type Rgb } from './studentDesk';

/**
 * 책상과 한 벌인 90년대 학생 회전의자 (2026-12-13 사용자 요청: 메인 페이지에 의자). 책상(`studentDesk.ts`)과 같은 아이보리 플라스틱 등판·좌판 받침,
 * 갈색 PVC 등받이 대, 빛바랜 남청색 천 쿠션, 짙은 플라스틱 다섯 발 바퀴 받침과 가스 기둥. 팔걸이는 없다. 리소스 없음, 상표 없음.
 * 바닥에 놓이는 첫 소품이라 배치 파일의 놓이는 곳은 방 바닥(`room`)이다 (`deskLayout.ts`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 기둥 아래 바닥, x 오른쪽, y 앞(앉은 사람이 보는 쪽, 돌림 0이면 책상 쪽), z 위.
 */
export const CHAIR = {
  /** 좌판 윗면 높이 (약 47cm), 너비·깊이 (약 42 × 41cm), 좌판 가운데가 기둥보다 앞으로 나온 만큼 */
  seat: { top: 5.25, width: 4.7, depth: 4.5, forward: 0.2 },
  /** 등받이: 아래 끝 높이, 높이·너비 (윗끝 약 85cm), 기둥에서 뒤로 떨어진 거리, 뒤로 젖힌 각(rad) */
  back: { bottom: 6.0, height: 3.4, width: 4.3, offset: 2.55, lean: 0.12 },
  /** 다섯 발 받침: 발 끝 반지름 (약 28cm), 바퀴 반지름 */
  base: { radius: 3.1, wheel: 0.3 },
  /** 천 쿠션 바탕 (sRGB 0~255) */
  fabric: [70, 96, 108] as Rgb,
  /** 짙은 플라스틱 받침·기둥 덮개, 가스 기둥 쇠 (sRGB) */
  dark: 0x2d2a28,
  steel: 0x9a9ca0,
} as const;

export interface DeskChair {
  readonly group: Group;
}

/** 학생 회전의자 하나. 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskObjects.ts`). */
export function createDeskChair(): DeskChair {
  const { seat, back, base } = CHAIR;
  // 앞을 보는 면이 창빛을 받지 않아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const ivory = finish({ color: DESK_COLORS.ivory, roughness: 0.4, surface: SURFACE_KINDS.plastic, wear: 'painted', ...lit });
  const pvc = finish({ color: DESK_COLORS.pvc, roughness: 0.32, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const fabric = finish({ map: textureOf(drawSpeckle(CHAIR.fabric, 0.12, 0.25, 113)), roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const dark = finish({ color: CHAIR.dark, roughness: 0.45, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const steel = finish({ color: CHAIR.steel, roughness: 0.3, wear: 'metal', ...lit });

  const parts = new Parts();
  const group = parts.group;
  group.name = 'chair';

  // 다섯 발 받침: 가운데 통에서 발이 바깥으로 조금 내려가며 뻗고, 끝마다 두 겹 바퀴
  const hubTop = 1.35;
  const tipZ = 0.85;
  const inner = 0.35;
  const length = base.radius - inner;
  const pitch = Math.atan((hubTop - 0.15 - tipZ) / length);
  for (let i = 0; i < 5; i++) {
    const arm = new Group();
    arm.rotation.z = Math.PI / 2 + (i * Math.PI * 2) / 5;
    const leg = new Mesh(new RoundedBoxGeometry(length, 0.44, 0.32, 2, 0.08), dark);
    leg.position.set(inner + length / 2, 0, (hubTop - 0.15 + tipZ) / 2);
    leg.rotation.y = pitch;
    arm.add(leg);
    const housing = cylinder(0.2, 0.3, dark);
    housing.position.set(base.radius, 0, tipZ - 0.15);
    arm.add(housing);
    for (const side of [-1, 1]) {
      // 바퀴 축은 발에 직각 (그룹 y)
      const wheel = new Mesh(new CylinderGeometry(base.wheel, base.wheel, 0.17, 18), dark);
      wheel.position.set(base.radius + 0.12, side * 0.11, base.wheel);
      arm.add(wheel);
    }
    group.add(arm);
  }
  const hub = cylinder(0.5, hubTop - 0.7, dark);
  hub.position.z = (hubTop + 0.7) / 2;
  group.add(hub);

  // 가스 기둥: 짙은 덮개 위로 쇠 기둥, 그 위 좌판 기계 판
  const shroudTop = 3.2;
  const shroud = cylinder(0.32, shroudTop - hubTop + 0.05, dark);
  shroud.position.z = (shroudTop + hubTop) / 2;
  group.add(shroud);
  const mechanism = seat.top - 0.8 - 0.3;
  const piston = cylinder(0.2, mechanism - shroudTop + 0.05, steel);
  piston.position.z = (mechanism + shroudTop) / 2;
  group.add(piston);
  parts.box([-0.9, 0.9], [-0.9, 0.9], [mechanism, mechanism + 0.3], dark, 0.06);

  // 좌판: 아이보리 받침 위에 천 쿠션
  const sx: [number, number] = [-seat.width / 2, seat.width / 2];
  const sy: [number, number] = [seat.forward - seat.depth / 2, seat.forward + seat.depth / 2];
  parts.box([sx[0] - 0.05, sx[1] + 0.05], [sy[0] - 0.05, sy[1] + 0.05], [seat.top - 0.8, seat.top - 0.5], ivory, 0.12);
  parts.box(sx, sy, [seat.top - 0.75, seat.top], fabric, 0.32);

  // 등받이 대: 좌판 밑 기계 판에서 뒤로 나와 위로 꺾인 갈색 PVC 띠
  const barY = -back.offset - 0.42;
  parts.box([-0.45, 0.45], [barY, -0.7], [mechanism - 0.05, mechanism + 0.22], pvc, 0.06);
  parts.box([-0.45, 0.45], [barY, barY + 0.26], [mechanism - 0.05, back.bottom + 0.9], pvc, 0.06);

  // 등받이: 뒤로 조금 젖힌 아이보리 등판(뒤에서 보이는 면)과 앞쪽 천 쿠션, 등판 위쪽 손잡이 홈
  const rest = new Parts();
  const bx = back.width / 2;
  rest.box([-bx, bx], [-0.35, 0], [0, back.height], ivory, 0.22);
  rest.box([-bx + 0.1, bx - 0.1], [-0.05, 0.5], [0.1, back.height - 0.1], fabric, 0.24);
  rest.box([-0.7, 0.7], [-0.4, -0.3], [back.height - 0.65, back.height - 0.4], dark, 0.05);
  rest.group.position.set(0, -back.offset, back.bottom);
  rest.group.rotation.x = back.lean;
  group.add(rest.group);

  return { group: mergeByMaterial(group) };
}

/**
 * 부품(31개)을 재질마다 한 메시로 합친다: 그리기 호출이 재질 수(5)만큼만 든다. 부품 자리는 정점에 굽는다.
 * 모두 그림자를 드리운다. 선풍기(`deskFan.ts`)도 쓴다.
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

/** z축으로 세운 원기둥 (가운데가 원점) */
function cylinder(radius: number, height: number, material: Material): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 24), material);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}
