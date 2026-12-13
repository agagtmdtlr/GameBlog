import { CanvasTexture, Color, ExtrudeGeometry, Group, Mesh, Shape, ShapeGeometry, SRGBColorSpace, type ShaderMaterial } from 'three';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { SUN_SHADOW } from './sunShadow';

/**
 * 키보드 밑에 깐 긴 천 장패드 (2026-12-11 사용자 요청). 윗면에 일러스트 사진(리소스 `handheld/desk-mat`)을 인쇄한 모습이고,
 * 사진은 남의 저작물이라 `src/content/home/credits.ts`에 저작권 표시를 둔다. 원본 아래 띠의 상표 글자는 지운 그림을 쓴다.
 * 둥근 모서리 판(옆면은 짙은 고무)에 인쇄면을 얹고, 가장자리는 짙은 박음질 띠로 두른다. 불러오기 전과 못 불러왔을 때는 짙은 빨강 천이다.
 *
 * 자리: 그룹 원점은 장패드 가운데 바닥, x는 오른쪽, y는 뒤, z는 위다. 키보드가 장패드 위에 있으면 두께만큼 들려 놓인다 (`deskObjects.ts`).
 */
export const DESK_MAT = {
  /** 크기 (월드 1 = 9cm): 약 77 × 39cm, 그림 비율(2048 × 1038)과 같다 */
  width: 8.6,
  depth: 8.6 * (1038 / 2048),
  /** 두께 (약 3mm) */
  thickness: 0.033,
  /** 모서리 반지름 */
  radius: 0.12,
  /** 박음질 띠 굵기 (그림 픽셀) */
  rim: 14,
  /** 천의 거칠기 */
  roughness: 0.85,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (키보드의 `roomBoost`와 같은 꾀) */
  roomBoost: 2.4,
  /** 인쇄면 바탕색 배수: 저녁 방의 남색 빛만으로는 빨강·하늘색 그림이 검게 묻혀, 그림 밝기를 이만큼 곱한다 */
  printGain: 6,
  /** 옆면 고무 색, 불러오기 전 천 색, 박음질 색 (sRGB) */
  colors: { side: 0x1b1a1d, cloth: 0x7a1a17, rim: '#18171a' },
} as const;

const CANVAS = { width: 2048, height: 1038 } as const;

/** 둥근 모서리 직사각형 (가운데 원점) */
function roundedRect(width: number, depth: number, radius: number): Shape {
  const x = width / 2;
  const y = depth / 2;
  const r = radius;
  const shape = new Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

/** 인쇄면 캔버스: 천 바탕에 박음질 띠 (사진은 불러온 뒤 `paintPrint`가 칠한다) */
function drawBlank(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = `#${new Color(DESK_MAT.colors.cloth).getHexString()}`;
  g.fillRect(0, 0, canvas.width, canvas.height);
  drawRim(g);
  return canvas;
}

function drawRim(g: CanvasRenderingContext2D): void {
  g.strokeStyle = DESK_MAT.colors.rim;
  g.lineWidth = DESK_MAT.rim * 2;
  g.strokeRect(0, 0, CANVAS.width, CANVAS.height);
}

/** 사진을 인쇄면에 꽉 채워 칠한다. R2는 다른 출처라 `crossOrigin`이 있어야 캔버스에 그릴 수 있다 (docs/rules.md "리소스") */
function paintPrint(texture: CanvasTexture): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = assetUrl('handheld/desk-mat');
  return image
    .decode()
    .then(() => {
      const g = (texture.image as HTMLCanvasElement).getContext('2d')!;
      g.drawImage(image, 0, 0, CANVAS.width, CANVAS.height);
      drawRim(g);
      texture.needsUpdate = true;
    })
    .catch((error: unknown) => {
      console.warn('장패드 그림을 불러오지 못했다', error);
    });
}

export interface DeskMat {
  readonly group: Group;
  /** 그림을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 재질 슬롯: 인쇄면 (그림은 그대로) */
  readonly slots: DeskSlots;
}

/** 공유 방 빛 세기에 `roomBoost`를 곱한 값 (맵을 나중에 넣어도 따라간다) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * DESK_MAT.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(options: { color?: number; gain?: number; map?: CanvasTexture; roughness: number; surface: number }): ShaderMaterial {
  const c = new Color(options.color ?? 0xffffff).multiplyScalar(options.gain ?? 1);
  return createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    roughness: options.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: options.surface,
    metersPerUnit: 0.09,
    map: options.map,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/** 책상 위 장패드: 고무 판과 인쇄면. 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다 */
export function createDeskMat(): DeskMat {
  const group = new Group();
  group.name = 'desk-mat';
  const { width, depth, thickness, radius } = DESK_MAT;
  const outline = roundedRect(width, depth, radius);

  // 옆면 고무: 윗면 바로 아래까지
  const body = new Mesh(
    new ExtrudeGeometry(outline, { depth: thickness - 0.002, bevelEnabled: false, curveSegments: 6 }),
    material({ color: DESK_MAT.colors.side, roughness: 0.7, surface: SURFACE_KINDS.plastic }),
  );
  group.add(body);

  // 인쇄면: 모양 좌표를 0~1 UV로 바꾼다
  const top = new ShapeGeometry(outline, 6);
  const position = top.attributes.position;
  const uv = top.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / depth + 0.5);
  uv.needsUpdate = true;
  const texture = new CanvasTexture(drawBlank());
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const loaded = paintPrint(texture);
  const print = new Mesh(top, material({ map: texture, gain: DESK_MAT.printGain, roughness: DESK_MAT.roughness, surface: SURFACE_KINDS.fabric }));
  print.position.z = thickness;
  group.add(print);

  return { group, loaded, slots: { deskMatPrint: deskSlot('deskMatPrint', print.material) } };
}
