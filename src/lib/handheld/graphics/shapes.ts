import { Path, Shape } from 'three';
import { BODY, type RoundedRect } from '../layout';

/** 그림 좌표의 둥근 사각형을 모델 좌표(가운데 원점, y 위) 윤곽으로 그린다. 시계 반대 방향이다. */
function traceRoundedRect(path: Path, rect: RoundedRect): void {
  const x0 = rect.x - BODY.width / 2;
  const x1 = x0 + rect.width;
  const top = BODY.height / 2 - rect.y;
  const bottom = top - rect.height;
  const limit = Math.min(rect.width, rect.height) / 2;
  const [tl, tr, br, bl] = rect.radii.map((r) => Math.max(0.01, Math.min(r, limit)));
  path.moveTo(x0 + bl, bottom);
  path.lineTo(x1 - br, bottom);
  path.absarc(x1 - br, bottom + br, br, -Math.PI / 2, 0, false);
  path.lineTo(x1, top - tr);
  path.absarc(x1 - tr, top - tr, tr, 0, Math.PI / 2, false);
  path.lineTo(x0 + tl, top);
  path.absarc(x0 + tl, top - tl, tl, Math.PI / 2, Math.PI, false);
  path.lineTo(x0, bottom + bl);
  path.absarc(x0 + bl, bottom + bl, bl, Math.PI, Math.PI * 1.5, false);
}

export function roundedRectShape(rect: RoundedRect, holes: readonly RoundedRect[] = []): Shape {
  const shape = new Shape();
  traceRoundedRect(shape, rect);
  for (const hole of holes) {
    const path = new Path();
    traceRoundedRect(path, hole);
    shape.holes.push(path);
  }
  return shape;
}

/** 모델 원점 가운데에 놓인 알약 모양 (길이 `length`는 x 방향, 굵기 `thickness`는 y 방향) */
export function stadiumShape(length: number, thickness: number): Shape {
  const r = thickness / 2;
  const half = length / 2 - r;
  const shape = new Shape();
  shape.moveTo(-half, -r);
  shape.lineTo(half, -r);
  shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-half, r);
  shape.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return shape;
}

/** 둥근 사각형을 안쪽으로 `inset`만큼 줄인다 (모서리 반지름도 함께 줄인다). */
export function insetRect(rect: RoundedRect, inset: number): RoundedRect {
  return {
    x: rect.x + inset,
    y: rect.y + inset,
    width: rect.width - inset * 2,
    height: rect.height - inset * 2,
    radii: rect.radii.map((r) => Math.max(0.5, r - inset)) as unknown as RoundedRect['radii'],
  };
}
