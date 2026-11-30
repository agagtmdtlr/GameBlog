import { CanvasTexture, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { BEZEL, SCREEN, toModel } from '../../layout';
import { DUSK } from '../duskRoom';

/**
 * 액정: 테두리 창 안쪽으로 들어간 판에 액정 그림(캔버스)을 입힌다.
 * 스스로 빛나는 화면처럼 조명을 받지 않는다. 그 위를 반투명한 렌즈(`lens.ts`)가 덮는다. 캔버스를 다시 그리면 `texture.needsUpdate`를 켠다.
 */
export function createDisplay(canvas: HTMLCanvasElement): { mesh: Mesh; texture: CanvasTexture } {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  const mesh = new Mesh(new PlaneGeometry(SCREEN.width, SCREEN.height), new MeshBasicMaterial({ map: texture, toneMapped: false, color: DUSK.unlitTint }));
  const [x, y] = toModel(SCREEN.x + SCREEN.width / 2, SCREEN.y + SCREEN.height / 2);
  mesh.position.set(x, y, BEZEL.depth - SCREEN.recess);
  mesh.name = 'display';
  return { mesh, texture };
}
