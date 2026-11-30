import { BoxGeometry, ExtrudeGeometry, Group, Mesh } from 'three';
import { BODY, RIDGE_Y, SWITCH, toModel } from '../../layout';
import { COLORS, plastic } from '../materials';
import { insetRect, roundedRectShape } from '../shapes';

/**
 * 케이스: 오른쪽 아래만 크게 둥근 몸체를 두께만큼 밀어 내고 앞뒤 모서리를 둥글게 깎는다.
 * 앞면이 z 0에 오게 놓는다. 앞면 위의 테두리 홈과 전원 스위치 자리도 함께 둔다.
 */
export function createCase(): Group {
  const group = new Group();
  group.name = 'case';

  const outline = insetRect({ x: 0, y: 0, width: BODY.width, height: BODY.height, radii: BODY.radii }, BODY.bevel);
  const core = BODY.depth - BODY.bevel * 2;
  const geometry = new ExtrudeGeometry(roundedRectShape(outline), {
    depth: core,
    bevelEnabled: true,
    bevelThickness: BODY.bevel,
    bevelSize: BODY.bevel,
    bevelSegments: 6,
    curveSegments: 32,
  });
  const shell = new Mesh(geometry, plastic({ color: COLORS.body, finish: 'rough' }));
  shell.position.z = -(core + BODY.bevel);
  shell.castShadow = true;
  group.add(shell);

  const grooveMaterial = plastic({ color: COLORS.groove, finish: 'rough' });
  const ridge = new Mesh(new BoxGeometry(BODY.width - BODY.bevel * 2, 0.5, 0.2), grooveMaterial);
  ridge.position.set(0, toModel(0, RIDGE_Y)[1], 0.02);
  group.add(ridge);

  const switchSlot = new Mesh(new BoxGeometry(SWITCH.width, SWITCH.height, 0.2), grooveMaterial);
  const [sx, sy] = toModel(SWITCH.x + SWITCH.width / 2, SWITCH.y + SWITCH.height / 2);
  switchSlot.position.set(sx, sy, 0.02);
  group.add(switchSlot);

  return group;
}
