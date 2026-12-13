import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  type Object3D,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { mergeByMaterial } from './deskChair';
import { DESK, DESK_COLORS, Parts, finish } from './studentDesk';

/**
 * 책상 밑 바닥에 둔 90년대 집 선풍기 (2026-12-13 사용자 요청: 책상 아래 왼쪽에 작은 스탠드형 선풍기, 처음엔 의자 오른쪽이었다가 의자와 겹쳐 책상 밑 왼쪽 뒤 구석으로 옮겼다).
 * 책상·의자와 같은 아이보리 플라스틱 몸통에 반투명 하늘색 날개 셋, 흰 철망, 둥근 받침 앞에 갈색 누름 단추 셋. 리소스 없음, 상표 없음.
 * 날개가 천천히 돌고 머리가 좌우로 느리게 돈다. 동작 줄이기 설정이면 멈춘 자세로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 받침 아래 바닥 가운데, x 오른쪽, z 위, 바람은 −y로 분다 (돌림 0이면 방 쪽, 책상 앞을 본다).
 */
export const FAN = {
  /** 둥근 받침: 반지름 (약 27cm 지름), 높이, 누름 단추 수 */
  base: { radius: 1.5, height: 0.4, keys: 3 },
  /** 아이보리 기둥 윗끝·반지름, 그 위로 빼 올린 쇠 기둥 윗끝·반지름 */
  pole: { top: 2.9, radius: 0.24 },
  rod: { top: 3.85, radius: 0.13 },
  /** 머리: 도는 축 높이(약 41cm), 모터 반지름·뒤 끝 y, 머리 전체를 목(좌우로 도는 축) 앞으로 내민 거리 (모터 가운데가 목 위에 오게) */
  head: { z: 4.55, motor: 0.62, motorBack: 1.2, offset: -0.55 },
  /** 철망: 테 반지름 (약 28cm 지름), 테가 있는 y, 앞으로 부푼 깊이, 뒤로 모터 앞 끝까지의 깊이, 바큇살 수 */
  guard: { radius: 1.55, y: -0.3, front: 0.6, back: 0.45, spokes: 18 },
  /** 날개: 수, 뿌리·끝 반지름, 너비, 비튼 각(rad), 날개 면 y */
  blades: { count: 3, root: 0.24, tip: 1.38, width: 0.9, pitch: 0.3, y: -0.26 },
  /** 날개 초당 바퀴 수 (60fps에서 바퀴살 착시가 나지 않게 느리게), 머리 좌우 회전 폭(rad)·주기(초) */
  spin: 1.5,
  swing: { angle: 0.45, period: 14 },
  /** 날개 색(sRGB)·불투명도, 철망 색 */
  bladeColor: 0x8cc6e0,
  bladeOpacity: 0.62,
  wire: 0xeeebe3,
  steel: 0x9a9ca0,
} as const;

export interface DeskFan {
  readonly group: Group;
}

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 스탠드 선풍기 하나. 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskObjects.ts`). */
export function createDeskFan(): DeskFan {
  const { base, pole, rod, head, guard } = FAN;
  // 책상 밑 그늘에 있어 의자·책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const ivory = finish({ color: DESK_COLORS.ivory, roughness: 0.38, surface: SURFACE_KINDS.plastic, ...lit });
  const keys = finish({ color: DESK_COLORS.pvc, roughness: 0.3, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const steel = finish({ color: FAN.steel, roughness: 0.28, ...lit });
  const wire = finish({ color: FAN.wire, roughness: 0.35, surface: SURFACE_KINDS.plastic, ...lit });
  const blade = finish({
    color: FAN.bladeColor,
    roughness: 0.2,
    surface: SURFACE_KINDS.glossyPlastic,
    opacity: FAN.bladeOpacity,
    side: DoubleSide,
    ...lit,
  });

  const group = new Group();
  group.name = 'fan';

  // ---- 받침과 기둥 (움직이지 않는다) ----
  const stand = new Parts();
  const foot = new Mesh(new CylinderGeometry(base.radius - 0.15, base.radius, base.height, 40), ivory);
  upright(foot, base.height / 2);
  stand.group.add(foot);
  const boss = new Mesh(new CylinderGeometry(0.45, 0.65, 0.35, 28), ivory);
  upright(boss, base.height + 0.17);
  stand.group.add(boss);
  // 앞(−y) 가장자리 윗면에 누름 단추 (강·중·약)
  for (let i = 0; i < base.keys; i++) {
    const x = (i - (base.keys - 1) / 2) * 0.36;
    stand.box([x - 0.14, x + 0.14], [-base.radius + 0.22, -base.radius + 0.62], [base.height - 0.06, base.height + 0.1], keys, 0.04);
  }
  const column = new Mesh(new CylinderGeometry(pole.radius, pole.radius * 1.15, pole.top - base.height, 24), ivory);
  upright(column, (pole.top + base.height) / 2);
  stand.group.add(column);
  const collar = new Mesh(new CylinderGeometry(pole.radius + 0.06, pole.radius + 0.06, 0.18, 24), ivory);
  upright(collar, pole.top - 0.05);
  stand.group.add(collar);
  const shaft = new Mesh(new CylinderGeometry(rod.radius, rod.radius, rod.top - pole.top + 0.1, 16), steel);
  upright(shaft, (rod.top + pole.top) / 2);
  stand.group.add(shaft);
  group.add(mergeByMaterial(stand.group));

  // ---- 머리 (좌우로 돈다): 목 받침, 모터, 철망 ----
  const swing = new Group();
  swing.position.z = head.z;
  const headParts = new Group();
  // 목: 쇠 기둥 위 아이보리 받침이 모터 밑을 잡는다 (머리가 도는 축 위)
  const neck = new Mesh(new CylinderGeometry(0.22, 0.28, head.z - head.motor - rod.top + 0.25, 20), ivory);
  upright(neck, -(head.z - rod.top + head.motor) / 2 + 0.1);
  headParts.add(neck);
  // 나머지는 목 앞으로 `offset`만큼 내민 머리 틀에 둔다
  const body = new Group();
  body.position.y = head.offset;
  headParts.add(body);
  // 모터: y축 원통과 둥근 뒤 뚜껑, 위에 회전 손잡이
  const motorFront = guard.y + guard.back;
  const motor = new Mesh(new CylinderGeometry(head.motor, head.motor * 0.92, head.motorBack - motorFront, 32), ivory);
  motor.position.y = (head.motorBack + motorFront) / 2;
  body.add(motor);
  const cap = new Mesh(new SphereGeometry(head.motor * 0.92, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), ivory);
  cap.scale.y = 0.55;
  cap.position.y = head.motorBack;
  body.add(cap);
  const knob = new Mesh(new CylinderGeometry(0.11, 0.13, 0.32, 14), keys);
  upright(knob, head.motor + 0.1);
  knob.position.y = head.motorBack - 0.15;
  body.add(knob);
  // 철망 앞 가운데 동그란 판 (상표 없음)
  const badge = new Mesh(new CylinderGeometry(0.34, 0.34, 0.07, 28), ivory);
  badge.position.y = guard.y - guard.front - 0.02;
  body.add(badge);
  body.add(new Mesh(guardGeometry(), wire));
  swing.add(mergeByMaterial(headParts));

  // ---- 날개 (돈다) ----
  const spinner = new Group();
  spinner.position.y = head.offset + FAN.blades.y;
  const rotor = new Mesh(rotorGeometry(), blade);
  rotor.castShadow = true;
  spinner.add(rotor);
  swing.add(spinner);
  group.add(swing);

  // 그리기 직전에 시각으로 자세를 정한다 (머그 김처럼 장면 갱신 고리 없이 스스로 돈다). 시각이 같으면 몇 번 불려도 같은 자세다.
  const still = reduceMotion();
  const pose = () => {
    const t = still ? 2.2 : performance.now() / 1000;
    swing.rotation.z = FAN.swing.angle * Math.sin((t / FAN.swing.period) * Math.PI * 2);
    spinner.rotation.y = -t * FAN.spin * Math.PI * 2;
    swing.updateMatrixWorld(true);
  };
  swing.traverse((child: Object3D) => {
    if (child instanceof Mesh) child.onBeforeRender = pose;
  });
  pose();

  return { group };
}

/** 날개 셋과 가운데 덮개를 한 지오메트리로 (날개 면 원점, 도는 축 y). 반투명 재질 하나로 그린다 */
export function rotorGeometry(): BufferGeometry {
  const { count, root, tip, width, pitch } = FAN.blades;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    // 날개 꼴 (u 바깥쪽, v 도는 방향): 뿌리는 좁고 끝은 둥글게 넓다
    const half = width / 2;
    const shape = new Shape();
    shape.moveTo(root, -0.16);
    shape.bezierCurveTo(root + 0.35, -half * 0.9, tip - 0.45, -half * 1.05, tip - 0.08, -half * 0.55);
    shape.bezierCurveTo(tip + 0.04, -half * 0.25, tip + 0.02, half * 0.35, tip - 0.2, half * 0.65);
    shape.bezierCurveTo(tip - 0.6, half * 0.95, root + 0.3, half * 0.6, root, 0.16);
    shape.lineTo(root, -0.16);
    const geometry = new ShapeGeometry(shape, 10);
    // 판(xy)을 도는 축(y)에 맞게 눕히고(v → z), 바깥쪽(x) 축으로 비튼 뒤 제자리로 돌린다
    geometry.rotateX(Math.PI / 2);
    geometry.rotateX(pitch);
    geometry.rotateY((i * Math.PI * 2) / count);
    parts.push(geometry);
  }
  const hub = new CylinderGeometry(0.3, 0.3, 0.32, 24);
  parts.push(hub);
  const dome = new SphereGeometry(0.3, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.6, 1);
  dome.rotateX(Math.PI);
  dome.translate(0, -0.16, 0);
  parts.push(dome);
  const merged = mergeGeometries(parts.map(withoutIndexUv));
  for (const part of parts) part.dispose();
  return merged;
}

/** 철망: 둥근 테, 앞으로 부푼 동심 고리와 바큇살, 뒤로 모터까지 이어지는 바큇살 (도는 축 y, 바람은 −y) */
export function guardGeometry(): BufferGeometry {
  const { radius, y, front, back, spokes } = FAN.guard;
  const parts: BufferGeometry[] = [];
  const rim = new TorusGeometry(radius, 0.065, 8, 72);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, y, 0);
  parts.push(rim);
  // 앞 철망: 가운데가 가장 앞(−y)으로 나온 둥근 면
  const frontY = (r: number) => y - front * (1 - (r / radius) ** 2);
  for (const r of [0.55, 0.95, 1.3]) {
    const ring = new TorusGeometry(r, 0.026, 6, 56);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, frontY(r), 0);
    parts.push(ring);
  }
  // 뒤 철망: 테에서 모터 앞 끝(반지름 0.6)까지 둥글게 부푼다
  const backY = (r: number) => y + back * (1 - ((r - 0.6) / (radius - 0.6)) ** 2);
  const backRing = new TorusGeometry(1.1, 0.026, 6, 56);
  backRing.rotateX(Math.PI / 2);
  backRing.translate(0, backY(1.1), 0);
  parts.push(backRing);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const at = (r: number, yy: number) => new Vector3(Math.cos(a) * r, yy, Math.sin(a) * r);
    const frontPath = [0.32, 0.75, 1.15, radius].map((r) => at(r, frontY(r)));
    const backPath = [0.6, 1.0, 1.3, radius].map((r) => at(r, backY(r)));
    for (const path of [frontPath, backPath]) {
      for (let k = 0; k < path.length - 1; k++) parts.push(wireBetween(path[k], path[k + 1], 0.022));
    }
  }
  const merged = mergeGeometries(parts.map(withoutIndexUv));
  for (const part of parts) part.dispose();
  return merged;
}

/** 두 점을 잇는 가는 철사 (육각 원통) */
function wireBetween(a: Vector3, b: Vector3, radius: number): BufferGeometry {
  const geometry = new CylinderGeometry(radius, radius, a.distanceTo(b) + radius, 6, 1, true);
  const direction = new Vector3().subVectors(b, a).normalize();
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction));
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.translate(mid.x, mid.y, mid.z);
  return geometry;
}

/** 합치기 전에 속성 꼴을 맞춘다 (색인 없이 위치·노멀·uv) */
function withoutIndexUv(geometry: BufferGeometry): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(plain.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') plain.deleteAttribute(name);
  return plain;
}

/** z축으로 세운 메시 (원기둥의 y축을 z로), 높이 `z`에 가운데 */
function upright(mesh: Mesh, z: number): void {
  mesh.rotation.x = Math.PI / 2;
  mesh.position.z = z;
}
