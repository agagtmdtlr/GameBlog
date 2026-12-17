import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Path, Shape, ShapeGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dedupe, handheldSockets, type Point, type Socket } from '../../sockets';
import { COLORS, type HandheldSkin } from '../skin';

/** 윤곽을 three.js 경로로 (같은 점이 이어지면 하나로) */
export function socketPath(points: readonly Point[], into: Path = new Path()): Path {
  into.setFromPoints(dedupe(points).map(([x, y]) => new Vector2(x, y)));
  return into;
}

/** 윤곽 `outer` 안에 `holes`를 뚫은 평평한 면을 높이 `z`에 둔다 (앞을 본다). */
function flat(outer: readonly Point[], holes: readonly (readonly Point[])[], z: number): BufferGeometry {
  const shape = socketPath(outer, new Shape()) as Shape;
  for (const hole of holes) shape.holes.push(socketPath(hole));
  return new ShapeGeometry(shape).translate(0, 0, z);
}

/**
 * 같은 점 수의 두 윤곽(위 `top`은 높이 `zTop`, 아래 `bottom`은 `zBottom`)을 잇는 띠. 면은 윤곽 안쪽(구멍 속)을 본다.
 * 윤곽은 시계 반대 방향이어야 한다. 점을 공유하므로 둘레를 따라 매끄럽게 비치고, 두 번 넣은 모서리 점에서만 꺾인다.
 */
function band(top: readonly Point[], bottom: readonly Point[], zTop: number, zBottom: number): BufferGeometry {
  const n = top.length;
  const positions: number[] = [];
  for (const [x, y] of top) positions.push(x, y, zTop);
  for (const [x, y] of bottom) positions.push(x, y, zBottom);
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(i, j, n + j, i, n + j, n + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Array(n * 4).fill(0), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 구멍 하나의 안쪽 면들: 입술·접시 바닥(밝은 홈 색), 구멍 벽, 밑바닥 */
function socketParts(socket: Socket): { dish: BufferGeometry[]; wall: BufferGeometry; bottom: BufferGeometry } {
  const dish: BufferGeometry[] = [];
  let wallTop = 0;
  if (socket.floor) {
    dish.push(band(socket.rim, socket.floor, 0, -socket.dish));
    dish.push(flat(socket.floor, [socket.hole], -socket.dish));
    wallTop = -socket.dish;
  }
  return {
    dish,
    wall: band(socket.hole, socket.hole, wallTop, -socket.depth),
    bottom: flat(socket.hole, [], -socket.depth),
  };
}

/**
 * 게임기 앞면의 구멍 속 (2026-12-06): 버튼 둘레의 얕은 접시와 좁은 틈, 스피커 긴 구멍.
 * 앞면 뚜껑은 케이스(`caseShell.ts`)가 같은 `rim` 윤곽으로 뚫는다. 재질마다 하나로 합쳐 그린다.
 */
export function createSockets(skin: HandheldSkin): Group {
  const group = new Group();
  group.name = 'sockets';
  const parts = handheldSockets().map(socketParts);

  const dish = new Mesh(mergeGeometries(parts.flatMap((p) => p.dish)), skin.plastic({ color: COLORS.well, finish: 'rough' }));
  const wall = new Mesh(mergeGeometries(parts.map((p) => p.wall)), skin.plastic({ color: COLORS.well, finish: 'rough' }));
  const bottom = new Mesh(mergeGeometries(parts.map((p) => p.bottom)), skin.plastic({ color: COLORS.slot, finish: 'rough' }));
  dish.castShadow = true;
  wall.castShadow = true;
  group.add(dish, wall, bottom);
  return group;
}
