import {
  Color,
  CubeTexture,
  LinearSRGBColorSpace,
  Matrix4,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { FrameView } from '../frame';
import type { Graphics, GraphicsBackend, GraphicsOptions, RenderLayer, ThreeRenderer } from './graphics';
import { ScreenPassChain } from '../../lib/shading/post/chain';
import type { ScreenPass } from '../../lib/shading/post/screenPass';

const MAX_DEVICE_PIXEL_RATIO = 2;

/**
 * `WebGLRenderer`를 만든다 (백엔드 `'webgl'`). `onFailure`는 셰이더 컴파일이나 링크가 실패했을 때 한 번 이상 호출된다.
 * 만들지 못하면 예외를 던진다.
 */
export function createWebGLRenderer(canvas: HTMLCanvasElement, options: GraphicsOptions, onFailure: () => void): WebGLRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    // 캔버스에 알파 채널을 둔다. 지운 영상 화면(캔버스 구멍)을 위해 켰던 것인데, 끄면 알파를 1보다 작게 쓰는 층이
    // 화면에 섞이는 모습이 달라질 수 있어 그대로 둔다. 배경은 알파 1로 지운다. 메인 페이지는 투명한 바탕에 페이지 색이 비친다.
    alpha: true,
    antialias: options.antialias ?? true,
    powerPreference: options.powerPreference ?? 'high-performance',
  });
  renderer.debug.onShaderError = (gl, program) => {
    console.error(`셰이더 오류:\n${gl.getProgramInfoLog(program)}`);
    onFailure();
  };
  return renderer;
}

/** 이 브라우저에서 `WebGPURenderer`가 그릴 수 있나: WebGPU가 있거나, 없으면 three.js가 대신 쓰는 WebGL2가 있어야 한다 */
export function webgpuBackendAvailable(webgl2Available: boolean): boolean {
  return webgl2Available || (typeof navigator !== 'undefined' && 'gpu' in navigator);
}

/**
 * `three/webgpu`의 `WebGPURenderer`를 만들고 `init`까지 마친다 (백엔드 `'webgpu'`, docs/plans/webgpu.md 단계 2).
 * 모듈은 이때 처음 받는다 (WebGL 콘텐츠는 받지 않는다). WebGPU가 없으면 three.js가 WebGL2 백엔드로 그린다.
 * `trackTimestamp`면 GPU 시간 쿼리를 켠다 (프로파일러 `?profile`, 만들 때만 정할 수 있다).
 * `onFailure`는 장치를 잃었을 때 부른다. 만들지 못하면 예외를 던진다.
 */
export async function createWebGPURenderer(
  canvas: HTMLCanvasElement,
  options: GraphicsOptions,
  trackTimestamp: boolean,
  onFailure: () => void,
): Promise<WebGPURenderer> {
  const { WebGPURenderer } = await import('three/webgpu');
  const renderer = new WebGPURenderer({
    canvas,
    alpha: true,
    antialias: options.antialias ?? true,
    // WebGPU는 'default'가 없어 힌트를 주지 않는 것으로 바꾼다
    powerPreference: options.powerPreference === 'default' ? undefined : (options.powerPreference ?? 'high-performance'),
    trackTimestamp,
  });
  await renderer.init();
  // 결정 W2: 노드 재질은 셰이더마다 톤 매핑·sRGB를 하지 않고 렌더러 출력에서 한 번 한다 (출력 색공간 기본값은 sRGB).
  // WebGPU 렌더러의 톤 매핑은 재질마다가 아니라 화면 전체에 걸리므로 기본은 끄고(`NoToneMapping`), 빛을 선형으로 계산하는
  // 콘텐츠(PBR)가 `graphics.webgpu.toneMapping`을 정한다. sRGB 값으로 계산하는 툰·외곽선은 끈 채로 GLSL판과 같은 색이 나온다.
  renderer.onDeviceLost = (info) => {
    console.error(`WebGPU 장치를 잃었습니다 (${info.api}): ${info.message}`);
    onFailure();
  };
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2 대체';
  console.info(`렌더러: ${backend}`);
  return renderer;
}

const isWebGL = (renderer: ThreeRenderer): renderer is WebGLRenderer => renderer instanceof WebGLRenderer;

/**
 * three.js로 장면을 그린다. 놀이 상태도 콘텐츠도 모르고, 콘텐츠가 `Graphics`로 등록한 배경·층·후처리를
 * 매 프레임 받는 카메라와 빛(`FrameView`)으로 그린다. 렌더러는 백엔드에 맞게 밖에서 만들어 넘긴다
 * (`createWebGLRenderer`, `createWebGPURenderer`). 컨텍스트 손실과 복구는 three.js 렌더러가 처리한다.
 * 그리기 순서: 배경색으로 지우기 → 하늘 상자 → 층(더한 순서) → 스크린 패스 → 덧그리는 층.
 */
export class Renderer implements Graphics {
  private readonly renderer: ThreeRenderer;
  readonly backend: GraphicsBackend;
  /** 아주 먼 배경 큐브맵만 가진 장면. 메인 패스에서 가장 먼저 그린다. */
  private readonly skyScene = new Scene();
  /** 콘텐츠 셰이더 층. 더한 순서대로 그린다. */
  private readonly layers: { layer: RenderLayer; scene: Scene }[] = [];
  private readonly camera = new PerspectiveCamera();
  /** 화면 전체 후처리 체인과 콘텐츠가 맡긴 모듈. 모듈이 없으면 메인 패스를 화면에 바로 그린다. WebGL 백엔드만 쓴다. */
  private readonly chain = new ScreenPassChain();
  private screenPasses: readonly ScreenPass[] = [];
  private drawnOnce = false;

  private readonly clearColor = new Color();
  private readonly bufferSize = new Vector2();
  private readonly viewProjectionMatrix = new Matrix4();

  constructor(renderer: ThreeRenderer) {
    this.renderer = renderer;
    this.backend = isWebGL(renderer) ? 'webgl' : 'webgpu';
  }

  // ---- Graphics: 콘텐츠 등록 ----

  setSkybox(faces: readonly HTMLCanvasElement[] | null): void {
    const old = this.skyScene.background;
    if (old instanceof CubeTexture) old.dispose();
    if (!faces) {
      this.skyScene.background = null;
      return;
    }
    const sky = new CubeTexture([...faces]);
    sky.colorSpace = SRGBColorSpace;
    sky.needsUpdate = true;
    this.skyScene.background = sky;
  }

  addLayer(layer: RenderLayer): void {
    const scene = new Scene();
    scene.add(layer.object);
    this.layers.push({ layer, scene });
  }

  setScreenPasses(passes: readonly ScreenPass[]): void {
    if (passes.length > 0 && this.backend !== 'webgl') {
      throw new Error('스크린 패스는 WebGPU 백엔드에서 아직 쓸 수 없다 (docs/plans/webgpu.md 단계 6)');
    }
    this.chain.setPasses(passes);
    for (const pass of this.screenPasses) if (!passes.includes(pass)) pass.dispose();
    this.screenPasses = [...passes];
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get webgl(): WebGLRenderer | null {
    return isWebGL(this.renderer) ? this.renderer : null;
  }

  get webgpu(): WebGPURenderer | null {
    return isWebGL(this.renderer) ? null : this.renderer;
  }

  /** 실행 틀이 만든 three.js 렌더러 (프로파일러가 읽는다) */
  get three(): ThreeRenderer {
    return this.renderer;
  }

  viewProjection(): readonly number[] | null {
    if (!this.drawnOnce) return null;
    return this.viewProjectionMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
  }

  /** 콘텐츠가 등록한 것을 모두 지운다. 콘텐츠를 바꿀 때 부른다. */
  resetContent(): void {
    for (const { layer, scene } of this.layers) {
      scene.remove(layer.object);
      layer.dispose?.();
    }
    this.layers.length = 0;
    this.setScreenPasses([]);
    this.setSkybox(null);
  }

  // ---- 그리기 ----

  /** 개발용 확인(`getError`)에 쓰는 WebGL 컨텍스트. WebGPU 백엔드면 `null` */
  get context(): WebGLRenderingContext | WebGL2RenderingContext | null {
    return isWebGL(this.renderer) ? this.renderer.getContext() : null;
  }

  /** 캔버스 크기를 화면에 맞추고 가로세로 비율을 반환한다. */
  resizeToDisplay(): number {
    const canvas = this.renderer.domElement;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const size = this.renderer.getSize(this.bufferSize);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (size.x !== width || size.y !== height) this.renderer.setSize(width, height, false);
    return width / height;
  }

  render(frame: FrameView, aspect: number): void {
    const r = this.renderer;
    // 지우기와 그리기 순서를 직접 제어한다 (배경 → 콘텐츠 층 → 스크린 패스 → 덧그리는 층).
    // 직접 그리는 콘텐츠(`webgl`)는 three.js 기본값(자동 지우기)으로 그리므로 여기서만 끈다.
    r.autoClear = false;
    this.updateCamera(frame, aspect);
    for (const { layer } of this.layers) layer.update(frame);
    for (const { layer } of this.layers) layer.prepare?.(r);

    // 메인 패스. 켜진 스크린 패스가 있으면 체인의 렌더 타깃에 그린다.
    const webgl = isWebGL(r) ? r : null;
    const chained = webgl !== null && this.screenPasses.length > 0;
    const target = chained ? this.chain.begin(webgl) : null;
    r.setRenderTarget(target);
    const bg = frame.environment.background;
    // 화면에서는 three.js가 지우기 색을 sRGB로 바꿔 쓰고, 렌더 타깃에서는 작업 색 공간(선형) 값을 그대로 쓴다.
    // 렌더 타깃에도 화면 출력값이 담기도록 배경색을 선형 값인 척 넘긴다.
    // WebGPU 백엔드는 지우기 색도 렌더러 출력(톤 매핑·sRGB)을 거친다 (docs/plans/webgpu.md "함정·확인할 것").
    r.setClearColor(this.clearColor.setRGB(bg[0], bg[1], bg[2], target ? LinearSRGBColorSpace : SRGBColorSpace), 1);
    r.clear();
    // 내장 배경 셰이더는 깊이를 쓰지 않으므로 그 위에 무엇이든 그려진다.
    if (this.skyScene.background) r.render(this.skyScene, this.camera);
    for (const { layer, scene } of this.layers) if (!chained || !layer.overlay) r.render(scene, this.camera);
    if (chained) {
      // 스크린 패스로 화면에 옮기고(덧입히기 모듈까지), 덧그리는 층을 그 위에 그린다.
      this.chain.end(webgl, this.camera);
      r.clearDepth();
      for (const { layer, scene } of this.layers) if (layer.overlay) r.render(scene, this.camera);
    }
  }

  private updateCamera(frame: FrameView, aspect: number): void {
    const view = frame.camera;
    const camera = this.camera;
    camera.fov = (view.fovY * 180) / Math.PI;
    camera.aspect = aspect;
    camera.near = view.near;
    camera.far = view.far;
    camera.updateProjectionMatrix();
    camera.position.fromArray(view.position);
    camera.up.fromArray(view.up);
    camera.lookAt(view.target[0], view.target[1], view.target[2]);
    camera.updateMatrixWorld();
    this.drawnOnce = true;
  }
}
