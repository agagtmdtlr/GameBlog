import { Group, Mesh, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DPAD, toModel } from '../../layout';
import { COLORS, type HandheldSkin } from '../skin';

/**
 * 십자 버튼: 몸체의 둥근 접시 속 십자 구멍(`sockets.ts`)에서 세로·가로 막대 둘을 겹쳐 세운다.
 * 막대 묶음(`pivot`)은 앞면 가운데를 축으로 누른 팔 쪽으로 기운다.
 * 막대는 앞면 아래 5까지 내려가 구멍 틈으로 막대 밑이 보이지 않는다 (팔 끝이 기울어 내려가도 구멍 밑바닥 위다).
 */
export function createDpad(skin: HandheldSkin): { group: Group; pivot: Group; hitMeshes: Mesh[] } {
  const group = new Group();
  group.name = 'dpad';
  const [x, y] = toModel(DPAD.x, DPAD.y);
  group.position.set(x, y, 0);

  const pivot = new Group();
  const material = skin.plastic({ color: COLORS.dpad, finish: 'glossy' });
  const height = DPAD.lift + 5;
  const vertical = new Mesh(new RoundedBoxGeometry(DPAD.arm, DPAD.span, height, 4, 1.2), material);
  const horizontal = new Mesh(new RoundedBoxGeometry(DPAD.span, DPAD.arm, height, 4, 1.2), material);
  for (const bar of [vertical, horizontal]) {
    bar.position.z = DPAD.lift - height / 2;
    bar.castShadow = true;
    pivot.add(bar);
  }
  const dimple = new Mesh(new SphereGeometry(2.6, 24, 12), skin.plastic({ color: COLORS.dimple, finish: 'glossy' }));
  dimple.scale.z = 0.12;
  dimple.position.z = DPAD.lift;
  pivot.add(dimple);
  group.add(pivot);

  return { group, pivot, hitMeshes: [vertical, horizontal] };
}
