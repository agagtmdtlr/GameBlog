import { CanvasTexture, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector2, type ShaderMaterial } from 'three';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';

/**
 * 탁상 시계 곁에 놓인 투명한 물컵 (2026-12-03 사용자 요청). 자리는 배치 파일 `layout.json`의 `glass`이고 편집기에서 옮긴다 (2026-12-10 사용자 요청, 전에는 시계 그룹 안에 고정).
 * 위가 조금 넓은 원통 유리컵에 물이 반쯤 차 있다. 두께 있는 유리(바깥 벽·입술·안 벽·두꺼운 바닥)를 옆 윤곽 하나로 돌려 만들어,
 * 앞 벽 바깥면과 너머 벽 안쪽면이 함께 비친다. 유리·물은 공용 PBR의 유리 무늬(`glass`)로 반사는 그대로, 퍼지는 빛만 옅게 덮고
 * 비스듬히 볼수록(가장자리) 짙어져 윤곽이 보인다. 그림자는 드리우지 않고, 바닥에 옅은 접지 그늘을 깐다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 원점은 컵 바닥 가운데, z가 위다.
 */
export const GLASS = {
  /** 바깥 반지름: 바닥, 입 (지름 4.0cm → 4.7cm) */
  bottomRadius: 0.22,
  topRadius: 0.26,
  /** 높이 6.3cm */
  height: 0.7,
  /** 벽 두께, 바닥 두께 */
  wall: 0.016,
  base: 0.07,
  /** 물 높이 (컵 높이에 대한 몫) */
  fill: 0.58,
  /** 유리: 바탕색(sRGB), 불투명도, 거칠기 */
  glass: { color: 0xeef6f4, opacity: 0.07, roughness: 0.04 },
  /** 물: 바탕색(sRGB), 불투명도 */
  water: { color: 0x8fc0c8, opacity: 0.05 },
  /** 바닥 접지 그늘의 짙기 */
  contactShadow: 0.32,
} as const;

function material(color: number, opacity: number, roughness: number): ShaderMaterial {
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

/** 바깥 반지름 (바닥에서 `z` 높이) */
function outerRadius(z: number): number {
  return GLASS.bottomRadius + ((GLASS.topRadius - GLASS.bottomRadius) * z) / GLASS.height;
}

/**
 * 두께 있는 컵의 옆 윤곽 (반지름, 높이). 바깥 바닥 가운데에서 바깥 벽을 올라 둥근 입술을 넘어 안 벽을 내려와 안 바닥 가운데까지.
 * 이 차례로 돌리면 면이 몸 바깥(유리 밖)을 본다.
 */
export function glassProfile(): Vector2[] {
  const { height, wall, base } = GLASS;
  const points: Vector2[] = [];
  points.push(new Vector2(0, 0));
  // 바닥 가장자리는 살짝 둥글다.
  points.push(new Vector2(GLASS.bottomRadius - 0.012, 0));
  points.push(new Vector2(GLASS.bottomRadius - 0.002, 0.004));
  points.push(new Vector2(GLASS.bottomRadius, 0.014));
  for (let i = 1; i <= 8; i++) {
    const z = 0.014 + ((height - wall / 2 - 0.014) * i) / 8;
    points.push(new Vector2(outerRadius(z), z));
  }
  // 둥근 입술: 바깥에서 안으로 반원
  const top = height - wall / 2;
  const rim = outerRadius(top) - wall / 2;
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    points.push(new Vector2(rim + (Math.cos(a) * wall) / 2, top + (Math.sin(a) * wall) / 2));
  }
  // 안 벽을 내려와 두꺼운 바닥 위까지
  for (let i = 0; i <= 8; i++) {
    const z = top - ((top - base - 0.01) * i) / 8;
    points.push(new Vector2(outerRadius(z) - wall, z));
  }
  points.push(new Vector2(outerRadius(base) - wall - 0.01, base));
  points.push(new Vector2(0, base));
  return points;
}

/** 물: 안 벽보다 조금 작은 기둥, 위는 판판한 물낯 */
function waterProfile(): Vector2[] {
  const { base, wall, height, fill } = GLASS;
  const level = height * fill;
  const inner = (z: number) => outerRadius(z) - wall - 0.003;
  return [
    new Vector2(0, base + 0.002),
    new Vector2(inner(base) - 0.01, base + 0.002),
    new Vector2(inner(base + 0.01), base + 0.012),
    new Vector2(inner(level - 0.01), level - 0.01),
    // 벽에 붙어 살짝 오르는 물낯 가장자리
    new Vector2(inner(level), level + 0.004),
    new Vector2(inner(level) - 0.012, level),
    new Vector2(0, level),
  ];
}

/** 바닥 접지 그늘 (가운데가 짙고 둘레로 옅어지는 고리) */
function drawContactShadow(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const shade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, 'rgba(20, 8, 4, 0.55)');
  shade.addColorStop(0.62, 'rgba(20, 8, 4, 0.75)');
  shade.addColorStop(0.72, 'rgba(20, 8, 4, 0.3)');
  shade.addColorStop(1, 'rgba(20, 8, 4, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

/** 물컵. 원점은 컵 바닥 가운데, z 위다. 부르는 쪽이 책상 위 자리에 놓는다. */
export function createDeskGlass(): Group {
  const group = new Group();
  group.name = 'glass';

  // 돌림 축(y)을 z로 세운다.
  const upright = <T extends LatheGeometry>(geometry: T): T => geometry.rotateX(Math.PI / 2) as T;

  // 물을 먼저 그리고 유리를 위에 덮는다 (둘 다 깊이를 쓰지 않는 반투명).
  const water = new Mesh(upright(new LatheGeometry(waterProfile(), 48)), material(GLASS.water.color, GLASS.water.opacity, 0.02));
  water.renderOrder = 1;
  group.add(water);

  const glass = new Mesh(
    upright(new LatheGeometry(glassProfile(), 64)),
    material(GLASS.glass.color, GLASS.glass.opacity, GLASS.glass.roughness),
  );
  glass.renderOrder = 2;
  group.add(glass);

  const shadowTexture = new CanvasTexture(drawContactShadow());
  shadowTexture.colorSpace = SRGBColorSpace;
  const size = GLASS.bottomRadius * 2.6;
  const shadow = new Mesh(
    new PlaneGeometry(size, size),
    new MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: GLASS.contactShadow, depthWrite: false, toneMapped: false }),
  );
  shadow.position.z = 0.002;
  group.add(shadow);
  return group;
}
