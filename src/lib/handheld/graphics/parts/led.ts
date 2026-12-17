import { Mesh, SphereGeometry } from 'three';
import { BEZEL, LED, toModel } from '../../layout';
import { COLORS, type HandheldSkin } from '../skin';

/** 전원 표시등: 테두리 판 위에 반쯤 묻힌 빨간 알. 스스로 빛난다. */
export function createLed(skin: HandheldSkin): Mesh {
  const mesh = new Mesh(
    new SphereGeometry(LED.radius, 24, 12),
    skin.plastic({ color: COLORS.led, finish: 'glossy', glow: { color: COLORS.led, strength: 1.6 } }),
  );
  const [x, y] = toModel(LED.x, LED.y);
  mesh.position.set(x, y, BEZEL.depth);
  // 렌즈 아래에 들어가게 납작하다.
  mesh.scale.z = 0.2;
  mesh.name = 'led';
  return mesh;
}
