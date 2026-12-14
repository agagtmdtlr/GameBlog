import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  Matrix4,
  Mesh,
  TubeGeometry,
  Vector3,
} from 'three';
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
 * 좌판 위는 끌어서 돌린다 (`swivel`, docs/content/home/chair.md "돌리기").
 */
export const CHAIR = {
  /** 좌판 윗면 높이 (약 47cm), 너비·깊이 (약 42 × 41cm), 좌판 가운데가 기둥보다 앞으로 나온 만큼, 올려 둔 물건(농구공)에 눌린 깊이 */
  seat: { top: 5.25, width: 4.7, depth: 4.5, forward: 0.2, sink: 0.1 },
  /** 등받이: 아래 끝 높이, 높이·너비 (윗끝 약 85cm), 기둥에서 뒤로 떨어진 거리, 뒤로 젖힌 각(rad) */
  back: { bottom: 6.0, height: 3.4, width: 4.3, offset: 2.55, lean: 0.12 },
  /** 다섯 발 받침: 발 끝 반지름 (약 28cm), 바퀴 반지름 */
  base: { radius: 3.1, wheel: 0.3 },
  /** 천 쿠션 바탕 (sRGB 0~255) */
  fabric: [70, 96, 108] as Rgb,
  /** 짙은 플라스틱 받침·기둥 덮개, 가스 기둥 쇠 (sRGB) */
  dark: 0x2d2a28,
  steel: 0x9a9ca0,
  /**
   * 등받이에 걸쳐 둔 겨자색 니트 가디건 (2026-12-13 사용자 요청: 의자에 옷가지를 걸쳐 놓기). 등받이 좌표(등판 뒷면 y 0, 아래 끝 z 0)로
   * 등판 두께 가운데 위로 반원을 그리며 넘어가 앞(쿠션 쪽)으로 `front`, 뒤(카메라 쪽)로 `back`만큼 늘어진다. x는 천의 좌우 끝,
   * `gap`은 등받이에서 떨어진 거리, `tile`은 골 무늬 그림 한 장의 월드 길이, `sleeve`는 오른쪽으로 늘어진 소매의 굵기.
   */
  garment: { color: [184, 138, 58] as Rgb, x: [-1.85, 2.0] as const, front: 1.3, back: 2.1, gap: 0.12, tile: 1.6, sleeve: 0.3 },
} as const;

export interface DeskChair {
  readonly group: Group;
  /**
   * 돌아가는 윗부분 (가스 기둥 쇠 기둥·좌판·등받이·가디건, 2026-12-14 사용자 요청: 끌어서 의자를 돌리기). 그룹 원점에서 z축(기둥)으로 돈다.
   * 돌림은 `rotation.z`이고 범위·따라가기는 `../chairSwivel.ts`. 받침·기둥 덮개는 `group`에 그대로 있다.
   */
  readonly swivel: Group;
  /** 누르면 돌리기를 시작하는 메시 (받침까지 의자 전부) */
  readonly meshes: readonly Mesh[];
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

  // 받침(`parts`)과 돌아가는 윗부분(`top`)을 따로 모은다
  const parts = new Parts();
  const group = parts.group;
  group.name = 'chair';
  const top = new Parts();
  const turning = top.group;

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
  turning.add(piston);
  top.box([-0.9, 0.9], [-0.9, 0.9], [mechanism, mechanism + 0.3], dark, 0.06);

  // 좌판: 아이보리 받침 위에 천 쿠션
  const sx: [number, number] = [-seat.width / 2, seat.width / 2];
  const sy: [number, number] = [seat.forward - seat.depth / 2, seat.forward + seat.depth / 2];
  top.box([sx[0] - 0.05, sx[1] + 0.05], [sy[0] - 0.05, sy[1] + 0.05], [seat.top - 0.8, seat.top - 0.5], ivory, 0.12);
  top.box(sx, sy, [seat.top - 0.75, seat.top], fabric, 0.32);

  // 등받이 대: 좌판 밑 기계 판에서 뒤로 나와 위로 꺾인 갈색 PVC 띠
  const barY = -back.offset - 0.42;
  top.box([-0.45, 0.45], [barY, -0.7], [mechanism - 0.05, mechanism + 0.22], pvc, 0.06);
  top.box([-0.45, 0.45], [barY, barY + 0.26], [mechanism - 0.05, back.bottom + 0.9], pvc, 0.06);

  // 등받이: 뒤로 조금 젖힌 아이보리 등판(뒤에서 보이는 면)과 앞쪽 천 쿠션, 등판 위쪽 손잡이 홈
  const rest = new Parts();
  const bx = back.width / 2;
  rest.box([-bx, bx], [-0.35, 0], [0, back.height], ivory, 0.22);
  rest.box([-bx + 0.1, bx - 0.1], [-0.05, 0.5], [0.1, back.height - 0.1], fabric, 0.24);
  rest.box([-0.7, 0.7], [-0.4, -0.3], [back.height - 0.65, back.height - 0.4], dark, 0.05);
  addGarment(rest.group, finish({ map: textureOf(drawSpeckle(CHAIR.garment.color, 0.1, 0.15, 211, 0.22, 256)), roughness: 0.97, surface: SURFACE_KINDS.fabric, side: DoubleSide, ...lit }), pvc);
  rest.group.position.set(0, -back.offset, back.bottom);
  rest.group.rotation.x = back.lean;
  turning.add(rest.group);

  // 재질마다 합친다: 받침 하나(짙은 플라스틱), 윗부분 여섯. 윗부분은 받침 그룹의 자식이라 배치 파일의 자리·돌림을 함께 받는다
  const chair = mergeByMaterial(group);
  const swivel = mergeByMaterial(turning);
  swivel.name = 'chairSwivel';
  chair.add(swivel);
  const meshes: Mesh[] = [];
  chair.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  return { group: chair, swivel, meshes };
}

/**
 * 등받이 위에 걸친 니트 가디건 (`CHAIR.garment`): 몸판 한 장, 오른쪽으로 늘어진 소매 하나, 카메라 쪽 앞섶의 단추 넷.
 * 몸판은 등받이 단면을 감싸는 길(앞으로 내려온 자락, 윗끝 반원, 뒤로 내려온 자락)을 x로 늘린 판이고, 걸친 곳에서 멀어질수록
 * 커지는 세로 주름을 바깥쪽으로만 준다 (등받이를 뚫지 않게). 자락 끝은 x마다 길이가 달라 고르지 않다.
 */
function addGarment(rest: Group, knit: Material, buttons: Material): void {
  const { x: [x0, x1], front, back: hang, gap, tile, sleeve } = CHAIR.garment;
  const { height } = CHAIR.back;
  // 등받이 단면: 등판 뒷면 y −0.35 ~ 쿠션 앞면 y 0.5
  const yc = 0.075;
  const r = 0.425 + gap;
  const zc = height - 0.425;
  const arc = Math.PI * r;
  const frontLen = (x: number) => front + 0.18 * Math.sin(x * 1.7 + 0.4);
  const backLen = (x: number) => hang + 0.22 * Math.sin(x * 1.3 + 0.5) + 0.1 * Math.sin(x * 3.1 + 1.2);
  // 길 위 거리 s(앞 자락 맨 아래가 0)의 자리와 바깥쪽 방향, 걸친 곳(반원)에서 떨어진 거리
  const along = (s: number) => {
    if (s < front + 0.2) {
      const down = front + 0.2 - s;
      return { y: yc + r, z: zc - down, ny: 1, nz: 0, hang: down };
    }
    const a = (s - front - 0.2) / r;
    if (a <= Math.PI) return { y: yc + r * Math.cos(a), z: zc + r * Math.sin(a), ny: Math.cos(a), nz: Math.sin(a), hang: 0 };
    const down = (a - Math.PI) * r;
    return { y: yc - r, z: zc - down, ny: -1, nz: 0, hang: down };
  };
  const start = front + 0.2;
  const surface = (x: number, s: number) => {
    const p = along(s);
    const amp = 0.03 + 0.15 * Math.min(1, p.hang / 1.8);
    const fold = 0.55 + 0.3 * Math.sin(x * 2.6 + 0.9 * Math.sin(x * 0.7) + p.hang * 0.5) + 0.15 * Math.sin(x * 6.1 + 2);
    const d = amp * fold;
    return new Vector3(x, p.y + p.ny * d, p.z + p.nz * d);
  };

  const columns = 40;
  const rows = 64;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= columns; i++) {
    const x = x0 + ((x1 - x0) * i) / columns;
    const s0 = start - frontLen(x);
    const s1 = start + arc + backLen(x);
    for (let j = 0; j <= rows; j++) {
      const s = s0 + ((s1 - s0) * j) / rows;
      const p = surface(x, s);
      position.push(p.x, p.y, p.z);
      uv.push(x / tile, s / tile);
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = a + rows + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const body = new BufferGeometry();
  body.setAttribute('position', new Float32BufferAttribute(position, 3));
  body.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  body.setIndex(index);
  body.computeVertexNormals();
  rest.add(new Mesh(body, knit));

  // 앞섶 단추: 뒤 자락(카메라 쪽) 위에 세로로 넷
  for (let k = 0; k < 4; k++) {
    const s = start + arc + 0.2 + k * 0.4;
    const p = surface(0.45, s);
    const button = new Mesh(new CylinderGeometry(0.085, 0.085, 0.05, 12), buttons);
    button.position.set(p.x, p.y - 0.03, p.z);
    rest.add(button);
  }

  // 소매: 뒤 자락 오른쪽 위에서 나와 등받이 오른쪽 옆으로 늘어진다. 어깨 쪽이 가늘게 몸판에 묻히고, 등받이 쪽으로 납작하다
  const path = new CatmullRomCurve3([
    new Vector3(1.4, yc - r - 0.05, zc + 0.15),
    new Vector3(1.95, yc - r - 0.2, zc - 0.2),
    new Vector3(2.4, yc - r - 0.3, zc - 1.0),
    new Vector3(2.6, yc - r - 0.28, zc - 2.0),
    new Vector3(2.55, yc - r - 0.22, zc - 3.0),
    new Vector3(2.48, yc - r - 0.18, zc - 3.75),
  ]);
  const segments = 40;
  const radial = 12;
  const tube = new TubeGeometry(path, segments, sleeve, radial, false);
  const ring = tube.attributes.position;
  const centre = new Vector3();
  for (let v = 0; v < ring.count; v++) {
    const t = Math.floor(v / (radial + 1)) / segments;
    path.getPointAt(t, centre);
    // 어깨는 가늘고 소맷부리 앞에서 조금 부푼다
    const k = 0.55 + 0.45 * Math.min(1, t * 4) + 0.12 * Math.max(0, (t - 0.8) / 0.2);
    ring.setXYZ(v, centre.x + (ring.getX(v) - centre.x) * k, centre.y + (ring.getY(v) - centre.y) * k * 0.6, centre.z + (ring.getZ(v) - centre.z) * k);
  }
  tube.computeVertexNormals();
  rest.add(new Mesh(tube, knit));
}

/**
 * 부품을 재질마다 한 메시로 합친다: 그리기 호출이 재질 수만큼만 든다 (의자는 받침 1 + 돌아가는 윗부분 6). 부품 자리는 정점에 굽는다.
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
