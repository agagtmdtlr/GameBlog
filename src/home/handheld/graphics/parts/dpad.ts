import { CircleGeometry, Group, Mesh, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DPAD, toModel } from '../../layout';
import { COLORS, plastic } from '../materials';

/**
 * 십자 버튼: 몸체의 얕은 둥근 홈 위에 세로·가로 막대 둘을 겹쳐 세운다.
 * 막대 묶음(`pivot`)은 밑바닥 가운데를 축으로 누른 팔 쪽으로 기운다.
 */
export function createDpad(): { group: Group; pivot: Group; hitMeshes: Mesh[] } {
  const group = new Group();
  group.name = 'dpad';
  const [x, y] = toModel(DPAD.x, DPAD.y);
  group.position.set(x, y, 0);

  const well = new Mesh(new CircleGeometry(DPAD.well, 48), plastic({ color: COLORS.well, finish: 'rough' }));
  well.position.z = 0.03;
  group.add(well);

  const pivot = new Group();
  const material = plastic({ color: COLORS.dpad, finish: 'glossy' });
  const height = DPAD.lift + 2;
  const vertical = new Mesh(new RoundedBoxGeometry(DPAD.arm, DPAD.span, height, 4, 1.2), material);
  const horizontal = new Mesh(new RoundedBoxGeometry(DPAD.span, DPAD.arm, height, 4, 1.2), material);
  for (const bar of [vertical, horizontal]) {
    bar.position.z = DPAD.lift - height / 2;
    bar.castShadow = true;
    pivot.add(bar);
  }
  const dimple = new Mesh(new SphereGeometry(2.6, 24, 12), plastic({ color: COLORS.dimple, finish: 'glossy' }));
  dimple.scale.z = 0.12;
  dimple.position.z = DPAD.lift;
  pivot.add(dimple);
  group.add(pivot);

  return { group, pivot, hitMeshes: [vertical, horizontal] };
}
