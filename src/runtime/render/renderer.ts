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
import type { FrameView } from '../frame';
import type { Graphics, GraphicsOptions, RenderLayer } from './graphics';
import { ScreenPassChain } from '../../lib/shading/post/chain';
import type { ScreenPass } from '../../lib/shading/post/screenPass';

const MAX_DEVICE_PIXEL_RATIO = 2;

/**
 * three.js로 장면을 그린다. 놀이 상태도 콘텐츠도 모르고, 콘텐츠가 `Graphics`로 등록한 배경·층·후처리를
 * 매 프레임 받는 카메라와 빛(`FrameView`)으로 그린다. 컨텍스트 손실과 복구는 `WebGLRenderer`가 처리한다.
 * 그리기 순서: 배경색으로 지우기 → 하늘 상자 → 층(더한 순서) → 스크린 패스 → 덧그리는 층.
 */
export class Renderer implements Graphics {
  private readonly renderer: WebGLRenderer;
  /** 아주 먼 배경 큐브맵만 가진 장면. 메인 패스에서 가장 먼저 그린다. */
  private readonly skyScene = new Scene();
  /** 콘텐츠 셰이더 층. 더한 순서대로 그린다. */
  private readonly layers: { layer: RenderLayer; scene: Scene }[] = [];
  private readonly camera = new PerspectiveCamera();
  /** 화면 전체 후처리 체인과 콘텐츠가 맡긴 모듈. 모듈이 없으면 메인 패스를 화면에 바로 그린다. */
  private readonly chain = new ScreenPassChain();
  private screenPasses: readonly ScreenPass[] = [];
  private drawnOnce = false;

  private readonly clearColor = new Color();
  private readonly bufferSize = new Vector2();
  private readonly viewProjectionMatrix = new Matrix4();

  /** `onShaderError`는 셰이더 컴파일이나 링크가 실패했을 때 한 번 이상 호출된다. */
  constructor(canvas: HTMLCanvasElement, onShaderError: () => void, options: GraphicsOptions = {}) {
    this.renderer = new WebGLRenderer({
      canvas,
      // 캔버스에 알파 채널을 둔다. 지운 영상 화면(캔버스 구멍)을 위해 켰던 것인데, 끄면 알파를 1보다 작게 쓰는 층이
      // 화면에 섞이는 모습이 달라질 수 있어 그대로 둔다. 배경은 알파 1로 지운다. 메인 페이지는 투명한 바탕에 페이지 색이 비친다.
      alpha: true,
      antialias: options.antialias ?? true,
      powerPreference: options.powerPreference ?? 'high-performance',
    });
    this.renderer.debug.onShaderError = (gl, program) => {
      console.error(`셰이더 오류:\n${gl.getProgramInfoLog(program)}`);
      onShaderError();
    };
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
    this.chain.setPasses(passes);
    for (const pass of this.screenPasses) if (!passes.includes(pass)) pass.dispose();
    this.screenPasses = [...passes];
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get webgl(): WebGLRenderer {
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

  /** 개발용 확인(`getError`)에 쓰는 WebGL 컨텍스트 */
  get context(): WebGLRenderingContext | WebGL2RenderingContext {
    return this.renderer.getContext();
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
    const chained = this.screenPasses.length > 0;
    const target = chained ? this.chain.begin(r) : null;
    r.setRenderTarget(target);
    const bg = frame.environment.background;
    // 화면에서는 three.js가 지우기 색을 sRGB로 바꿔 쓰고, 렌더 타깃에서는 작업 색 공간(선형) 값을 그대로 쓴다.
    // 렌더 타깃에도 화면 출력값이 담기도록 배경색을 선형 값인 척 넘긴다.
    r.setClearColor(this.clearColor.setRGB(bg[0], bg[1], bg[2], target ? LinearSRGBColorSpace : SRGBColorSpace), 1);
    r.clear();
    // 내장 배경 셰이더는 깊이를 쓰지 않으므로 그 위에 무엇이든 그려진다.
    if (this.skyScene.background) r.render(this.skyScene, this.camera);
    for (const { layer, scene } of this.layers) if (!chained || !layer.overlay) r.render(scene, this.camera);
    if (chained) {
      // 스크린 패스로 화면에 옮기고(덧입히기 모듈까지), 덧그리는 층을 그 위에 그린다.
      this.chain.end(r, this.camera);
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
