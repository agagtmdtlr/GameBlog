import { CircleGeometry, Group, LatheGeometry, Mesh, Vector2 } from 'three';
import { FACE_BUTTONS, toModel } from '../../layout';
import { COLORS, plastic } from '../materials';

/**
 * 둥근 버튼(A·B): 둘레 홈 위에 윗면이 살짝 볼록한 원기둥을 세운다. 옆모양을 돌려(lathe) 만든다.
 * `cap`을 z로 내리면 눌린다. `cap.position.z`가 윗면 높이다.
 */
export function createFaceButton(at: { readonly x: number; readonly y: number }): { group: Group; cap: Mesh } {
  const group = new Group();
  const [x, y] = toModel(at.x, at.y);
  group.position.set(x, y, 0);

  const well = new Mesh(new CircleGeometry(FACE_BUTTONS.well, 48), plastic({ color: COLORS.well, finish: 'rough' }));
  well.position.z = 0.03;
  group.add(well);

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
  const cap = new Mesh(geometry, plastic({ color: COLORS.faceButton, finish: 'glossy' }));
  cap.position.z = FACE_BUTTONS.lift;
  cap.castShadow = true;
  group.add(cap);

  return { group, cap };
}
