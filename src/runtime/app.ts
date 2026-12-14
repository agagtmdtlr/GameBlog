import WebGL from 'three/addons/capabilities/WebGL.js';
import { profiler } from '../lib/profiler';
import type { Clock, ContentDefinition, ContentInstance, RuntimeContext } from './content';
import { createDomInput, type Input } from './input';
import { ContentLoop } from './loop';
import { DEFAULT_FIXED_STEP_SECONDS, FixedStepper, MAX_FRAME_SECONDS } from './physics/fixedStepper';
import type { Graphics } from './render/graphics';
import { NoGraphics } from './render/noGraphics';
import { createWebGLRenderer, createWebGPURenderer, Renderer, webgpuBackendAvailable } from './render/renderer';
import type { ThreeRenderer } from './render/graphics';
import { OwnedList } from './owned';
import { PlaySession } from './session';
import { showNotice } from './ui/notice';

/**
 * 실행 틀 (docs/engine/architecture.md "실행 틀"). 렌더러·원시 입력을 한 번 만들고, 콘텐츠를 받아 프레임 고리를 돌린다.
 * 시계(고정 간격, 콘텐츠가 정함)와 놀이 상태(`PlaySession`), 탭이 가려질 때 멈춤, 실패 안내를 맡는다.
 * 조작 방식과 시작·멈춤 화면은 모른다: 콘텐츠가 모듈(`controls/`, `ui/playScreen.ts`)을 골라 만든다.
 */
export class App {
  private running = true;
  private readonly canvas: HTMLCanvasElement;
  /** 렌더러. 그래픽 없이 연 콘텐츠(`GraphicsOptions.optional`)에서 만들지 못했으면 `NoGraphics` */
  private readonly renderer: Renderer | NoGraphics;
  private readonly input: Input;
  private readonly session = new PlaySession();
  private readonly loop = new ContentLoop(this.session, new FixedStepper(DEFAULT_FIXED_STEP_SECONDS, MAX_FRAME_SECONDS));
  private content: ContentInstance | null = null;
  /** 지금 콘텐츠가 `ctx.own`에 맡긴 것. 콘텐츠를 바꿀 때 끊는다 */
  private readonly owned = new OwnedList();
  private lastTime = performance.now();

  /**
   * 실행 틀을 만들고 첫 콘텐츠를 연다. 렌더러는 콘텐츠가 바라는 대로(`definition.graphics`, 백엔드 포함) 한 번 만든다.
   * WebGL2(백엔드 `'webgpu'`는 WebGPU나 WebGL2)를 쓸 수 없거나 렌더러를 만들지 못하면 안내를 띄우고 `null`을 돌려준다.
   * 콘텐츠가 그래픽 없이도 열린다고 했으면(`optional`) 안내 없이 `NoGraphics`로 연다.
   * WebGPU 렌더러는 비동기로 준비되므로 이 함수도 비동기다.
   */
  static async create(canvas: HTMLCanvasElement, definition: ContentDefinition): Promise<App | null> {
    const options = definition.graphics ?? {};
    const backend = options.backend ?? 'webgl';
    let three: ThreeRenderer | null = null;
    let app: App | null = null;
    const onFailure = () => app?.showGraphicsFailure();
    const webgl2 = WebGL.isWebGL2Available();
    if (backend === 'webgpu' ? webgpuBackendAvailable(webgl2) : webgl2) {
      try {
        three =
          backend === 'webgpu'
            ? await createWebGPURenderer(canvas, options, profiler.enabled, onFailure)
            : createWebGLRenderer(canvas, options, onFailure);
      } catch (error) {
        console.error(error);
        if (!options.optional) {
          showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
          return null;
        }
      }
    } else if (!options.optional) {
      showNotice('WebGL2를 사용할 수 없습니다', '최신 브라우저에서 하드웨어 가속을 켠 뒤 다시 접속해 주세요.');
      return null;
    }
    app = new App(canvas, three ? await Renderer.create(three) : new NoGraphics(canvas));
    app.load(definition);
    return app;
  }

  private constructor(canvas: HTMLCanvasElement, renderer: Renderer | NoGraphics) {
    this.canvas = canvas;
    // 컨텍스트 손실과 복구는 three.js 렌더러가 처리하므로 한 번만 만든다.
    this.renderer = renderer;
    // 공용 프로파일러가 그리기 호출 수와 GPU 시간을 이 렌더러에서 읽는다 (docs/lib/profiler.md).
    profiler.attach(renderer instanceof Renderer ? renderer.three : null);
    this.input = createDomInput(canvas);

    // 시작·멈춤 때 쌓인 입력을 버린다. 실행 틀의 구독이 먼저라 모듈(화면·조작)보다 앞서 돈다.
    this.session.subscribe((phase) => {
      if (phase !== 'playing' && phase !== 'paused') return;
      this.input.clear();
      if (phase === 'playing') this.canvas.focus({ preventScroll: true });
    });
    // 떠나면 멈춘다 (탭 가림). 메인 페이지가 콘텐츠 틀에 덮일 때는 메인 페이지가 멈춘다 (`content/home/index.ts`).
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.session.pause();
    });
  }

  /**
   * 콘텐츠를 바꾼다. 지금 콘텐츠와 렌더러에 등록된 것을 지우고, 플레이 중이었으면 멈춘 뒤 새 콘텐츠를 만든다.
   * 렌더러는 그대로 쓴다 (`definition.graphics`는 처음 연 콘텐츠의 것만 읽는다. 백엔드가 다른 콘텐츠로 바꾸려면 페이지를 새로 연다).
   */
  load(definition: ContentDefinition): void {
    const backend = this.renderer instanceof Renderer ? this.renderer.backend : null;
    if (backend && (definition.graphics?.backend ?? 'webgl') !== backend) {
      console.warn(`콘텐츠 ${definition.id}는 ${definition.graphics?.backend ?? 'webgl'} 백엔드를 바라지만 지금 렌더러는 ${backend}다. 페이지를 새로 열어야 한다.`);
    }
    this.content?.dispose?.();
    this.owned.disposeAll();
    if (this.renderer instanceof Renderer) this.renderer.resetContent();
    this.session.pause();
    const stepper = this.loop.stepper;
    stepper.setStep(DEFAULT_FIXED_STEP_SECONDS);
    const clock: Clock = {
      get fixedStepSeconds() {
        return stepper.stepSeconds;
      },
      setFixedStep: (seconds) => stepper.setStep(seconds),
    };
    const graphics: Graphics = this.renderer;
    const ctx: RuntimeContext = {
      canvas: this.canvas,
      graphics,
      input: this.input,
      clock,
      session: this.session,
      onError: (error) => {
        console.error(error);
        this.showGraphicsFailure();
      },
      own: (item) => this.owned.own(item),
    };
    this.content = definition.create(ctx);
    this.loop.content = this.content;
    this.loop.alpha = 1;

    if (import.meta.env.DEV) {
      Object.assign(window, {
        __content: {
          ...this.content.debug,
          id: definition.id,
          // 개발 중 콘텐츠 바꾸기 확인용: `__content.app.load(definition)`
          app: this,
          input: this.input,
          session: this.session,
          gl: this.renderer instanceof Renderer ? this.renderer.context : null,
          getState: () => this.session.phase,
        },
      });
    }
  }

  /** 프레임 고리를 돌린다. 시작 화면은 콘텐츠의 화면 모듈이 띄운다. */
  start(): void {
    requestAnimationFrame((now) => this.frame(now));
  }

  private showGraphicsFailure(): void {
    this.running = false;
    showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
  }

  private frame(now: number): void {
    if (!this.running) return;
    requestAnimationFrame((t) => this.frame(t));
    const elapsed = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const content = this.content;
    if (!content) return;

    // 공용 프로파일러: 이 프레임의 메인 스레드 시간(갱신 + 그리기 명령)과 GPU 시간(그리기 명령만)을 잰다.
    profiler.beginFrame();
    try {
      this.loop.advance(elapsed);
      if (!content.render) {
        profiler.beginGpu();
        try {
          content.draw?.();
        } finally {
          profiler.endGpu();
        }
        return;
      }
      const renderer = this.renderer;
      if (!(renderer instanceof Renderer)) return;
      const aspect = renderer.resizeToDisplay();
      const view = content.render(this.loop.alpha);
      profiler.beginGpu();
      try {
        renderer.render(view, aspect);
      } finally {
        profiler.endGpu();
      }
    } finally {
      profiler.endFrame();
    }
  }
}
