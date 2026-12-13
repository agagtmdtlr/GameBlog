import {
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { wear } from './wear';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 키보드 앞에 놓인 커피 머그잔과 그 위로 오르는 김 (2026-12-13 사용자 요청: 커피를 채운 머그잔을 키보드 앞에, 김이 올라오는 효과).
 * 겨자색 유약(제목 카드 글자와 같은 계열) 바깥, 크림색 입술·안쪽의 두꺼운 도자기 머그에 블랙커피가 거의 차 있다. 손잡이는 둥근 D자.
 * 앞쪽 옆면에 크림색으로 "ai slop" 문구가 찍혀 있다 (2026-12-13 사용자 요청).
 * 리소스 없음, 상표 없음.
 *
 * 김은 판 한 장(그리기 호출 하나)이다: 책상 면 법선을 축으로 늘 카메라 쪽을 보게 돌고(원통 빌보드), 셰이더가 시간으로 흐르는 노이즈를
 * 가늘게 늘여 위로 흘려 보낸다. 높이에 따라 퍼지고 흔들리다 사라진다. 깊이를 쓰지 않아 SSAO·빛줄기 깊이에 들지 않는다.
 * 움직임 줄이기를 켜면 멈춘 한 장면으로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 머그 바닥 가운데, x 오른쪽(손잡이 쪽), y 뒤, z 위.
 */
export const MUG = {
  /** 바깥 반지름 (지름 약 8cm), 높이 (약 9.5cm), 벽·바닥 두께 */
  radius: 0.44,
  height: 1.05,
  wall: 0.045,
  base: 0.1,
  /** 커피 높이 (머그 높이에 대한 몫) */
  fill: 0.86,
  /** 손잡이: 고리 반지름, 굵기, 납작한 몫(옆에서 본 두께 / 굵기), 고리 가운데 높이 */
  handle: { radius: 0.27, tube: 0.07, flatten: 0.6, z: 0.55 },
  /**
   * 옆면 문구 (2026-12-13 사용자 요청: 머그 벽에 "ai slop"이라는 유머 문구가 새겨져 있게). 유약 위에 크림색 글자로 찍는다.
   * `u`는 둘레 자리(0이 돌림 0일 때 앞(−y), 0.25가 손잡이 쪽), `z`는 글자 가운데 높이(머그 높이에 대한 몫), `size`는 글자 높이(px, 유약 그림 기준).
   */
  print: { text: 'ai slop', u: 0.03, z: 0.5, size: 92 },
  /** sRGB 색: 바깥 유약, 입술·안쪽, 커피 가운데·가장자리 */
  colors: { glaze: 0xd6a03c, inside: 0xf0e7d3, coffee: 0x2b170c, coffeeEdge: 0x6a4223 },
  /** 유약 거칠기 (반들반들), 커피 거칠기 */
  roughness: 0.22,
  coffeeRoughness: 0.08,
  /** 방 빛(환경 맵)을 더 받는 배율. 키보드 앞은 창 빛줄기 밖이라 키보드(`roomBoost` 1.9)와 같은 꾀를 쓴다 */
  roomBoost: 1.9,
  /**
   * 김: 판 너비·높이(커피 면에서 위로, 약 8 × 19cm), 색(sRGB, 노을빛이 도는 흰색), 가장 짙은 불투명도,
   * 오르는 빠르기(그림 높이/초), 옆으로 흔들리는 폭(월드).
   */
  steam: { width: 0.9, height: 2.1, color: [0.95, 0.89, 0.82] as const, opacity: 0.32, rise: 0.22, sway: 0.16 },
} as const;

export interface DeskMug {
  readonly group: Group;
  /** 김 판 (배치 앱은 숨긴다) */
  readonly steam: Mesh;
}

/** 공유 방 빛 세기에 `roomBoost`를 곱한 값 (맵을 나중에 넣어도 따라간다) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MUG.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(options: { color?: number; map?: CanvasTexture; roughness: number }) {
  const c = new Color(options.color ?? 0xffffff);
  return createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    roughness: options.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: wear('ceramic'),
    metersPerUnit: 0.09,
    map: options.map ?? null,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/**
 * 유약 그림의 크기와 줄. 바깥 벽은 높이를 아래(v 0)부터 `GLAZE.outerTop`까지 펴 깔고, 입술 위쪽과 안쪽은 맨 위 크림색 띠(`GLAZE.inside`)를 쓴다.
 * 가로는 머그 둘레 한 바퀴다 (LatheGeometry의 u). 1px이 가로·세로로 거의 같은 길이가 되게 정했다 (둘레 약 25cm, 높이 약 12cm).
 */
export const GLAZE = { width: 1024, height: 512, outerTop: 0.8, inside: 0.93, creamFrom: 0.86 } as const;

/** 몸통 윤곽 점의 유약 그림 v: 바깥은 높이에 따라, 입술 위쪽·안쪽은 크림색 띠 */
export function glazeV(z: number, inside: boolean): number {
  return inside ? GLAZE.inside : (GLAZE.outerTop * Math.min(Math.max(z, 0), MUG.height)) / MUG.height;
}

/** 유약 그림: 겨자색 바탕에 옆면 문구를 크림색으로 찍고, 맨 위 띠는 입술·안쪽 크림색이다 */
function glazeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = GLAZE.width;
  canvas.height = GLAZE.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = hex(MUG.colors.glaze);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = hex(MUG.colors.inside);
    ctx.fillRect(0, 0, W, H * (1 - GLAZE.creamFrom));
    // 옆면 문구: 둘레 이음매(u 0 = 1)에 걸칠 수 있어 한 바퀴 옆에도 한 번 더 찍는다
    const { text, u, z, size } = MUG.print;
    ctx.font = `800 ${size}px "Arial Rounded MT Bold", "Trebuchet MS", "Helvetica Neue", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hex(MUG.colors.inside);
    const y = H * (1 - glazeV(MUG.height * z, false));
    for (const x of [u * W - W, u * W, u * W + W]) ctx.fillText(text, x, y);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 커피 면 그림: 가운데 짙은 블랙커피, 벽에 닿는 가장자리가 조금 밝은 갈색 고리 */
function coffeeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, hex(MUG.colors.coffee));
    g.addColorStop(0.78, hex(MUG.colors.coffee));
    g.addColorStop(0.95, hex(MUG.colors.coffeeEdge));
    g.addColorStop(1, hex(MUG.colors.coffeeEdge));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * 두꺼운 머그의 옆 윤곽 (반지름, 높이)과 점마다의 바깥(0)·안쪽(1) 표시. 바깥 바닥 가운데에서 바닥 굽, 바깥 벽, 둥근 입술을 넘어
 * 안 벽을 내려와 안 바닥 가운데까지. 이 차례로 돌리면 면이 바깥을 본다.
 */
export function mugProfile(): { points: Vector2[]; inside: number[] } {
  const { radius: r, height: h, wall, base } = MUG;
  const points: Vector2[] = [];
  const inside: number[] = [];
  const add = (x: number, z: number, isInside: boolean) => {
    points.push(new Vector2(x, z));
    inside.push(isInside ? 1 : 0);
  };
  // 바닥 굽: 가운데가 살짝 들린 고리 굽
  add(0, 0.012, false);
  add(r - 0.1, 0.012, false);
  add(r - 0.07, 0, false);
  add(r - 0.03, 0, false);
  add(r - 0.008, 0.012, false);
  add(r, 0.04, false);
  // 바깥 벽: 아래가 아주 조금 좁은 곧은 벽
  for (let i = 1; i <= 8; i++) {
    const z = 0.04 + ((h - wall / 2 - 0.04) * i) / 8;
    add(outer(z), z, false);
  }
  // 둥근 입술 (바깥 → 안, 위 반은 크림색)
  const top = h - wall / 2;
  const rim = outer(top) - wall / 2;
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    add(rim + (Math.cos(a) * wall) / 2, top + (Math.sin(a) * wall) / 2, i >= 3);
  }
  // 안 벽을 내려와 두꺼운 바닥 위까지, 안 바닥 가장자리는 둥글다
  for (let i = 0; i <= 8; i++) {
    const z = top - ((top - base - 0.04) * i) / 8;
    add(outer(z) - wall, z, true);
  }
  add(outer(base) - wall - 0.02, base + 0.006, true);
  add(outer(base) - wall - 0.05, base, true);
  add(0, base, true);
  return { points, inside };
}

/** 바깥 반지름 (바닥에서 `z` 높이): 바닥이 3% 좁다 */
function outer(z: number): number {
  return MUG.radius * (0.97 + (0.03 * Math.min(z, MUG.height)) / MUG.height);
}

/** 몸통(돌린 윤곽)과 손잡이를 한 지오메트리로. uv u는 둘레, v는 유약 그림의 높이(`glazeV`)다. 손잡이는 문구 없는 뒤쪽 유약을 쓴다 */
export function mugBodyGeometry(): BufferGeometry {
  const { points, inside } = mugProfile();
  const body = new LatheGeometry(points, 56);
  const uv = body.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const j = i % points.length;
    uv.setY(i, glazeV(points[j].y, inside[j] === 1));
  }
  // 돌림 축(y)을 z로 세운다
  body.rotateX(Math.PI / 2);

  // 손잡이: 바깥 벽에 붙는 반쯤 넘는 고리를 x·z 면에 세우고 옆(y)으로 납작하게
  const { radius, tube, flatten, z } = MUG.handle;
  const handle = new TorusGeometry(radius, tube, 10, 28, Math.PI * 1.15);
  handle.rotateZ(-Math.PI * 0.575);
  handle.scale(1, 1, flatten);
  handle.rotateX(Math.PI / 2);
  handle.translate(MUG.radius - 0.02, 0, z);
  const handleUv = handle.attributes.uv;
  for (let i = 0; i < handleUv.count; i++) handleUv.setXY(i, 0.5, 0.1);

  const merged = mergeGeometries([body, handle]);
  body.dispose();
  handle.dispose();
  return merged;
}

const steamVertex = /* glsl */ `
uniform float uTime;
uniform float uSway;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 p = position;
  float h = uv.y;
  // 위로 갈수록 크게, 느린 흔들림 둘을 겹쳐 옆·앞뒤로 휜다
  float bend = h * h;
  p.x += (sin(uTime * 0.55 + h * 3.0) * 0.6 + sin(uTime * 1.13 + h * 6.5) * 0.3) * uSway * bend;
  p.y += cos(uTime * 0.47 + h * 4.0) * uSway * 0.5 * bend;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const steamFragment = /* glsl */ `
uniform float uTime;
uniform float uRise;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  float h = vUv.y;
  float t = uTime * uRise;
  // 줄기 가운데가 천천히 굽이친다 (위로 갈수록 크게)
  float x = vUv.x - 0.5 - (noise(vec2(h * 2.0 - t * 1.5, 3.1)) - 0.5) * 0.45 * h;
  // 커피 면에서는 가늘고 위로 퍼진다
  float width = mix(0.1, 0.42, smoothstep(0.0, 0.75, h));
  float column = 1.0 - smoothstep(width * 0.35, width, abs(x));
  // 세로로 늘인 노이즈가 위로 흐르며 가는 김 가닥이 된다
  float n = fbm(vec2(x * 4.0, h * 2.2 - t * 2.0));
  float wisps = smoothstep(0.43, 0.78, n);
  float fade = smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.4, 1.0, h));
  float alpha = wisps * column * fade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

/** 움직임 줄이기면 김은 멈춘 한 장면이다 */
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 커피 김 판: 원점은 판 아래 가운데(커피 면), 높이 방향이 z다. 그릴 때마다 시간을 넣고 카메라 쪽으로 돈다 */
function createSteam(): Mesh {
  const { width, height, color, opacity, rise, sway } = MUG.steam;
  const geometry = new PlaneGeometry(width, height, 6, 40);
  // 판을 x·z 면에 세우고(앞이 −y) 아래 끝을 원점에 둔다
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, height / 2);
  const material = new ShaderMaterial({
    vertexShader: steamVertex,
    fragmentShader: steamFragment,
    uniforms: {
      uTime: { value: 0 },
      uRise: { value: rise },
      uSway: { value: sway },
      uColor: { value: [...color] },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const steam = new Mesh(geometry, material);
  steam.name = 'mug-steam';
  steam.frustumCulled = false;
  // 머그·커피를 그린 뒤 반투명으로 얹는다
  steam.renderOrder = 2;
  // 김은 누르기·레이캐스트·편집기 고르기(픽셀 고르기, 고르기 상자)에 걸리지 않는다: 머그 뒤 키보드를 그대로 고른다
  steam.raycast = () => {};
  steam.userData.pickable = false;
  // 배치 앱은 단색으로 칠하지 않고 숨긴다 (`objects.ts`)
  steam.userData.layoutHidden = true;
  const still = reduceMotion();
  const toCamera = new Vector3();
  steam.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.uTime.value = still ? 7 : performance.now() / 1000;
    // 원통 빌보드: 부모(머그) 좌표에서 카메라 쪽 방향으로 판 앞(−y)을 돌린다
    const parent = steam.parent;
    if (!parent) return;
    parent.worldToLocal(camera.getWorldPosition(toCamera));
    steam.rotation.z = Math.atan2(toCamera.y - steam.position.y, toCamera.x - steam.position.x) + Math.PI / 2;
    steam.updateMatrixWorld();
  };
  return steam;
}

/** 커피 머그잔과 김. 원점은 머그 바닥 가운데, z 위다. 부르는 쪽이 책상 위 자리에 놓는다. */
export function createDeskMug(): DeskMug {
  const group = new Group();
  group.name = 'mug';

  const body = new Mesh(mugBodyGeometry(), material({ map: glazeTexture(), roughness: MUG.roughness }));
  body.castShadow = true;
  group.add(body);

  const level = MUG.height * MUG.fill;
  const coffeeRadius = outer(level) - MUG.wall - 0.004;
  const coffee = new Mesh(new CircleGeometry(coffeeRadius, 48), material({ map: coffeeTexture(), roughness: MUG.coffeeRoughness }));
  coffee.position.z = level;
  group.add(coffee);

  const steam = createSteam();
  steam.position.z = level;
  group.add(steam);
  return { group, steam };
}
