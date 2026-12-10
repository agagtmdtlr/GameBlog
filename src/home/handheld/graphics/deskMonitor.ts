import {
  CanvasTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  type Texture,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPbrMaterial, SURFACE_KINDS } from '../../../lib/shading';
import { writeSrgbToTarget } from '../../../lib/shading/post';
import { assetUrl } from '../../../lib/assets/assetUrl';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 책상 위 17인치급 CRT 모니터 (2026-12-10 사용자 요청, docs/analysis/home/crtMonitor.md). 모델은 Blender 스크립트로 만든 리소스 `handheld/crt-monitor`다
 * (메시 `crt_case` 케이스·받침·버튼, `crt_screen` 볼록한 화면 유리. 원본 .blend는 비공개 버킷).
 *
 * 화면(`crt_screen`)은 렌더 타깃(`screen.target`)을 그대로 입힌다. 모델의 UV는 보이는 화면 네 모서리에 0~1로 깔려 있고
 * 곡면을 따라 고르게 퍼진다. glTF는 v가 위에서 아래로 가므로 불러올 때 `v → 1 - v`로 뒤집어 렌더 타깃(아래가 v = 0)과 맞춘다.
 * 그래서 `screen.scene`을 `screen.camera`로 그리면 화면 위아래·좌우가 그대로 모니터에 나온다.
 *
 * 모델은 미터 단위, glTF y 위·앞이 +z다. 월드 1 = 9cm로 키우고 눕힌 책상 판(z 위)에 세운다. 원점은 받침 바닥 가운데.
 */
export const MONITOR = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 렌더 타깃 크기 (보이는 화면 4:3) */
  targetSize: [640, 480] as const,
  /** 케이스 색 (밝은 회백색 플라스틱) */
  caseColor: [0.74, 0.72, 0.66] as const,
  roughness: 0.45,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (이어폰의 `roomBoost`와 같은 꾀) */
  roomBoost: 1.4,
} as const;

/** 모니터 화면에 그릴 것: 이 장면을 이 카메라로 `target`에 그린다 (`render`) */
export interface MonitorScreen {
  readonly target: WebGLRenderTarget;
  /** 화면 내용 장면. 카메라는 x −0.5~0.5, y −0.375~0.375(4:3)를 본다 */
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  /** 화면 가득 까는 판에 입힐 그림 (없으면 UV 확인용 격자) */
  setSource(texture: Texture | null): void;
}

export interface DeskMonitor {
  readonly group: Group;
  readonly loaded: Promise<void>;
  readonly screen: MonitorScreen;
  /** 화면 내용을 렌더 타깃에 다시 그린다 (바뀐 것이 있을 때 부른다). 메인 장면을 그리기 전에 부른다 */
  render(renderer: WebGLRenderer): void;
}

const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MONITOR.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

/** 모니터 소품. 모델은 따로 불러와 다 오면 `loaded`가 풀린다 */
export function createDeskMonitor(): DeskMonitor {
  const group = new Group();
  group.name = 'monitor';

  const screen = createScreen();
  // 화면 재질은 장면에 들어가기 전에 만들어 sRGB 고치기를 바로 건다 (모델이 스크린 패스보다 늦게 와도 맞게).
  const glass = new MeshBasicMaterial({ map: screen.target.texture, toneMapped: false });
  writeSrgbToTarget(glass);
  const caseMaterial = createPbrMaterial({
    baseColor: [...MONITOR.caseColor],
    roughness: MONITOR.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.glossyPlastic,
    metersPerUnit: 0.09,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    shadow: SUN_SHADOW,
  });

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
        } else {
          child.material = caseMaterial;
          child.castShadow = true;
        }
      });
      group.add(model);
    })
    .catch((error: unknown) => console.warn('CRT 모니터 모델을 못 불러왔다', error));

  let dirty = true;
  const setSource = screen.setSource;
  return {
    group,
    loaded,
    screen: {
      ...screen,
      setSource(texture) {
        setSource(texture);
        dirty = true;
      },
    },
    render(renderer) {
      if (!dirty) return;
      dirty = false;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(screen.target);
      renderer.render(screen.scene, screen.camera);
      renderer.setRenderTarget(previous);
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

function createScreen(): MonitorScreen {
  const [width, height] = MONITOR.targetSize;
  const target = new WebGLRenderTarget(width, height, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const scene = new Scene();
  const aspect = height / width;
  const camera = new OrthographicCamera(-0.5, 0.5, aspect / 2, -aspect / 2, -1, 1);
  const grid = uvGridTexture(width, height);
  const quad = new Mesh(new PlaneGeometry(1, aspect), new MeshBasicMaterial({ map: grid, toneMapped: false }));
  scene.add(quad);
  return {
    target,
    scene,
    camera,
    setSource(texture) {
      quad.material.map = texture ?? grid;
      quad.material.needsUpdate = true;
    },
  };
}

/** UV 확인용 격자: 칸마다 이름(A1이 왼쪽 아래), 가장자리 테두리, 가운데 원 (원이 둥글면 4:3이 맞다) */
function uvGridTexture(width: number, height: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  const cols = 8;
  const rows = 6;
  const cw = width / cols;
  const ch = height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = `hsl(${(c / cols) * 300}, 60%, ${30 + (r / rows) * 35}%)`;
      g.fillRect(c * cw, height - (r + 1) * ch, cw, ch);
      g.fillStyle = '#fff';
      g.font = `bold ${Math.round(ch * 0.38)}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${String.fromCharCode(65 + r)}${c + 1}`, (c + 0.5) * cw, height - (r + 0.5) * ch);
    }
  }
  g.strokeStyle = '#fff';
  g.lineWidth = 6;
  g.strokeRect(3, 3, width - 6, height - 6);
  g.beginPath();
  g.arc(width / 2, height / 2, height * 0.3, 0, Math.PI * 2);
  g.stroke();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
