import { Group, Mesh, ShapeGeometry } from 'three';
import { SPEAKER, toModel } from '../../layout';
import { COLORS, plastic } from '../materials';
import { stadiumShape } from '../shapes';

/** 스피커: 기운 긴 구멍 여섯. 구멍은 몸체 앞면에 붙인 짙은 알약 판이다. */
export function createSpeaker(): Group {
  const group = new Group();
  group.name = 'speaker';
  const [x, y] = toModel(SPEAKER.x, SPEAKER.y);
  group.position.set(x, y, 0.03);
  group.rotation.z = SPEAKER.angle;

  const geometry = new ShapeGeometry(stadiumShape(SPEAKER.length, SPEAKER.width), 12);
  geometry.rotateZ(Math.PI / 2);
  const material = plastic({ color: COLORS.slot, finish: 'rough' });
  const pitch = SPEAKER.width + SPEAKER.gap;
  for (let i = 0; i < SPEAKER.count; i++) {
    const slot = new Mesh(geometry, material);
    slot.position.x = (i - (SPEAKER.count - 1) / 2) * pitch;
    group.add(slot);
  }
  return group;
}
