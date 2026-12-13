import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  Group,
  type Intersection,
  LinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { writeSrgbToTarget } from '../../../../lib/shading/post';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import type { HandheldControl } from './handheldModel';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS, SCREEN_SAMPLE, averageLinearColor } from './screenLight';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';

/**
 * 책상 위 17인치급 CRT 모니터 (2026-12-10 사용자 요청, docs/content/home/crtMonitor.md). 메인 페이지의 주인공 장치다:
 * 피사계 심도·먼지 초점이 모니터를 따라가고, 화면에 지금 콘텐츠의 미리 보기가 나온다.
 * 모델은 Blender 스크립트(`tools/blender/crtMonitor.py`)로 만든 리소스 `handheld/crt-monitor`다
 * (메시 `crt_case` 케이스·받침·버튼, `crt_screen` 볼록한 화면 유리).
 *
 * 화면(`crt_screen`)은 렌더 타깃(`screen.target`)을 그대로 입힌다. 모델의 UV는 보이는 화면 네 모서리에 0~1로 깔려 있고
 * 곡면을 따라 고르게 퍼진다. glTF는 v가 위에서 아래로 가므로 불러올 때 `v → 1 - v`로 뒤집어 렌더 타깃(아래가 v = 0)과 맞춘다.
 * 그래서 `screen.scene`을 `screen.camera`로 그리면 화면 위아래·좌우가 그대로 모니터에 나온다.
 *
 * 모델은 미터 단위, glTF y 위·앞이 +z다. 월드 1 = 9cm로 키우고 눕힌 책상 판(z 위)에 세운다. 원점은 받침 바닥 가운데.
 * 세운 뒤 그룹 좌표는 Blender 좌표와 같다 (x 오른쪽, −y 앞, z 위) — 아래 `SHAPE`의 값이 그 좌표다.
 */
export const MONITOR = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 렌더 타깃 크기 (보이는 화면 4:3) */
  targetSize: [640, 480] as const,
  /** 케이스 색 (밝은 회백색 플라스틱) */
  caseColor: [0.9, 0.86, 0.78] as const,
  /**
   * 케이스가 스스로 내는 옅은 빛 (선형). 어두운 남색 방 빛만 받으면 회백색이 짙은 파랑으로 보여, 화면에서 새어 나온 빛을
   * 받는 셈으로 중립색을 조금 더한다 (2026-12-11)
   */
  caseFill: [0.012, 0.011, 0.01] as const,
  roughness: 0.45,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (이어폰의 `roomBoost`와 같은 꾀) */
  roomBoost: 2.4,
  /** 화면 빛이 앞 책상에 번지는 자국 (2026-12-10 저녁 방): 크기(월드), 세기(화면 평균색에 곱함), 늘 있는 푸른 바탕빛 */
  glow: { width: 8, depth: 6, strength: 0.4, base: [0.03, 0.045, 0.08] as const },
  /**
   * 웹캠 화면을 띄울 때 (`showFeed`, 2026-12-13): 옛 웹캠이 어두운 방을 밝게 잡는 셈으로 곱하는 밝기, 옅게 뺀 채도,
   * 화면 알갱이 세기, 화면 빛·번짐에 쓰는 고정 평균색 (선형. 웹캠 그림은 GPU에만 있어 읽지 않는다)
   */
  feed: { gain: 1.7, desaturate: 0.2, grain: 0.035, average: [0.1, 0.085, 0.09] as const },
} as const;

/**
 * 뒤 몸통 윗면 (미터, 그룹 좌표): 앞·뒤 끝의 y, 그곳의 윗면 높이 z와 반폭. `tools/blender/crtMonitor.py`의 `back` 몸통(`TUBE_*`)과 맞춘다.
 * 위에 고양이 아크릴 스탠드(`deskCatStand.ts`)가 서고, 테스트가 스탠드 자리를 이것으로 잰다
 */
export const MONITOR_TOP = {
  front: { y: 0.116, z: 0.41, halfWidth: 0.15 },
  back: { y: 0.4, z: 0.4, halfWidth: 0.125 },
} as const;

/** 모델 모양 (미터, 그룹 좌표 = Blender 좌표). `tools/blender/crtMonitor.py`의 치수와 맞춘다 */
const SHAPE = {
  /** 보이는 화면 가운데 (유리 곡면의 가운데 쯤) */
  screenCenter: [0, -0.03, 0.289],
  /** 구도 윤곽용 꼭짓점: 앞 베젤 네 귀, 뒤 몸통 네 귀, 받침 네 귀 */
  outline: [
    ...[-1, 1].flatMap((sx) => [0.075, 0.445].map((z) => [sx * 0.2025, -0.0325, z])),
    ...[-1, 1].flatMap((sx) => [0.12, 0.34].map((z) => [sx * 0.125, 0.4, z])),
    ...[-1, 1].flatMap((sx) => [-0.035, 0.215].map((y) => [sx * 0.15, y, 0])),
  ],
  /** 아래 띠의 버튼 자리 (x 범위, z 범위) → 게임기와 같은 동작 */
  buttons: [
    { control: 'left', x: [0.01, 0.065], z: [0.097, 0.123] },
    { control: 'right', x: [0.065, 0.12], z: [0.097, 0.123] },
    { control: 'start', x: [0.142, 0.168], z: [0.099, 0.121] },
    { control: 'select', x: [-0.139, -0.078], z: [0.106, 0.114] },
  ] as { control: HandheldControl; x: [number, number]; z: [number, number] }[],
} as const;

/** 모니터 화면에 그릴 것: 이 장면을 이 카메라로 `target`에 그린다 (`render`) */
export interface MonitorScreen {
  readonly target: WebGLRenderTarget;
  /** 화면 내용 장면. 카메라는 x −0.5~0.5, y −0.375~0.375(4:3)를 본다 */
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  /** 지금 화면 그림의 평균색 (선형). 화면 빛(`screenLight.ts`)의 색이다 */
  readonly average: Color;
}

/** 화면에 띄울 미리 보기 (그림, 영상, 직접 그리는 캔버스). 없으면 빈 화면. 캔버스는 픽셀 그림이라 키울 때 번지지 않게 그린다 */
export type MonitorSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null;

export interface DeskMonitor {
  readonly group: Group;
  readonly loaded: Promise<void>;
  readonly screen: MonitorScreen;
  /** 누를 수 있는 메시 (모델을 불러온 뒤 채워진다) */
  readonly pickables: Mesh[];
  /** 그룹 좌표의 구도 윤곽 꼭짓점 (월드 단위, x y z를 이어 놓은 배열) */
  readonly outline: readonly number[];
  /** 그룹 좌표의 화면 가운데 (월드 단위) */
  readonly screenCenter: Vector3;
  /** 누른 곳이 화면이나 버튼이면 그 동작 */
  controlAt(hit: Intersection): HandheldControl | null;
  /** 화면에 띄울 미리 보기를 바꾼다. 바꿀 때 잠깐 화면이 번쩍인다 */
  show(source: MonitorSource): void;
  /** 영상·캔버스 미리 보기의 새 장면을 읽어 다시 그린다 */
  frameChanged(): void;
  /**
   * 화면에 렌더 타깃 그림(웹캠 화면, `webcamFeed.ts`)을 띄운다. 그림에는 sRGB 값이 담겨 있다. `null`이면 다시 미리 보기(`show`)로.
   * 띄운 동안 화면 빛 색은 `MONITOR.feed.average`다
   */
  showFeed(texture: Texture | null): void;
  /** 웹캠 화면의 새 장을 그렸으니 모니터 화면도 다시 그린다 */
  feedChanged(): void;
  /** 화면 내용을 렌더 타깃에 다시 그린다. 메인 장면을 그리기 전에 부른다. 바꾸는 중이라 다음 프레임도 그려야 하면 true */
  render(renderer: WebGLRenderer, seconds: number): boolean;
}

const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MONITOR.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

/** 미리 보기를 바꿀 때 번쩍이며 넘어가는 시간 (초) */
const SWITCH_SECONDS = 0.35;

/** 모니터 소품. 모델은 따로 불러와 다 오면 `loaded`가 풀린다 */
export function createDeskMonitor(): DeskMonitor {
  const group = new Group();
  group.name = 'monitor';

  const screen = createScreen();
  // 화면 재질은 장면에 들어가기 전에 만들어 sRGB 고치기를 바로 건다 (모델이 스크린 패스보다 늦게 와도 맞게).
  const glass = new MeshBasicMaterial({ map: screen.target.texture, toneMapped: false });
  writeSrgbToTarget(glass);
  // 화면 빛 번짐: 어두운 방에서 화면 앞 책상이 화면 평균색으로 옅게 밝다. 책상 위에 더하기로 겹치는 판이다 (소품이 가리면 그 뒤는 안 밝다).
  const glow = createGlow();
  group.add(glow.mesh);
  const tintGlow = () => {
    glow.setColor(screen.average);
  };
  tintGlow();
  const caseMaterial = createPbrMaterial({
    baseColor: [...MONITOR.caseColor],
    emissive: [...MONITOR.caseFill],
    roughness: MONITOR.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: wear('plasticGlossy'),
    metersPerUnit: 0.09,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });

  const pickables: Mesh[] = [];
  let screenMesh: Mesh | null = null;
  const loaded = new GLTFLoader()
    .loadAsync(assetUrl('handheld/crt-monitor'))
    .then((gltf) => {
      const model = gltf.scene;
      // glTF는 y 위다. 눕힌 책상 판은 z 위라 x 축으로 세운다 (앞 +z → 판의 −y, 보는 쪽).
      model.rotation.x = Math.PI / 2;
      model.scale.setScalar(MONITOR.scale);
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        if (child.name === 'crt_screen') {
          flipV(child);
          child.material = glass;
          screenMesh = child;
        } else {
          child.material = caseMaterial;
          child.castShadow = true;
        }
        pickables.push(child);
      });
      group.add(model);
    })
    .catch((error: unknown) => console.warn('CRT 모니터 모델을 못 불러왔다', error));

  const toGroup = new Matrix4();
  const local = new Vector3();
  let dirty = true;
  let switchStart = -1;
  return {
    group,
    loaded,
    screen,
    pickables,
    outline: SHAPE.outline.flat().map((v) => v * MONITOR.scale),
    screenCenter: new Vector3(...SHAPE.screenCenter).multiplyScalar(MONITOR.scale),
    controlAt(hit) {
      if (hit.object === screenMesh) return 'screen';
      group.updateWorldMatrix(true, false);
      local.copy(hit.point).applyMatrix4(toGroup.copy(group.matrixWorld).invert()).divideScalar(MONITOR.scale);
      if (local.y > -0.02) return null;
      const button = SHAPE.buttons.find(({ x, z }) => local.x >= x[0] && local.x <= x[1] && local.z >= z[0] && local.z <= z[1]);
      return button?.control ?? null;
    },
    show(source) {
      screen.draw(source);
      tintGlow();
      dirty = true;
      // 번쩍임은 다음 `render`에서 그 시각부터 잰다
      switchStart = Number.NaN;
    },
    frameChanged() {
      screen.redraw();
      tintGlow();
      dirty = true;
    },
    showFeed(texture) {
      screen.feed(texture);
      tintGlow();
      dirty = true;
    },
    feedChanged() {
      dirty = true;
    },
    render(renderer, seconds) {
      if (Number.isNaN(switchStart)) switchStart = seconds;
      const switching = switchStart >= 0 && seconds - switchStart < SWITCH_SECONDS;
      screen.setSwitch(switching ? (seconds - switchStart) / SWITCH_SECONDS : 1);
      if (!dirty && !switching) return false;
      dirty = switching;
      screen.setTime(seconds);
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(screen.target);
      renderer.render(screen.scene, screen.camera);
      renderer.setRenderTarget(previous);
      return switching;
    },
  };
}

/** glTF의 v(위 → 아래)를 렌더 타깃의 v(아래 → 위)로 뒤집는다 */
function flipV(mesh: Mesh): void {
  const uv = mesh.geometry.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  uv.needsUpdate = true;
}

/**
 * CRT 느낌 (2026-12-10 사용자 결정: 컬러 + CRT 느낌): 미리 보기를 컬러 그대로 깔고, 가로 주사선, 세로 RGB 무늬,
 * 가장자리 어둡게, 밝은 곳이 살짝 번지는 빛을 얹는다. 바꿀 때(`uSwitch` 0 → 1)는 화면이 가운데 가로줄로 접혔다가 번쩍이며 펴진다.
 * 렌더 타깃에는 선형 값을 쓴다 (화면 유리 재질이 sRGB로 바꿔 낸다).
 */
const CRT_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uMap;
    uniform vec2 uSize;
    uniform float uTime;
    uniform float uSwitch;
    // 웹캠 화면 (0이면 미리 보기): 그림이 sRGB 값이라 선형으로 풀고, 밝기·채도·알갱이를 얹는다
    uniform float uFeed;
    uniform vec3 uFeedLook;
    varying vec2 vUv;
    vec3 sampleMap(vec2 uv) {
      vec3 c = texture2D(uMap, uv).rgb;
      if (uFeed < 0.5) return c;
      c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
      c *= uFeedLook.x;
      return mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), uFeedLook.y);
    }
    void main() {
      vec2 uv = vUv;
      // 바꾸는 중: 위아래로 접혔다 펴진다
      float open = smoothstep(0.0, 0.6, uSwitch);
      float halfHeight = mix(0.004, 0.5, open);
      if (abs(uv.y - 0.5) > halfHeight) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      uv.y = 0.5 + (uv.y - 0.5) * 0.5 / halfHeight;
      vec2 texel = 1.0 / uSize;
      vec3 color = sampleMap(uv);
      // 번지는 빛: 둘레 네 점의 밝은 부분만 조금 더한다
      vec3 glow = sampleMap(uv + vec2(texel.x * 2.0, 0.0)) + sampleMap(uv - vec2(texel.x * 2.0, 0.0))
                + sampleMap(uv + vec2(0.0, texel.y * 2.0)) + sampleMap(uv - vec2(0.0, texel.y * 2.0));
      color += max(glow * 0.25 - 0.55, 0.0) * 0.6;
      // 웹캠 화면의 알갱이: 그림 픽셀마다, 장마다 바뀌는 옅은 잡티
      if (uFeed > 0.5) {
        vec2 cell = floor(uv * uSize) + floor(uTime * 12.0) * vec2(17.0, 31.0);
        color *= 1.0 + (fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 2.0 * uFeedLook.z;
      }
      // 주사선 (240줄)과 세로 RGB 무늬
      float line = 0.78 + 0.22 * sin(uv.y * 240.0 * 6.2831853);
      float column = mod(floor(gl_FragCoord.x), 3.0);
      vec3 mask = vec3(column == 0.0 ? 1.0 : 0.82, column == 1.0 ? 1.0 : 0.82, column == 2.0 ? 1.0 : 0.82);
      color *= line * mask * 1.15;
      // 가장자리 어둡게
      vec2 edge = vUv * (1.0 - vUv);
      color *= pow(clamp(edge.x * edge.y * 18.0, 0.0, 1.0), 0.3);
      // 아주 옅은 깜빡임
      color *= 0.985 + 0.015 * sin(uTime * 60.0);
      // 볼록한 유리에 방이 비친 옅은 사선 광택과 위쪽 가장자리 반사 (2026-12-11)
      float band = dot(vUv - vec2(0.18, 0.86), normalize(vec2(1.0, -0.8)));
      color += vec3(0.55, 0.62, 0.8) * (exp(-band * band * 60.0) * 0.035 + smoothstep(0.86, 1.0, vUv.y) * 0.025);
      // 펴질 때 번쩍임
      color += vec3(0.6, 0.65, 0.7) * (1.0 - smoothstep(0.4, 1.0, uSwitch)) * step(0.001, uSwitch);
      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

interface Screen extends MonitorScreen {
  /** 지금 화면 그림의 평균색 (선형). 그림을 읽을 수 없으면 옅은 푸른빛 */
  readonly average: Color;
  draw(source: MonitorSource): void;
  /** 렌더 타깃 그림(sRGB 값)을 띄운다. `null`이면 캔버스 미리 보기로 돌아간다 */
  feed(texture: Texture | null): void;
  redraw(): void;
  setSwitch(t: number): void;
  setTime(seconds: number): void;
}

function createScreen(): Screen {
  const [width, height] = MONITOR.targetSize;
  const target = new WebGLRenderTarget(width, height, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const scene = new Scene();
  const aspect = height / width;
  const camera = new OrthographicCamera(-0.5, 0.5, aspect / 2, -aspect / 2, -1, 1);

  // 미리 보기를 4:3로 가운데를 잘라 그리는 캔버스
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  let current: MonitorSource = null;
  const average = new Color(0.3, 0.4, 0.6);
  // 평균색: 작은 캔버스로 줄여 그린 뒤 픽셀마다 선형으로 풀어 평균한다 (`screenLight.ts`).
  // 한 점으로 줄이면 브라우저가 가운데 몇 픽셀만 읽어, 가운데가 어두운 그림은 화면 빛이 거의 꺼졌다.
  const sample = document.createElement('canvas');
  sample.width = SCREEN_SAMPLE.width;
  sample.height = SCREEN_SAMPLE.height;
  const tiny = sample.getContext('2d', { willReadFrequently: true });
  const measure = () => {
    if (!tiny) return;
    tiny.drawImage(canvas, 0, 0, sample.width, sample.height);
    try {
      const [r, g, b] = averageLinearColor(tiny.getImageData(0, 0, sample.width, sample.height).data);
      average.setRGB(r, g, b, LinearSRGBColorSpace);
    } catch {
      // 다른 출처 그림이라 읽을 수 없으면 그대로 둔다.
    }
  };
  const paint = () => {
    if (!context) return;
    context.fillStyle = '#050607';
    context.fillRect(0, 0, width, height);
    const source = current;
    if (source) {
      const sw = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
      const sh = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
      if (sw && sh) {
        const scale = Math.max(width / sw, height / sh);
        const w = sw * scale;
        const h = sh * scale;
        context.imageSmoothingEnabled = !(source instanceof HTMLCanvasElement);
        context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
        context.imageSmoothingEnabled = true;
      }
    }
    texture.needsUpdate = true;
    measure();
  };
  paint();

  const material = new ShaderMaterial({
    ...CRT_SHADER,
    uniforms: {
      uMap: { value: texture },
      uSize: { value: [width, height] },
      uTime: { value: 0 },
      uSwitch: { value: 1 },
      uFeed: { value: 0 },
      uFeedLook: { value: [MONITOR.feed.gain, MONITOR.feed.desaturate, MONITOR.feed.grain] },
    },
  });
  scene.add(new Mesh(new PlaneGeometry(1, aspect), material));
  return {
    target,
    scene,
    camera,
    average,
    draw(source) {
      current = source;
      paint();
    },
    redraw: paint,
    feed(feedTexture) {
      const image = feedTexture?.image as { width?: number; height?: number } | undefined;
      material.uniforms.uMap.value = feedTexture ?? texture;
      material.uniforms.uFeed.value = feedTexture ? 1 : 0;
      material.uniforms.uSize.value = feedTexture && image?.width && image.height ? [image.width, image.height] : [width, height];
      if (feedTexture) average.setRGB(...MONITOR.feed.average, LinearSRGBColorSpace);
      else paint();
    },
    setSwitch(t) {
      material.uniforms.uSwitch.value = t;
    },
    setTime(seconds) {
      material.uniforms.uTime.value = seconds % 1000;
    },
  };
}

/** 화면 앞 책상에 번지는 빛 자국: 모니터 앞에서 밝고 멀어질수록 사라지는 판 (그룹 좌표, 책상 면 바로 위) */
function createGlow(): { mesh: Mesh; setColor(screen: Color): void } {
  const { width, depth, strength, base } = MONITOR.glow;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  if (g) {
    // 캔버스 위쪽(판의 모니터 쪽)에서 퍼지는 반타원. 판 가장자리에서 완전히 0이 되게 반지름을 판 안에 둔다
    g.scale(1, 2);
    const gradient = g.createRadialGradient(64, 0, 0, 64, 0, 62);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(0.65, 'rgba(255,255,255,0.15)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 64);
  }
  const texture = new CanvasTexture(canvas);
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  writeSrgbToTarget(material);
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.name = 'monitor-glow';
  // 모니터 앞 베젤(그룹 y ≈ −0.36)부터 앞으로 `depth`만큼. 책상 면에서 조금 띄워 깊이 싸움을 피하고, 장패드(두께 0.033) 위에도 번지게 그보다 높이 둔다
  mesh.position.set(0, -0.3 - depth / 2, 0.05);
  mesh.renderOrder = 1;
  return {
    mesh,
    setColor(screen) {
      material.color.setRGB(base[0] + screen.r * strength, base[1] + screen.g * strength, base[2] + screen.b * strength);
    },
  };
}
