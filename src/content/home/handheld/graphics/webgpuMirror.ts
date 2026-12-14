import {
  AgXToneMapping,
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  PointLight,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three';
import type { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { isPbrMaterial } from '../../../../lib/shading/deferred/deferred';
import { SCREEN_LIGHTS } from './screenLight';
import { TUNED } from '../tuning';

/**
 * 메인 씬 WebGPU 실험 (2026-12-14 사용자 요청, docs/content/home/webgpu.md). 주소에 `?webgpu`가 있을 때만 쓴다.
 * WebGL 장면을 그대로 두고, 프레임마다 보이는 메시를 거울 장면으로 옮겨 WebGPURenderer로 그린다 (지오메트리는 함께 쓴다).
 * 1단계는 공용 PBR 재질과 화면 출력만 옮긴다: PBR은 MeshStandardNodeMaterial로, three.js 내장 재질은 그대로 쓴다.
 * 다른 셰이더 재질(하늘·창밖·화면·외곽선)은 그리지 않는다. 햇빛 그림자·창빛 가림·환경 반사·후처리(제목 카드 포함)도 없다.
 */
export interface WebGpuMirror {
  /** 'WebGPU' 또는 WebGPU가 없어 three.js가 고른 'WebGL2 대체' */
  readonly backend: string;
  render(source: Object3D, camera: PerspectiveCamera): void;
  setSize(width: number, height: number, pixelRatio: number): void;
  /** 그리기 호출 수 (지난 프레임) */
  readonly drawCalls: number;
  dispose(): void;
}

/** 주소의 `?webgpu`(값이 없거나 `0`·`off`·`false`가 아닌 값)면 WebGPU로 그려 본다 */
export function webgpuRequested(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has('webgpu')) return false;
  const value = params.get('webgpu')?.toLowerCase() ?? '';
  return value !== '0' && value !== 'off' && value !== 'false';
}

/** 공용 PBR의 빛 색 1이 바탕색 그대로 보이는 눈금(PI를 곱함)이라 three.js 물리 빛도 PI를 곱해 맞춘다 */
const LIGHT_SCALE = Math.PI;

type Uniforms = Record<string, { value: unknown }>;

/**
 * `container` 안에 WebGPU 캔버스를 WebGL 캔버스 위에 겹쳐 만든다. 누르기는 아래 WebGL 캔버스가 그대로 받는다.
 * 브라우저가 WebGPU를 못 쓰면 three.js가 WebGL2로 대신 그린다 (`backend`). 만들지 못하면 `null`.
 */
export async function createWebGpuMirror(container: HTMLElement): Promise<WebGpuMirror | null> {
  const { WebGPURenderer: Renderer, MeshStandardNodeMaterial: StandardNode } = await import('three/webgpu');
  const renderer: WebGPURenderer = new Renderer({ antialias: false, alpha: true });
  try {
    await renderer.init();
  } catch (error) {
    console.warn('WebGPU 렌더러를 만들지 못했다', error);
    renderer.dispose();
    return null;
  }
  const backendInfo = renderer.backend as { isWebGPUBackend?: boolean };
  const backend = backendInfo.isWebGPUBackend ? 'WebGPU' : 'WebGL2 대체';
  console.info(`메인 씬 실험 렌더러: ${backend}`);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'handheld-canvas handheld-canvas-webgpu';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const sun = new DirectionalLight();
  const hemisphere = new HemisphereLight();
  scene.add(sun, sun.target, hemisphere);
  const screenLights = SCREEN_LIGHTS.positions.map(() => {
    const light = new PointLight(0xffffff, 0, 0, 2);
    scene.add(light);
    return light;
  });

  /** 원래 메시 → 거울 메시 */
  const proxies = new Map<Mesh, Mesh>();
  /** 원래 재질 → 거울 재질 (PBR이면 새 노드 재질, 내장 재질이면 그대로, 못 옮기면 null) */
  const materials = new Map<Material, Material | null>();
  const owned = new Set<Material>();
  const textures = new Map<Texture, Texture>();
  const seen = new Set<Mesh>();
  let lights: Uniforms | null = null;
  let drawCalls = 0;

  /** 공용 PBR은 바탕 그림을 sRGB로 받아 셰이더에서 푼다. 노드 재질은 그림의 색공간을 보므로 sRGB로 적은 복사본을 쓴다 */
  const srgbTexture = (texture: Texture): Texture => {
    if (texture.colorSpace === SRGBColorSpace) return texture;
    let copy = textures.get(texture);
    if (!copy) {
      copy = texture.clone();
      copy.colorSpace = SRGBColorSpace;
      copy.needsUpdate = true;
      textures.set(texture, copy);
    }
    return copy;
  };

  const convert = (source: Material): Material | null => {
    if (materials.has(source)) return materials.get(source) ?? null;
    let result: Material | null = null;
    if (isPbrMaterial(source)) {
      lights ??= source.uniforms as Uniforms;
      const material: MeshStandardNodeMaterial = new StandardNode();
      material.side = source.side;
      material.transparent = source.transparent;
      material.depthWrite = source.depthWrite;
      result = material;
      owned.add(material);
    } else if (!(source instanceof ShaderMaterial)) {
      // three.js 내장 재질은 WebGPURenderer가 스스로 노드 재질로 옮긴다
      result = source;
    }
    materials.set(source, result);
    return result;
  };

  /** 튜닝·편집기가 바꾼 PBR 값을 프레임마다 옮긴다 (거칠기·금속성·바탕색·스스로 내는 빛·투명도·바탕 그림) */
  const syncPbr = (source: ShaderMaterial, target: MeshStandardNodeMaterial) => {
    const u = source.uniforms as Uniforms;
    const base = u.uBaseColor.value as Vector3;
    target.color.setRGB(base.x, base.y, base.z);
    const emissive = u.uEmissive.value as Vector3;
    target.emissive.setRGB(emissive.x, emissive.y, emissive.z);
    target.roughness = u.uRoughness.value as number;
    target.metalness = u.uMetallic.value as number;
    target.opacity = (u.uOpacity?.value as number | undefined) ?? 1;
    const map = (u.uHasMap?.value as number) > 0.5 ? (u.uMap.value as Texture | null) : null;
    const wanted = map ? srgbTexture(map) : null;
    if (target.map !== wanted) {
      target.map = wanted;
      target.needsUpdate = true;
    }
  };

  const syncLights = () => {
    if (!lights) return;
    const direction = lights.uLightDir.value as Vector3;
    sun.position.copy(direction).normalize().multiplyScalar(50);
    sun.target.position.set(0, 0, 0);
    const color = lights.uLightColor.value as Vector3;
    sun.color.setRGB(color.x, color.y, color.z);
    sun.intensity = LIGHT_SCALE;
    const sky = lights.uSkyColor.value as Vector3;
    const ground = lights.uGroundColor.value as Vector3;
    hemisphere.color.setRGB(sky.x, sky.y, sky.z);
    hemisphere.groundColor.setRGB(ground.x, ground.y, ground.z);
    hemisphere.intensity = LIGHT_SCALE;
    const up = lights.uUp?.value as Vector3 | undefined;
    if (up) hemisphere.position.copy(up);
    const count = Math.round(SCREEN_LIGHTS.count.value);
    screenLights.forEach((light, i) => {
      light.visible = i < count;
      if (!light.visible) return;
      const c = SCREEN_LIGHTS.colors[i];
      light.position.copy(SCREEN_LIGHTS.positions[i]);
      light.color.setRGB(c.x, c.y, c.z);
      light.intensity = LIGHT_SCALE;
    });
  };

  /** 보이는 메시를 거울로 옮긴다. 숨은 것과 옮기지 못하는 재질은 그리지 않는다 */
  const mirror = (object: Object3D) => {
    if (!object.visible) return;
    if (object instanceof Mesh && !Array.isArray(object.material)) {
      const flags = object as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
      const material = flags.isInstancedMesh || flags.isSkinnedMesh ? null : convert(object.material as Material);
      if (material) {
        let proxy = proxies.get(object);
        if (!proxy) {
          proxy = new Mesh(object.geometry, material);
          proxy.matrixAutoUpdate = false;
          proxy.matrixWorldAutoUpdate = false;
          proxies.set(object, proxy);
          scene.add(proxy);
        }
        proxy.geometry = object.geometry;
        proxy.material = material;
        proxy.matrixWorld.copy(object.matrixWorld);
        proxy.renderOrder = object.renderOrder;
        proxy.frustumCulled = object.frustumCulled;
        proxy.visible = true;
        if (material !== object.material) syncPbr(object.material as ShaderMaterial, material as MeshStandardNodeMaterial);
        seen.add(object);
      }
    }
    for (const child of object.children) mirror(child);
  };

  const toneMappings: Record<string, typeof AgXToneMapping | typeof ACESFilmicToneMapping> = { agx: AgXToneMapping, aces: ACESFilmicToneMapping };

  return {
    backend,
    get drawCalls() {
      return drawCalls;
    },
    render(source, view) {
      source.updateMatrixWorld();
      seen.clear();
      mirror(source);
      for (const [original, proxy] of proxies) {
        if (seen.has(original)) continue;
        proxy.visible = false;
        // 장면에서 빠진 메시(풀린 묶음 등)는 잊는다
        if (!original.parent) {
          scene.remove(proxy);
          proxies.delete(original);
        }
      }
      syncLights();
      // 공용 PBR은 셰이더에서 톤 매핑을 한다. 실험 경로에서는 노드 재질이 따르는 렌더러 톤 매핑으로 같은 방식·노출을 쓴다
      const tone = TUNED.toneMapping;
      renderer.toneMapping = toneMappings[tone.mapping as string] ?? AgXToneMapping;
      renderer.toneMappingExposure = tone.exposure;
      camera.copy(view);
      renderer.render(scene, camera);
      drawCalls = renderer.info.render.drawCalls;
    },
    setSize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
    },
    dispose() {
      for (const material of owned) material.dispose();
      for (const texture of textures.values()) texture.dispose();
      scene.clear();
      proxies.clear();
      renderer.dispose();
      canvas.remove();
    },
  };
}
