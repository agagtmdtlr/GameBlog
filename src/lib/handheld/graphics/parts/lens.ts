import { ExtrudeGeometry, Mesh } from 'three';
import { BEZEL, LENS } from '../../layout';
import { COLORS, type HandheldSkin } from '../skin';
import { insetRect, roundedRectShape } from '../shapes';

/**
 * 화면 렌즈: 테두리 판 전체를 덮는 얇은 반투명 아크릴. 정면에서는 아래의 액정이 거의 그대로 비치고,
 * 비스듬히 볼수록 하늘빛을 반사한다 (공용 PBR의 유리 무늬와 불투명도).
 */
export function createLens(skin: HandheldSkin): Mesh {
  const bevel = 0.15;
  const geometry = new ExtrudeGeometry(roundedRectShape(insetRect(BEZEL, LENS.inset + bevel)), {
    depth: LENS.thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const mesh = new Mesh(geometry, skin.plastic({ color: COLORS.lens, finish: 'lens' }));
  mesh.position.z = BEZEL.depth + LENS.gap + bevel;
  // 반투명이라 불투명한 파츠를 다 그린 뒤에 그린다.
  mesh.renderOrder = 1;
  mesh.name = 'lens';
  return mesh;
}
