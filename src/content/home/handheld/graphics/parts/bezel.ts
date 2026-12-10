import { BoxGeometry, ExtrudeGeometry, Group, Mesh } from 'three';
import { BEZEL, SCREEN, STRIPES, toModel } from '../../layout';
import { COLORS, plastic } from '../materials';
import { roundedRectShape } from '../shapes';

/** 화면 테두리: 액정 자리에 창을 뚫은 짙은 판과, 그 위의 두 줄 */
export function createBezel(): Group {
  const group = new Group();
  group.name = 'bezel';

  const geometry = new ExtrudeGeometry(roundedRectShape(BEZEL, [SCREEN]), {
    depth: BEZEL.depth - 0.3,
    bevelEnabled: true,
    bevelThickness: 0.3,
    bevelSize: 0.3,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const plate = new Mesh(geometry, plastic({ color: COLORS.bezel, finish: 'rough' }));
  plate.castShadow = true;
  group.add(plate);

  STRIPES.forEach((stripe, i) => {
    const mesh = new Mesh(
      new BoxGeometry(stripe.width, stripe.height, 0.1),
      plastic({ color: i === 0 ? COLORS.stripeTop : COLORS.stripeBottom, roughness: 0.5 }),
    );
    const [x, y] = toModel(stripe.x + stripe.width / 2, stripe.y + stripe.height / 2);
    mesh.position.set(x, y, BEZEL.depth + 0.05);
    group.add(mesh);
  });

  return group;
}
