import { Mesh, PlaneGeometry } from 'three';
import { TITLE, toModel } from '../../layout';
import type { HandheldSkin } from '../skin';

/** 상표 자리에 붙인 오림 글자 제목 스티커 */
export function createTitlePlate(skin: HandheldSkin, canvas: HTMLCanvasElement): Mesh {
  const width = (TITLE.height * canvas.width) / Math.max(1, canvas.height);
  const mesh = new Mesh(new PlaneGeometry(width, TITLE.height), skin.picture(canvas, true).material);
  const [x, y] = toModel(TITLE.x + width / 2, TITLE.y + TITLE.height / 2);
  mesh.position.set(x, y, 0.06);
  mesh.name = 'title';
  return mesh;
}
