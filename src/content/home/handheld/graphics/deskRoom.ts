import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { createPbrMaterial } from '../../../../lib/shading';
import { drawSunsetSky } from '../../sunsetSky';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { SCREEN_LIGHTS } from './screenLight';
import { DESK, DESK_COLORS, Parts, drawSpeckle, finish, textureOf, type Rgb } from './studentDesk';
import { SUN_SHADOW } from './sunShadow';
import { ROOM, WINDOW } from './windowLight';

/**
 * 책상을 둘러싼 방 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽에 창, 반쯤 친 커튼, 해 질 녘 노을).
 * 뒤 벽·왼쪽 창 벽·오른쪽 벽·앞 벽·천장·바닥과 창틀·창턱·커튼·커튼 봉, 창밖 노을 하늘 판을 만든다. 판 좌표(x 오른쪽, y 안쪽, z 위)이고
 * 상판 윗면이 z = 0이다. 치수는 `windowLight.ts`의 `ROOM`·`WINDOW`이고, 창빛 무늬도 같은 값으로 그린다.
 * 방은 고르지 않고, 그림자를 드리우지 않는다 (창 구멍·커튼이 가리는 빛은 창빛 가림 그림이 맡는다).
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
  /** 커튼 천 (sRGB), 커튼이 노을을 비쳐 스스로 내는 빛의 몫, 주름 하나를 나누는 칸 */
  cloth: 0xb58a62,
  glow: 0.035,
  foldSegments: 10,
  /** 창틀·창턱 (흰 칠), 커튼 봉 (짙은 나무) */
  frame: 0xe8e2d4,
  rod: 0x4a2e1e,
} as const;

/** 고운 점이 박힌 흰 천장 */
const CEILING: Rgb = [226, 222, 212];

export function createDeskRoom(): Group {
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
  room.box([outside + 1.1, left + 0.55], [y0 - 0.4, y1 + 0.4], [z0 - 0.22, z0], paint, 0.05);

  // 커튼 봉과 자락
  const { curtain } = WINDOW;
  const rod = new Mesh(new CylinderGeometry(0.12, 0.12, back - y0 + 1.2, 12), wood);
  rod.position.set(curtain.x, (y0 - 1.6 + back) / 2, curtain.rodZ);
  room.group.add(rod);
  const cloth = createPbrMaterial({
    baseColor: linear(DESK_ROOM.cloth),
    roughness: 0.9,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    metersPerUnit: DESK.metersPerUnit,
    // 노을을 등진 커튼이 비쳐 은은하게 밝다
    emissive: linear(DESK_ROOM.cloth).map((c, i) => c * DUSK.sunColor[i] * DESK_ROOM.glow) as [number, number, number],
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
    side: DoubleSide,
  });
  for (const panel of curtain.panels) {
    const mesh = new Mesh(curtainGeometry(panel.y[0], panel.y[1], panel.fold, panel.depth), cloth);
    mesh.position.x = curtain.x;
    room.group.add(mesh);
  }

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

  for (const mesh of room.group.children) mesh.castShadow = false;
  return room.group;
}

function linear(hex: number): [number, number, number] {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

/** 커튼 자락: 봉에서 아랫단까지 늘어진 주름 천 (y 범위, 주름 간격, 주름 깊이). x는 0을 가운데로 주름이 앞뒤로 접힌다 */
function curtainGeometry(from: number, to: number, fold: number, depth: number): BufferGeometry {
  const { rodZ, hemZ } = WINDOW.curtain;
  const columns = Math.max(2, Math.round(((to - from) / fold) * DESK_ROOM.foldSegments));
  const rows = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const z = hemZ + (rodZ - hemZ) * t;
    // 아랫단 쪽 주름이 조금 더 깊다
    const swing = depth * (1.15 - 0.3 * t);
    for (let i = 0; i <= columns; i++) {
      const s = i / columns;
      const y = from + (to - from) * s;
      positions.push(Math.sin(((y - from) / fold) * Math.PI * 2) * swing, y, z);
      uvs.push(s, t);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      const b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
