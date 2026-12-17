import { Group, LatheGeometry, Mesh, Vector2 } from 'three';
import { FACE_BUTTONS, toModel } from '../../layout';
import { COLORS, type HandheldSkin } from '../skin';

/**
 * 둥근 버튼(A·B): 얕은 접시 속 둥근 구멍(`sockets.ts`)에서 윗면이 살짝 볼록한 원기둥이 나온다. 옆모양을 돌려(lathe) 만든다.
 * `cap`을 z로 내리면 눌린다. `cap.position.z`가 윗면 높이다.
 */
export function createFaceButton(skin: HandheldSkin, at: { readonly x: number; readonly y: number }): { group: Group; cap: Mesh } {
  const group = new Group();
  const [x, y] = toModel(at.x, at.y);
  group.position.set(x, y, 0);

  // 옆모양: 윗면 가운데(높이 0)에서 둥근 어깨를 지나 몸체 안쪽까지 내려간다.
  const r = FACE_BUTTONS.radius;
  const profile = [
    new Vector2(0.001, 0),
    new Vector2(r * 0.5, -0.1),
    new Vector2(r * 0.85, -0.4),
    new Vector2(r * 0.97, -0.9),
    new Vector2(r, -1.5),
    new Vector2(r, -7),
  ];
  // 바깥쪽을 보게 아래에서 위로 돌린다 (반대로 돌리면 면이 안쪽을 본다).
  const geometry = new LatheGeometry(profile.reverse(), 48);
  // 돌린 축(y)을 앞(z)으로 세운다.
  geometry.rotateX(Math.PI / 2);
  const cap = new Mesh(geometry, skin.plastic({ color: COLORS.faceButton, finish: 'glossy' }));
  cap.position.z = FACE_BUTTONS.lift;
  cap.castShadow = true;
  group.add(cap);

  return { group, cap };
}
