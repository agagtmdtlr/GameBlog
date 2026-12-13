import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, SRGBColorSpace, type ShaderMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { MONITOR } from './deskMonitor';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 모니터 곁에 세운 컴퓨터 스피커 (2026-12-11 사용자 요청). 90년대 멀티미디어 스피커 꼴로, CRT 모니터와 같은 회백색 플라스틱 상자 앞면
 * 위쪽에 짙은 타공 그릴(뒤에 비치는 울림판 둘레)이 있고, 아래 띠에 음량 손잡이와 초록 전원 표시등이 있다. 배치 파일 `layout.json`의
 * `speakerLeft`(스탠드 달력 뒤)·`speakerRight` 두 개가 같은 종류(`speaker`)이고 편집기 오브젝트 모드에서 옮긴다. 상표·로고는 넣지 않는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 스피커 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤, z는 위다 (앞면이 −y).
 */
export const SPEAKER = {
  /** 몸체 크기: 너비 10cm, 깊이 12cm, 높이 20cm */
  width: 1.1,
  depth: 1.35,
  height: 2.2,
  /** 몸체 모서리 반지름 */
  radius: 0.07,
  /** 그릴: 앞면 위쪽에서 차지하는 높이 몫, 가장자리 여백 */
  grille: { height: 0.68, margin: 0.09 },
  /** sRGB 색: 그릴, 음량 손잡이, 아래 받침 고무 */
  colors: { grille: 0x1c1b1e, knob: 0x2a2826, foot: 0x141313 },
  /** 전원 표시등 색 (sRGB) */
  led: 0x5dff6a,
  /** 그릴 구멍 결의 세기 (공용 PBR `mapBump`) */
  grilleBump: 0.6,
} as const;

/** 공유 방 빛 세기에 모니터와 같은 배율을 곱한 값 (회백색이 남색 그늘에 묻히지 않게, 모니터 케이스와 같은 밝기로 보이게) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MONITOR.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(options: { color?: readonly [number, number, number]; srgb?: number; surface: number; roughness: number; emissive?: readonly [number, number, number]; map?: CanvasTexture; bump?: number }): ShaderMaterial {
  return createPbrMaterial({
    baseColor: options.color ? [...options.color] : options.srgb !== undefined ? srgbToLinear(options.srgb) : [0.5, 0.5, 0.5],
    emissive: options.emissive ? [...options.emissive] : [0, 0, 0],
    roughness: options.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: options.surface,
    metersPerUnit: 0.09,
    map: options.map ?? null,
    mapBump: options.bump ?? 0,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

function srgbToLinear(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

/**
 * 그릴 그림: 흰 바탕에 엇갈린 줄의 둥근 구멍(어둡게)을 촘촘히 뚫고, 가운데 울림판 둘레가 구멍 너머로 옅게 비친다.
 * 바탕색에 곱하고 밝기 차로 결(`mapBump`)도 만든다.
 */
function drawGrille(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  const pitch = width / 22;
  const hole = pitch * 0.3;
  ctx.fillStyle = '#3a3a3a';
  for (let row = 0, y = pitch / 2; y < height; row++, y += pitch * 0.87) {
    for (let x = pitch / 2 + (row % 2) * (pitch / 2); x < width; x += pitch) {
      ctx.beginPath();
      ctx.arc(x, y, hole, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 울림판 둘레: 구멍 너머로 고리 두 개가 옅게 비친다 (위에 큰 우퍼, 아래 작은 트위터).
  ctx.globalCompositeOperation = 'multiply';
  const ring = (cx: number, cy: number, r: number) => {
    const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.75, 'rgba(150,150,150,1)');
    g.addColorStop(0.9, 'rgba(110,110,110,1)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ring(width / 2, height * 0.6, width * 0.38);
  ring(width / 2, height * 0.16, width * 0.13);
  return canvas;
}

export interface DeskSpeaker {
  readonly group: Group;
}

/** 컴퓨터 스피커 하나. 자리는 부르는 쪽이 정한다 (`placeOnDesk`). */
export function createDeskSpeaker(): DeskSpeaker {
  const { width, depth, height, radius, grille, colors } = SPEAKER;
  const group = new Group();
  group.name = 'speaker';

  // 몸체: 모니터 케이스와 같은 회백색 플라스틱
  const caseMaterial = material({ color: MONITOR.caseColor, emissive: MONITOR.caseFill, surface: SURFACE_KINDS.plastic, roughness: MONITOR.roughness });
  const foot = 0.03;
  const body = new Mesh(new RoundedBoxGeometry(width, depth, height - foot, 4, radius), caseMaterial);
  body.position.set(0, depth / 2, foot + (height - foot) / 2);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 바닥 고무 받침: 몸체가 책상에서 조금 떠 있다
  const feet = new Mesh(new RoundedBoxGeometry(width * 0.86, depth * 0.86, foot + 0.01, 2, 0.008), material({ srgb: colors.foot, surface: -1, roughness: 0.9 }));
  feet.position.set(0, depth / 2, (foot + 0.01) / 2);
  group.add(feet);

  // 그릴: 앞면 위쪽에 조금 튀어나온 짙은 타공 판
  const grilleWidth = width - grille.margin * 2;
  const grilleHeight = (height - foot) * grille.height;
  const texture = new CanvasTexture(drawGrille(512, Math.round((512 * grilleHeight) / grilleWidth)));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const grilleMesh = new Mesh(
    new RoundedBoxGeometry(grilleWidth, 0.04, grilleHeight, 3, 0.015),
    material({ srgb: colors.grille, surface: -1, roughness: 0.8, map: texture, bump: SPEAKER.grilleBump }),
  );
  const grilleTop = height - grille.margin;
  grilleMesh.position.set(0, -0.005, grilleTop - grilleHeight / 2);
  group.add(grilleMesh);

  // 아래 띠: 음량 손잡이(오른쪽)와 초록 전원 표시등(왼쪽)
  const bandZ = foot + (grilleTop - grilleHeight - foot) / 2;
  const knob = new Mesh(new CylinderGeometry(0.11, 0.12, 0.07, 24), material({ srgb: colors.knob, surface: SURFACE_KINDS.plastic, roughness: 0.55 }));
  knob.position.set(width * 0.22, -0.03, bandZ);
  knob.castShadow = true;
  group.add(knob);
  const knobMark = new Mesh(new RoundedBoxGeometry(0.018, 0.01, 0.08, 1, 0.004), new MeshBasicMaterial({ color: 0xd8d2c4 }));
  knobMark.position.set(width * 0.22 - 0.03, -0.067, bandZ + 0.04);
  knobMark.rotation.y = 0.6;
  group.add(knobMark);
  const led = new Mesh(new SphereGeometry(0.025, 12, 8), new MeshBasicMaterial({ color: SPEAKER.led, toneMapped: false }));
  led.position.set(-width * 0.25, -0.005, bandZ);
  group.add(led);

  return { group };
}
