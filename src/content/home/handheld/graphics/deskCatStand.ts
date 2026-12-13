import { Color, DoubleSide, ExtrudeGeometry, Group, Mesh, PlaneGeometry, Shape, SRGBColorSpace, Texture, Vector2, type ShaderMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import outlineData from './catStandOutline.json';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { SCREEN_LIGHTS } from './screenLight';
import { finish } from './studentDesk';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';
import { windowLightMask } from './windowLight';

/**
 * 주인공 CRT 모니터 위의 고양이 아크릴 스탠드 (2026-12-13 사용자 요청: 사용자가 만든 만화풍 치즈 고양이 그림을 모니터 위에,
 * "아크릴 스탠드"로). 그림 윤곽을 따라 여백을 두고 자른 투명 아크릴 판 가운데에 그림을 인쇄했고, 작은 투명 받침 홈에 꽂아 세운다.
 * 그림은 리소스 `handheld/cat-stand`(흰 배경을 오려 낸 PNG), 판 윤곽은 같은 그림에서 따서 `catStandOutline.json`에 둔다
 * (docs/content/home/crtMonitor.md "고양이 아크릴 스탠드").
 *
 * 단위: 미터로 만들고 그룹이 월드로 줄인다 (월드 1 = 9cm). 그룹 원점은 받침 바닥 가운데, x 오른쪽, y 뒤, z 위. 판 앞면은 −y(보는 쪽)를 본다.
 */
export const CAT_STAND = {
  /** 미터 → 월드 */
  scale: 1 / 0.09,
  /** 판 높이 (그림 윤곽 맨 아래 → 맨 위), 판 두께 */
  height: 0.12,
  thickness: 0.003,
  /** 받침: 너비·깊이·두께, 판이 받침 홈에 들어간 깊이 */
  base: { width: 0.075, depth: 0.034, height: 0.005 },
  slot: 0.002,
  /** 아크릴: sRGB 색, 불투명도, 거칠기 */
  acrylic: { color: 0xf2f8fa, opacity: 0.16, roughness: 0.05 },
  /** 인쇄면: 거칠기, 방 빛 배율 (저녁 방에서도 그림 색이 읽히게) */
  print: { roughness: 0.5, boost: 1.6, fill: 2.4 },
} as const;

/** 그림(uv 0~1)이 판 좌표에서 차지하는 자리 (미터): 아래 끝 높이(윤곽 맨 아래가 0이라 음수)와 크기. 판 높이를 윤곽 높이에 맞춘다 */
export function artRect(): { bottom: number; width: number; height: number } {
  const vs = outlineData.outline.map(([, v]) => v);
  const bottom = Math.min(...vs);
  const k = CAT_STAND.height / (Math.max(...vs) - bottom);
  return { bottom: -bottom * k, width: (k * outlineData.width) / outlineData.height, height: k };
}

/** 판 윤곽 (판 좌표, 미터): x 가운데 0, 윤곽 맨 아래가 y 0 */
export function plateOutline(): Vector2[] {
  const { bottom, width, height } = artRect();
  return outlineData.outline.map(([u, v]) => new Vector2((u - 0.5) * width, bottom + v * height));
}

export interface DeskCatStand {
  readonly group: Group;
  /** 그림을 다 불러왔을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
}

function acrylicMaterial(): ShaderMaterial {
  const { color, opacity, roughness } = CAT_STAND.acrylic;
  const c = new Color(color);
  return createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.glass,
    wear: wear('glass'),
    metersPerUnit: 0.09,
    opacity,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/** 고양이 아크릴 스탠드 하나. 자리는 부르는 쪽이 정한다 (책상 판 위, 모니터 몸통 윗면 높이로 들어 올린다. `deskObjects.ts`) */
export function createDeskCatStand(): DeskCatStand {
  const { thickness, base, slot } = CAT_STAND;
  const group = new Group();
  group.name = 'catStand';
  const stand = new Group();
  stand.scale.setScalar(CAT_STAND.scale);
  group.add(stand);
  const acrylic = acrylicMaterial();

  // 받침: 모서리가 둥근 납작한 투명 판
  const baseMesh = new Mesh(new RoundedBoxGeometry(base.width, base.depth, base.height, 2, 0.0015), acrylic);
  baseMesh.position.z = base.height / 2;
  stand.add(baseMesh);

  // 판: 윤곽을 두께만큼 밀어 내고 세운다 (모양 y → 위, 밀어 낸 쪽 → 앞 −y)
  const shape = new Shape(plateOutline());
  const plateGeometry = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 4 });
  plateGeometry.translate(0, 0, -thickness / 2);
  plateGeometry.rotateX(Math.PI / 2);
  const lift = base.height - slot;
  const plate = new Mesh(plateGeometry, acrylic);
  plate.position.z = lift;
  plate.renderOrder = 1;

  // 그림: 판 두께 가운데에 인쇄 (아크릴 너머로 보인다). 뒤에서도 보이게 양면
  const texture = new Texture();
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const print = finish({ roughness: CAT_STAND.print.roughness, boost: CAT_STAND.print.boost, fill: CAT_STAND.print.fill, map: texture, alphaTest: 0.5, side: DoubleSide });
  const rect = artRect();
  const artGeometry = new PlaneGeometry(rect.width, rect.height);
  artGeometry.rotateX(Math.PI / 2);
  const art = new Mesh(artGeometry, print);
  art.position.z = lift + rect.bottom + rect.height / 2;
  art.castShadow = true;
  art.visible = false;
  stand.add(art, plate);

  const loaded =
    typeof Image === 'undefined'
      ? Promise.resolve()
      : (() => {
          // R2는 다른 출처라 `crossOrigin`이 있어야 한다 (docs/rules.md "리소스")
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.src = assetUrl('handheld/cat-stand');
          return image
            .decode()
            .then(() => {
              texture.image = image;
              texture.needsUpdate = true;
              art.visible = true;
            })
            .catch((error: unknown) => console.warn('고양이 스탠드 그림을 불러오지 못했다', error));
        })();
  return { group, loaded };
}
