import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { TITLE, toModel } from '../../layout';
import { DUSK } from '../duskRoom';

/** 상표 자리에 붙인 오림 글자 제목 스티커 */
export function createTitlePlate(canvas: HTMLCanvasElement): Mesh {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const width = (TITLE.height * canvas.width) / Math.max(1, canvas.height);
  const mesh = new Mesh(
    new PlaneGeometry(width, TITLE.height),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, color: DUSK.unlitTint }),
  );
  const [x, y] = toModel(TITLE.x + width / 2, TITLE.y + TITLE.height / 2);
  mesh.position.set(x, y, 0.06);
  mesh.name = 'title';
  return mesh;
}
