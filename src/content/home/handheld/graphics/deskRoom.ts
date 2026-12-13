import { CanvasTexture, Color, CylinderGeometry, type Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { drawSunsetSky } from '../../sunsetSky';
import { createDeskCurtain } from './deskCurtain';
import { DESK_COLORS, Parts, drawSpeckle, finish, textureOf, type Rgb } from './studentDesk';
import { ROOM, WINDOW } from './windowLight';

/**
 * 책상을 둘러싼 방 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽에 창, 반쯤 친 커튼, 해 질 녘 노을).
 * 뒤 벽·왼쪽 창 벽·오른쪽 벽·앞 벽·천장·바닥과 창틀·창턱·커튼·커튼 봉, 창밖 노을 하늘 판을 만든다. 판 좌표(x 오른쪽, y 안쪽, z 위)이고
 * 상판 윗면이 z = 0이다. 치수는 `windowLight.ts`의 `ROOM`·`WINDOW`이고, 창빛 무늬도 같은 값으로 그린다.
 * 방은 고르지 않고, 그림자를 드리우지 않는다 (창 구멍·커튼이 가리는 빛은 창빛 가림 그림이 맡는다). 커튼 자락은 `deskCurtain.ts`다.
 */
export const DESK_ROOM = {
  /** 벽 두께 (왼쪽 벽은 `WINDOW.thickness`) */
  wall: 0.2,
  /** 창빛을 받는 배율: 벽·천장·바닥, 창틀 */
  sunBoost: 1,
  /** 방 빛(환경 맵) 배율: 창빛이 닿지 않는 벽이 검게 묻히지 않게 */
  fill: 1.6,
  /** 창밖 하늘 판: 바깥 벽에서 떨어진 거리, 크기, 밝기 (선형, 그림에 곱한다) */
  sky: { distance: 6, width: 70, height: 46, centerZ: 11.5, brightness: 1.15 },
  /** 창틀·창턱 (흰 칠), 커튼 봉 (짙은 나무) */
  frame: 0xe8e2d4,
  rod: 0x4a2e1e,
} as const;

/** 고운 점이 박힌 흰 천장 */
const CEILING: Rgb = [226, 222, 212];

export interface DeskRoom {
  readonly group: Group;
  /** 커튼이 바람에 흔들린다 (초). 부르지 않으면 멈춰 있다 */
  update(seconds: number): void;
}

export function createDeskRoom(): DeskRoom {
  const { left, right, back, front, floor, ceiling } = ROOM;
  const w = DESK_ROOM.wall;
  const room = new Parts();
  room.group.name = 'room';
  const wall = finish({ map: textureOf(drawSpeckle(DESK_COLORS.wallpaper, 0.04, 0.1, 71, 0.05)), roughness: 0.85, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const flooring = finish({ map: textureOf(drawSpeckle(DESK_COLORS.floor, 0.12, 0.2, 83)), roughness: 0.45, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const top = finish({ map: textureOf(drawSpeckle(CEILING, 0.03, 0.08, 97)), roughness: 0.9, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const paint = finish({ color: DESK_ROOM.frame, roughness: 0.5, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const wood = finish({ color: DESK_ROOM.rod, roughness: 0.4, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });

  const outside = left - WINDOW.thickness;
  // 뒤 벽(책상이 붙은 벽), 오른쪽 벽, 앞 벽, 천장, 바닥
  room.box([outside, right + w], [back, back + w], [floor, ceiling], wall, 0, 8);
  room.box([right, right + w], [front, back], [floor, ceiling], wall, 0, 8);
  room.box([outside, right + w], [front - w, front], [floor, ceiling], wall, 0, 8);
  room.box([outside, right + w], [front - w, back + w], [ceiling, ceiling + w], top, 0, 8);
  room.box([outside, right + w], [front - w, back + w], [floor - 0.1, floor], flooring, 0, 6);

  // 왼쪽 벽: 창 구멍을 둘러싼 네 조각
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  room.box([outside, left], [front, back], [floor, z0], wall, 0, 8);
  room.box([outside, left], [front, back], [z1, ceiling], wall, 0, 8);
  room.box([outside, left], [front, y0], [z0, z1], wall, 0, 8);
  room.box([outside, left], [y1, back], [z0, z1], wall, 0, 8);

  // 창틀 (벽 두께 가운데쯤), 가운데 창살, 방 쪽으로 나온 창턱
  const f = WINDOW.frame;
  const fx: [number, number] = [outside + 0.5, outside + 1.1];
  room.box(fx, [y0, y1], [z0, z0 + f], paint);
  room.box(fx, [y0, y1], [z1 - f, z1], paint);
  room.box(fx, [y0, y0 + f], [z0, z1], paint);
  room.box(fx, [y1 - f, y1], [z0, z1], paint);
  const mid = (y0 + y1) / 2;
  room.box([fx[0] - 0.05, fx[1] + 0.05], [mid - WINDOW.mullion / 2, mid + WINDOW.mullion / 2], [z0, z1], paint);
  const { sill } = WINDOW;
  room.box([outside + 1.1, left + sill.reach], [y0 - sill.overhang, y1 + sill.overhang], [z0 - sill.height, z0], paint, 0.05);

  // 커튼 봉과 자락
  const hang = WINDOW.curtain;
  const rod = new Mesh(new CylinderGeometry(0.12, 0.12, back - y0 + 1.2, 12), wood);
  rod.position.set(hang.x, (y0 - 1.6 + back) / 2, hang.rodZ);
  room.group.add(rod);
  const curtain = createDeskCurtain();
  room.group.add(curtain.group);

  // 창밖 노을 하늘 (빛을 받지 않는 그림 판)
  const { sky } = DESK_ROOM;
  const texture = new CanvasTexture(drawSunsetSky(1024, 680, 0.3, 0.32));
  texture.colorSpace = SRGBColorSpace;
  const skyMaterial = new MeshBasicMaterial({ map: texture, toneMapped: false, color: new Color(sky.brightness, sky.brightness, sky.brightness) });
  const skyPanel = new Mesh(new PlaneGeometry(sky.width, sky.height), skyMaterial);
  skyPanel.position.set(outside - sky.distance, mid, sky.centerZ);
  skyPanel.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  skyPanel.name = 'sky';
  room.group.add(skyPanel);

  room.group.traverse((mesh) => (mesh.castShadow = false));
  return { group: room.group, update: curtain.update };
}
