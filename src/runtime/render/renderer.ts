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
  type WebGLRenderTarget,
} from 'three';
import type { RenderTarget, WebGPURenderer } from 'three/webgpu';
import type { FrameView } from '../frame';
import type { Graphics, GraphicsBackend, GraphicsOptions, RenderLayer, ThreeRenderer } from './graphics';
import { ScreenPassChain } from '../../lib/shading/post/chain';
import type { NodeScreenPassChain } from '../../lib/shading/post/node/chain';
import type { NodeScreenPass } from '../../lib/shading/post/node/types';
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
  // 결정 W2: sRGB 변환은 렌더러 출력에서 한 번 한다 (출력 색공간 기본값). 렌더러 톤 매핑은 화면 전체에 걸려 재질마다 끌 수
  // 없으므로 끈 채(`NoToneMapping`) 두고, 빛을 선형으로 계산하는 PBR TSL판이 셰이더에서 톤 매핑한다.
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
  /** 화면 전체 후처리 체인과 콘텐츠가 맡긴 모듈. 모듈이 없으면 메인 패스를 화면에 바로 그린다. WebGL 백엔드가 쓴다. */
  private readonly chain = new ScreenPassChain();
  /** WebGPU 백엔드의 체인 (`Renderer.create`가 만든다. 모듈을 늦게 받으려고 밖에서 넘긴다) */
  private readonly nodeChain: NodeScreenPassChain | null;
  private screenPasses: readonly (ScreenPass | NodeScreenPass)[] = [];
  private drawnOnce = false;

  private readonly clearColor = new Color();
  private readonly bufferSize = new Vector2();
  private readonly viewProjectionMatrix = new Matrix4();

  /** 백엔드에 맞는 체인을 갖춘 렌더러를 만든다 (WebGPU 체인 모듈은 이때 처음 받는다) */
  static async create(renderer: ThreeRenderer): Promise<Renderer> {
    if (isWebGL(renderer)) return new Renderer(renderer, null);
    const { NodeScreenPassChain } = await import('../../lib/shading/post/node/chain');
    return new Renderer(renderer, new NodeScreenPassChain());
  }

  private constructor(renderer: ThreeRenderer, nodeChain: NodeScreenPassChain | null) {
    this.renderer = renderer;
    this.backend = isWebGL(renderer) ? 'webgl' : 'webgpu';
    this.nodeChain = nodeChain;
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

  setScreenPasses(passes: readonly (ScreenPass | NodeScreenPass)[]): void {
    const wantsNode = this.backend === 'webgpu';
    const wrong = passes.find((pass) => 'tsl' in pass !== wantsNode);
    if (wrong) {
      throw new Error(`스크린 패스 ${wrong.name}가 백엔드(${this.backend})와 맞지 않는다: ${wantsNode ? 'TSL판(NodeScreenPass)' : 'GLSL판(ScreenPass)'}이어야 한다`);
    }
    if (this.nodeChain) this.nodeChain.setPasses(passes as readonly NodeScreenPass[]);
    else this.chain.setPasses(passes as readonly ScreenPass[]);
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
    const chained = this.screenPasses.length > 0;
    const gpu = webgl ? null : (r as WebGPURenderer);
    const target = !chained ? null : webgl ? this.chain.begin(webgl) : this.nodeChain!.begin(gpu!);
    if (webgl) webgl.setRenderTarget(target as WebGLRenderTarget | null);
    else gpu!.setRenderTarget(target as RenderTarget | null);
    const bg = frame.environment.background;
    // WebGL: 화면에서는 three.js가 지우기 색을 sRGB로 바꿔 쓰고, 렌더 타깃에서는 작업 색 공간(선형) 값을 그대로 쓴다.
    // 렌더 타깃에도 화면 출력값이 담기도록 배경색을 선형 값인 척 넘긴다.
    // WebGPU: 메인 타깃도 선형이고 지우기 색도 렌더러 출력(sRGB)을 거치므로 늘 sRGB 값을 넘긴다 (docs/plans/webgpu.md "함정·확인할 것").
    r.setClearColor(this.clearColor.setRGB(bg[0], bg[1], bg[2], target && webgl ? LinearSRGBColorSpace : SRGBColorSpace), 1);
    r.clear();
    // 내장 배경 셰이더는 깊이를 쓰지 않으므로 그 위에 무엇이든 그려진다.
    if (this.skyScene.background) r.render(this.skyScene, this.camera);
    for (const { layer, scene } of this.layers) if (!chained || !layer.overlay) r.render(scene, this.camera);
    if (chained) {
      // 스크린 패스로 화면에 옮기고(덧입히기 모듈까지), 덧그리는 층을 그 위에 그린다.
      if (webgl) this.chain.end(webgl, this.camera);
      else this.nodeChain!.end(gpu!, this.camera);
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
