import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, ShapeGeometry } from 'three';
import { BODY, RIDGE_Y, SWITCH, toModel } from '../../layout';
import { handheldSockets } from '../../sockets';
import { COLORS, type HandheldSkin } from '../skin';
import { insetRect, roundedRectShape } from '../shapes';
import { socketPath } from './sockets';

const CURVE_SEGMENTS = 32;

/** 밀어 낸 몸체에서 앞면 뚜껑(모든 점이 가장 앞 `z`에 있는 삼각형)만 뺀다. 둘레의 둥근 깎기와 옆·뒤는 그대로다. */
function withoutFrontLid(geometry: BufferGeometry, frontZ: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const keep = { position: [] as number[], normal: [] as number[], uv: [] as number[] };
  const atFront = (i: number) => Math.abs(position.getZ(i) - frontZ) < 1e-4;
  for (let i = 0; i < position.count; i += 3) {
    if (atFront(i) && atFront(i + 1) && atFront(i + 2)) continue;
    for (let k = i; k < i + 3; k++) {
      keep.position.push(position.getX(k), position.getY(k), position.getZ(k));
      keep.normal.push(normal.getX(k), normal.getY(k), normal.getZ(k));
      keep.uv.push(uv.getX(k), uv.getY(k));
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(keep.position, 3));
  out.setAttribute('normal', new Float32BufferAttribute(keep.normal, 3));
  out.setAttribute('uv', new Float32BufferAttribute(keep.uv, 2));
  return out;
}

/**
 * 케이스: 오른쪽 아래만 크게 둥근 몸체를 두께만큼 밀어 내고 앞뒤 모서리를 둥글게 깎는다.
 * 앞면이 z 0에 오게 놓는다. 그래서 두께 `depth`를 바꿔도 뒤로만 늘고 앞면 파츠는 그대로 맞는다. 앞면 위의 테두리 홈과 전원 스위치 자리도 함께 둔다.
 *
 * 앞면 뚜껑은 버튼·스피커 구멍(`sockets.ts`의 `rim`)을 뚫은 면으로 바꿔 끼운다 (2026-12-06). 몸체 밀기의 둥근 깎기(`bevel`)가
 * 구멍 가장자리까지 깎지 않게, 밀어 낸 몸체에서는 앞 뚜껑만 빼고 같은 윤곽(같은 `curveSegments`)의 뚫린 면을 그 자리에 둔다.
 * 구멍 속은 `parts/sockets.ts`가 그린다.
 */
export function createCase(skin: HandheldSkin, depth: number = BODY.depth): Group {
  const group = new Group();
  group.name = 'case';

  const outline = insetRect({ x: 0, y: 0, width: BODY.width, height: BODY.height, radii: BODY.radii }, BODY.bevel);
  const core = depth - BODY.bevel * 2;
  const solid = new ExtrudeGeometry(roundedRectShape(outline), {
    depth: core,
    bevelEnabled: true,
    bevelThickness: BODY.bevel,
    bevelSize: BODY.bevel,
    bevelSegments: 6,
    curveSegments: CURVE_SEGMENTS,
  });
  solid.computeBoundingBox();
  const frontZ = solid.boundingBox!.max.z;
  const material = skin.plastic({ color: COLORS.body, finish: 'rough' });

  const shell = new Mesh(withoutFrontLid(solid, frontZ), material);
  solid.dispose();
  shell.position.z = -frontZ;
  shell.castShadow = true;
  group.add(shell);

  const lidShape = roundedRectShape(outline);
  for (const socket of handheldSockets()) lidShape.holes.push(socketPath(socket.rim));
  const lid = new Mesh(new ShapeGeometry(lidShape, CURVE_SEGMENTS), material);
  lid.castShadow = true;
  group.add(lid);

  const grooveMaterial = skin.plastic({ color: COLORS.groove, finish: 'rough' });
  const ridge = new Mesh(new BoxGeometry(BODY.width - BODY.bevel * 2, 0.5, 0.2), grooveMaterial);
  ridge.position.set(0, toModel(0, RIDGE_Y)[1], 0.02);
  group.add(ridge);

  const switchSlot = new Mesh(new BoxGeometry(SWITCH.width, SWITCH.height, 0.2), grooveMaterial);
  const [sx, sy] = toModel(SWITCH.x + SWITCH.width / 2, SWITCH.y + SWITCH.height / 2);
  switchSlot.position.set(sx, sy, 0.02);
  group.add(switchSlot);

  return group;
}
