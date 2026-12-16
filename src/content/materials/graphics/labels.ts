import { CanvasTexture, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three/webgpu';
import { texture, uv, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LABEL_SIZE, labelCenter, labelNumber, labelRowV, MATERIAL_STYLES } from '../styles';

/** 이름표 그림 한 줄의 픽셀 크기. 줄 비율은 이름표 비율(`LABEL_SIZE`)과 같다 */
const ROW_WIDTH = 1024;
const ROW_HEIGHT = Math.round((ROW_WIDTH * LABEL_SIZE.height) / LABEL_SIZE.width);
/** 글꼴: 리소스 없이 기기 글꼴. 번호는 고정폭 */
const NAME_FONT = '600 52px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const NUMBER_FONT = '500 34px ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace';
/** 글자 색 (sRGB). 이름은 옅은 흰색(블룸 문턱 바로 아래), 번호는 흐린 회색 */
const NAME_COLOR = '#d9dbe2';
const NUMBER_COLOR = '#6f7380';
/** 번호와 이름 사이 (px) */
const GAP = 22;

/** 아홉 스타일 이름표를 세로로 쌓은 그림 한 장 (줄 `i` = 스타일 `i`). 각 줄 가운데에 "번호 이름"을 쓴다 */
export function drawMaterialLabels(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ROW_WIDTH;
  canvas.height = ROW_HEIGHT * MATERIAL_STYLES.length;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.textBaseline = 'middle';
  MATERIAL_STYLES.forEach((style, i) => {
    const number = labelNumber(i);
    g.font = NUMBER_FONT;
    const numberWidth = g.measureText(number).width;
    g.font = NAME_FONT;
    const nameWidth = g.measureText(style.label).width;
    const left = (ROW_WIDTH - (numberWidth + GAP + nameWidth)) / 2;
    const y = ROW_HEIGHT * (i + 0.5);
    g.fillStyle = NUMBER_COLOR;
    g.font = NUMBER_FONT;
    g.fillText(number, left, y + 2);
    g.fillStyle = NAME_COLOR;
    g.font = NAME_FONT;
    g.fillText(style.label, left + numberWidth + GAP, y);
  });
  return canvas;
}

/** 이름표 판 아홉 장을 한 메시로 합친 모양: 판마다 자기 칸 위 자리, 그림의 자기 줄 uv */
function labelGeometry(): BufferGeometry {
  const parts = MATERIAL_STYLES.map((_, i) => {
    const plane = new PlaneGeometry(LABEL_SIZE.width, LABEL_SIZE.height);
    const [v0, v1] = labelRowV(i);
    const uvs = plane.getAttribute('uv');
    for (let k = 0; k < uvs.count; k++) uvs.setY(k, uvs.getY(k) > 0.5 ? v1 : v0);
    plane.translate(...labelCenter(i));
    return plane;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * 칸마다 몸 위에 뜬 재질 이름표 (docs/content/materials.md). 판 아홉 장이 한 메시·그림 한 장이라 그리기 호출 하나다.
 * 이름표는 칸과 함께 돌지 않고 카메라를 정면으로 본다. 빛과 상관없는 글자색 그대로 그린다.
 */
export function createMaterialLabels(): { mesh: Mesh; dispose(): void } {
  const map = new CanvasTexture(drawMaterialLabels());
  map.colorSpace = SRGBColorSpace;
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.fragmentNode = vec4(texture(map, uv()));
  const geometry = labelGeometry();
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
