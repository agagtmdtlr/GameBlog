import WebGL from 'three/addons/capabilities/WebGL.js';
import type { Clock, ContentDefinition, ContentInstance, RuntimeContext } from './content';
import { createDomInput, type Input } from './input';
import { ContentLoop } from './loop';
import { DEFAULT_FIXED_STEP_SECONDS, FixedStepper, MAX_FRAME_SECONDS } from './physics/fixedStepper';
import { Renderer } from './render/renderer';
import { PlaySession } from './session';
import { showNotice } from './ui/notice';

/**
 * 실행 틀 (docs/analysis/architecture.md "실행 틀"). 렌더러·원시 입력을 한 번 만들고, 콘텐츠를 받아 프레임 고리를 돌린다.
 * 시계(고정 간격, 콘텐츠가 정함)와 놀이 상태(`PlaySession`), 탭이 가려질 때 멈춤, 실패 안내를 맡는다.
 * 조작 방식과 시작·멈춤 화면은 모른다: 콘텐츠가 모듈(`controls/`, `ui/playScreen.ts`)을 골라 만든다.
 */
export class App {
  private running = true;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private readonly input: Input;
  private readonly session = new PlaySession();
  private readonly loop = new ContentLoop(this.session, new FixedStepper(DEFAULT_FIXED_STEP_SECONDS, MAX_FRAME_SECONDS));
  private content: ContentInstance | null = null;
  private lastTime = performance.now();

  /** WebGL2를 쓸 수 없거나 렌더러를 만들지 못하면 안내를 띄우고 `null`을 돌려준다. */
  static create(canvas: HTMLCanvasElement): App | null {
    if (!WebGL.isWebGL2Available()) {
      showNotice('WebGL2를 사용할 수 없습니다', '최신 브라우저에서 하드웨어 가속을 켠 뒤 다시 접속해 주세요.');
      return null;
    }
    try {
      return new App(canvas);
    } catch (error) {
      console.error(error);
      showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // 컨텍스트 손실과 복구는 three.js의 WebGLRenderer가 처리하므로 한 번만 만든다.
    this.renderer = new Renderer(canvas, () => this.showGraphicsFailure());
    this.input = createDomInput(canvas);

    // 시작·멈춤 때 쌓인 입력을 버린다. 실행 틀의 구독이 먼저라 모듈(화면·조작)보다 앞서 돈다.
    this.session.subscribe((phase) => {
      if (phase !== 'playing' && phase !== 'paused') return;
      this.input.clear();
      if (phase === 'playing') this.canvas.focus({ preventScroll: true });
    });
    // 떠나면 멈춘다 (탭 가림). 콘텐츠 틀에 덮일 때 멈추는 것은 메인 페이지를 콘텐츠로 옮길 때 더한다 (계획서 단계 6).
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.session.pause();
    });
  }

  /** 콘텐츠를 바꾼다. 지금 콘텐츠와 렌더러에 등록된 것을 지우고 새 콘텐츠를 만든다. 플레이 중이었으면 멈춘다. */
  load(definition: ContentDefinition): void {
    this.content?.dispose();
    this.renderer.resetContent();
    const stepper = this.loop.stepper;
    stepper.setStep(DEFAULT_FIXED_STEP_SECONDS);
    const clock: Clock = {
      get fixedStepSeconds() {
        return stepper.stepSeconds;
      },
      setFixedStep: (seconds) => stepper.setStep(seconds),
    };
    const ctx: RuntimeContext = {
      canvas: this.canvas,
      graphics: this.renderer,
      input: this.input,
      clock,
      session: this.session,
      onError: (error) => {
        console.error(error);
        this.showGraphicsFailure();
      },
    };
    this.content = definition.create(ctx);
    this.loop.content = this.content;
    this.loop.alpha = 1;
    this.session.pause();

    if (import.meta.env.DEV) {
      Object.assign(window, {
        __content: {
          ...this.content.debug,
          id: definition.id,
          // 개발 중 콘텐츠 바꾸기 확인용: `__content.app.load(definition)`
          app: this,
          input: this.input,
          session: this.session,
          gl: this.renderer.context,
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

    this.loop.advance(elapsed);
    const data = content.render?.(this.loop.alpha);
    if (!data) return;
    const aspect = this.renderer.resizeToDisplay();
    this.renderer.render(data, aspect);
  }
}
