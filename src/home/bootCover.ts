import { STATIC_GRAIN, dissolveStatic, drawLoading, drawStatic } from './staticScreen';

/** 로딩 화면을 적어도 이만큼(ms) 보여 준다 (빨리 끝나도 글자와 막대가 한 번은 읽히게) */
export const BOOT_MIN_MS = 1200;
/** 로딩 중 노이즈를 새로 뿌리는 간격(ms) */
export const NOISE_FRAME_MS = 50;

/** 로딩 진행 몫: 3D 모델 0.5, 지금 콘텐츠 그림 0.4, 최소 시간 0.1 */
export function bootTarget(viewReady: boolean, pictureReady: boolean, elapsed: number): number {
  return (viewReady ? 0.5 : 0) + (pictureReady ? 0.4 : 0) + 0.1 * Math.min(1, elapsed / BOOT_MIN_MS);
}

/** 막대에 보이는 몫을 목표 쪽으로 한 걸음 (목표를 천천히 따라간다) */
export function easeProgress(shown: number, target: number): number {
  return Math.min(target, shown + Math.max(0.004, (target - shown) * 0.18));
}

/**
 * 메인 페이지의 로딩 덮개 (2026-12-06 사용자 요청): 신호 없는 TV처럼 페이지 전체를 화이트 노이즈로 덮고
 * 가운데에 LOADING과 진행 막대를 띄운다 (`staticScreen.ts`). 알갱이 하나를 `STATIC_GRAIN` CSS 픽셀로 키워 보이게 줄인 캔버스다.
 *
 * 실행 틀과 three.js를 내려받기 전에 `main.ts`가 `showBootCover`로 먼저 띄우고, 게임기 보기(`handheldPage.ts`)가
 * `takeBootCover`로 이어받아 진행을 잇는다. 그래서 첫 화면은 실행 틀을 받는 동안에도 바로 노이즈다.
 */
export class BootCover {
  readonly canvas = document.createElement('canvas');
  /** 로딩을 시작한 때 */
  readonly start = performance.now();
  /** 막대에 보이는 진행 몫 */
  shown = 0;
  private readonly context: CanvasRenderingContext2D | null;
  private pixels: ImageData | null = null;
  private earlyTimer = 0;

  constructor() {
    this.canvas.className = 'handheld-static';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.context = this.canvas.getContext('2d');
  }

  /**
   * 노이즈 한 장을 그린다. 로딩 중(`coverage` 없음)이면 글자와 막대를 노이즈 속에 비치고,
   * 신호가 잡히는 중이면 `coverage` 몫만 남기고 걷는다.
   */
  paint(now: number, coverage?: number): void {
    const context = this.context;
    if (!context) return;
    const width = Math.max(1, Math.ceil(window.innerWidth / STATIC_GRAIN));
    const height = Math.max(1, Math.ceil(window.innerHeight / STATIC_GRAIN));
    if (!this.pixels || this.pixels.width !== width || this.pixels.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.pixels = context.createImageData(width, height);
    }
    const band = (now - this.start) * 0.04;
    drawStatic(this.pixels.data, width, height, Math.random, band);
    if (coverage === undefined) {
      // 글자 세기는 프레임마다 흔들고, 가끔은 거의 꺼져 신호가 잠깐 끊긴 듯 보인다.
      const strength = Math.random() < 0.08 ? 0.15 : 0.45 + Math.random() * 0.4;
      drawLoading(this.pixels.data, width, height, this.shown, Math.random, strength);
    } else {
      dissolveStatic(this.pixels.data, width, height, coverage, Math.random, band * 3);
    }
    context.putImageData(this.pixels, 0, 0);
  }

  /** 이어받기 전까지 혼자 돈다: 아직 준비된 것이 없으니 최소 시간 몫만 채운다 */
  runAlone(): void {
    this.paint(this.start);
    this.earlyTimer = window.setInterval(() => {
      const now = performance.now();
      this.shown = easeProgress(this.shown, bootTarget(false, false, now - this.start));
      this.paint(now);
    }, NOISE_FRAME_MS);
  }

  /** 혼자 돌던 것을 멈춘다 (이어받은 쪽이 제 박자로 그린다) */
  stopAlone(): void {
    window.clearInterval(this.earlyTimer);
    this.earlyTimer = 0;
  }
}

let early: BootCover | null = null;

/** 메인 페이지를 열 때 가장 먼저 덮개를 띄운다 (`main.ts`) */
export function showBootCover(root: HTMLElement): void {
  early = new BootCover();
  root.replaceChildren(early.canvas);
  root.hidden = false;
  early.runAlone();
}

/** 먼저 띄운 덮개를 이어받는다. 없으면 `null` (개발 중 콘텐츠를 다시 열 때 등) */
export function takeBootCover(): BootCover | null {
  const cover = early;
  early = null;
  cover?.stopAlone();
  return cover;
}
