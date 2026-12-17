import { Color, CylinderGeometry, type Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { drawSunsetSky } from '../../sunsetSky';
import { createDeskCurtain } from './deskCurtain';
import { createDeskWindow, type DeskWindow } from './deskWindow';
import { createOutsideView } from './outsideView';
import { SPECKLES } from '../deskPaint';
import { Parts, drawSpeckle, finish, textureOf } from './studentDesk';
import { ROOM, WINDOW, flushWindowMask } from './windowLight';
import { profiler } from '../../../../lib/profiler';
import { canvasTexture } from './canvasTexture';

/**
 * 책상을 둘러싼 방 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽에 창, 반쯤 친 커튼, 해 질 녘 노을).
 * 뒤 벽·왼쪽 창 벽·오른쪽 벽·앞 벽·천장·바닥과 미닫이 창(`deskWindow.ts`)·커튼·커튼 봉, 창밖 풍경(`outsideView.ts`)과 노을 하늘 판을 만든다. 판 좌표(x 오른쪽, y 안쪽, z 위)이고
 * 상판 윗면이 z = 0이다. 치수는 `windowLight.ts`의 `ROOM`·`WINDOW`이고, 창빛 무늬도 같은 값으로 그린다.
 * 방은 고르지 않고, 그림자를 드리우지 않는다 (창 구멍·커튼이 가리는 빛은 창빛 가림 그림이 맡는다). 커튼 자락은 `deskCurtain.ts`다.
 */
export const DESK_ROOM = {
  /** 벽 두께 (왼쪽 벽은 `WINDOW.thickness`) */
  wall: 0.2,
  /** 창빛을 받는 배율: 벽·천장·바닥, 창 */
  sunBoost: 1,
  /** 방 빛(환경 맵) 배율: 창빛이 닿지 않는 벽이 검게 묻히지 않게 */
  fill: 1.6,
  /**
   * 창밖 하늘 판: 바깥 벽에서 떨어진 거리, 크기, 가운데 y·z, 밝기 (선형, 그림에 곱한다).
   * 2026-12-13 창밖 풍경을 넣으며 바깥 벽 6 앞에 있던 판(70 × 46, 가운데 y −4.25·z 11.5)을 메인 카메라 자리를 중심으로
   * 약 8.2배 늘려 200 밖으로 밀었다. 카메라에서 보이는 그림은 그대로이고, 판 앞에 이웃집·전깃줄이 들어설 자리가 생긴다.
   * 판은 카메라 먼 면(`handheldView.ts`의 `FAR`) 안에 있어야 한다.
   */
  sky: { distance: 200, width: 575, height: 378, centerY: 109.3, centerZ: 18.7, brightness: 1.15 },
  /** 커튼 봉 (짙은 나무). 창틀·창턱 칠은 `deskWindow.ts` */
  rod: 0x4a2e1e,
} as const;


export interface DeskRoom {
  readonly group: Group;
  /** 미닫이 창 (끌어 여닫는다, `deskWindow.ts`) */
  readonly window: DeskWindow;
  /** 커튼 무늬 그림을 다 칠했을 때 (못 불러와도 풀린다) */
  readonly loaded: Promise<void>;
  /** 커튼·창밖 나뭇가지가 바람에 흔들린다 (초). 부르지 않으면 멈춰 있다 */
  update(seconds: number): void;
}

export function createDeskRoom(): DeskRoom {
  const { left, right, back, front, floor, ceiling } = ROOM;
  const w = DESK_ROOM.wall;
  const room = new Parts();
  room.group.name = 'room';
  const wall = finish({ map: textureOf(drawSpeckle(SPECKLES.wallpaper)), roughness: 0.85, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const flooring = finish({ map: textureOf(drawSpeckle(SPECKLES.floor)), roughness: 0.45, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const top = finish({ map: textureOf(drawSpeckle(SPECKLES.ceiling)), roughness: 0.9, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const wood = finish({ color: DESK_ROOM.rod, roughness: 0.4, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill, wear: 'painted' });

  const outside = left - WINDOW.thickness;
  // 뒤 벽(책상이 붙은 벽), 오른쪽 벽, 앞 벽, 천장, 바닥
  room.box([outside, right + w], [back, back + w], [floor, ceiling], wall, 0, 8);
  const near = [
    room.box([right, right + w], [front, back], [floor, ceiling], wall, 0, 8),
    room.box([outside, right + w], [front - w, front], [floor, ceiling], wall, 0, 8),
    room.box([outside, right + w], [front - w, back + w], [ceiling, ceiling + w], top, 0, 8),
  ];
  room.box([outside, right + w], [front - w, back + w], [floor - 0.1, floor], flooring, 0, 6);

  // 왼쪽 벽: 창 구멍을 둘러싼 네 조각
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  room.box([outside, left], [front, back], [floor, z0], wall, 0, 8);
  room.box([outside, left], [front, back], [z1, ceiling], wall, 0, 8);
  room.box([outside, left], [front, y0], [z0, z1], wall, 0, 8);
  room.box([outside, left], [y1, back], [z0, z1], wall, 0, 8);

  // 미닫이 창: 홈 있는 창틀, 창짝 두 개와 유리, 잠금쇠, 몰딩, 창턱 (`deskWindow.ts`)
  const deskWindow = createDeskWindow({ boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  room.group.add(deskWindow.group);

  // 커튼 봉과 자락
  const hang = WINDOW.curtain;
  const rod = new Mesh(new CylinderGeometry(0.12, 0.12, back - y0 + 1.2, 12), wood);
  rod.position.set(hang.x, (y0 - 1.6 + back) / 2, hang.rodZ);
  room.group.add(rod);
  const curtain = createDeskCurtain();
  room.group.add(curtain.group);

  // 창밖 노을 하늘 (빛을 받지 않는 그림 판). 지붕은 3D 집이 그 앞에 서므로 그림 지붕 실루엣은 뺀다
  const { sky } = DESK_ROOM;
  const texture = canvasTexture(drawSunsetSky(1024, 680, 0.3, 0.32, false));
  const skyMaterial = new MeshBasicMaterial({ map: texture, toneMapped: false, color: new Color(sky.brightness, sky.brightness, sky.brightness) });
  const skyPanel = new Mesh(new PlaneGeometry(sky.width, sky.height), skyMaterial);
  skyPanel.position.set(outside - sky.distance, sky.centerY, sky.centerZ);
  skyPanel.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  skyPanel.name = 'sky';
  room.group.add(skyPanel);

  // 창밖 이웃 지붕·전깃줄·나뭇가지 (하늘 판 앞)
  const view = createOutsideView({ texture, mesh: skyPanel, width: sky.width, height: sky.height, brightness: sky.brightness });
  room.group.add(view.group);
  // 잎 그늘을 창빛 그림에 넣는다 (그림을 먼저 만들었으면 여기서 다시 합친다)
  flushWindowMask();

  room.group.traverse((mesh) => (mesh.castShadow = false));
  // 편집기의 추상화 보기(`objects.ts`)는 평면도·자유 카메라로 밖에서도 보므로 앞을 가리는 벽·천장과 창밖 그림을 숨긴다
  for (const mesh of near) mesh.userData.layoutHidden = true;
  skyPanel.userData.layoutHidden = true;
  // 창밖 풍경은 추상화에서 숨기고, 와이어·노멀 보기에서는 집·나뭇가지·잎 메시를 보인다 (docs/tools/editor.md "렌더 모드")
  view.group.traverse((mesh) => Object.assign(mesh.userData, { layoutHidden: true, debugDrawn: true }));
  return {
    group: room.group,
    window: deskWindow,
    loaded: curtain.loaded,
    update(seconds) {
      profiler.time('branch', () => view.update(seconds));
      // 커튼 그늘을 다시 그리면 잎 그늘도 함께 합쳐지고, 아니면 잎 그늘만 합친다
      curtain.update(seconds);
      flushWindowMask();
    },
  };
}
