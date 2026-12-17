import { ExtrudeGeometry, Group, Mesh } from 'three';
import { PILLS, toModel } from '../../layout';
import { COLORS, type HandheldSkin } from '../skin';
import { stadiumShape } from '../shapes';

/**
 * 기운 알약 버튼(SELECT·START): 얕은 접시 속 알약 구멍(`sockets.ts`)에서 모서리를 둥글게 깎은 알약이 나온다.
 * `cap`을 z로 내리면 눌린다. `cap.position.z`가 윗면 높이다.
 */
export function createPillButton(skin: HandheldSkin, at: { readonly x: number; readonly y: number }): { group: Group; cap: Mesh } {
  const group = new Group();
  const [x, y] = toModel(at.x, at.y);
  group.position.set(x, y, 0);
  group.rotation.z = PILLS.angle;

  const bevel = 0.8;
  const height = PILLS.lift + 3;
  const geometry = new ExtrudeGeometry(stadiumShape(PILLS.length - bevel * 2, PILLS.thickness - bevel * 2), {
    depth: height - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 16,
  });
  // 윗면이 z 0에 오게 내린다.
  geometry.translate(0, 0, -(height - bevel));
  const cap = new Mesh(geometry, skin.plastic({ color: COLORS.pill, finish: 'glossy' }));
  cap.position.z = PILLS.lift;
  cap.castShadow = true;
  group.add(cap);

  return { group, cap };
}
