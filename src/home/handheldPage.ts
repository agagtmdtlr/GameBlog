import { createRansomCanvas } from '../lib/ransomText';
import { storageKey } from '../lib/storage/namespace';
import { clampIndex } from './cardArc';
import { type CutContent, type CutPreview, loadContents, loadPageTitle, newestFirst, targetLink, youtubeThumbnails } from './comicContents';
import contentsData from './contents.json';
import type { HandheldControl, HandheldView } from './handheld/graphics/handheldView';
import { LCD_TEXEL, lcdBackground, paintLcd } from './handheld/lcdPaint';
import { LCD_HEIGHT, LCD_WIDTH, coverCrop, ditherToLcd } from './lcdDither';
import type { HomeViewHandle } from './homePage';
import { previewFileUrl } from './previewMedia';
import { STATIC_GRAIN, dissolveStatic, drawLoading, drawStatic, signalCoverage } from './staticScreen';

/** 마지막으로 화면에 띄운 콘텐츠. 콘텐츠에 들어갔다가 돌아오면 그 콘텐츠에서 다시 시작한다. */
const POSITION_KEY = storageKey('gameblog.handheldIndex');

/** 콘텐츠를 넘길 때 화면이 미끄러지는 시간(ms) */
const SLIDE_MS = 220;

/** 영상 미리 보기를 다시 그리는 간격(ms). 옛 액정처럼 뚝뚝 끊겨 보인다. */
const VIDEO_FRAME_MS = 110;

/** 로딩 화면을 적어도 이만큼(ms) 보여 준다 (빨리 끝나도 글자와 막대가 한 번은 읽히게) */
const BOOT_MIN_MS = 1200;
/** 로딩 중 노이즈를 새로 뿌리는 간격(ms) */
const NOISE_FRAME_MS = 50;
/** 신호가 잡혀 그림이 자리 잡기까지(ms) */
const SIGNAL_MS = 950;
/** 진행 막대가 다 찬 뒤 신호가 잡히기 전까지 머무는 시간(ms) */
const FULL_HOLD_MS = 180;

/** 로딩 진행 몫: 3D 모델 0.5, 지금 콘텐츠 그림 0.4, 최소 시간 0.1 */
function bootTarget(viewReady: boolean, pictureReady: boolean, elapsed: number): number {
  return (viewReady ? 0.5 : 0) + (pictureReady ? 0.4 : 0) + 0.1 * Math.min(1, elapsed / BOOT_MIN_MS);
}

/** 화면 양옆에 그리는 넘기기 화살표 (오른쪽 화살표 모양. 왼쪽은 뒤집는다) */
const ARROW_ROWS = ['#', '##', '###', '####', '#####', '####', '###', '##', '#'];

function savedPosition(count: number): number {
  try {
    const value = Number(sessionStorage.getItem(POSITION_KEY));
    return Number.isInteger(value) ? clampIndex(value, count) : 0;
  } catch {
    return 0;
  }
}

function savePosition(index: number): void {
  try {
    sessionStorage.setItem(POSITION_KEY, String(index));
  } catch {
    // 저장소를 못 쓰면 돌아올 때 첫 콘텐츠에서 시작한다.
  }
}

/** 미리 보기 원본(그림·영상)을 불러온다. 픽셀을 읽으므로 모두 CORS로 받는다 (리소스는 R2, 썸네일은 YouTube에 있다). */
function loadSource(preview: CutPreview): Promise<HTMLImageElement | HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    if (preview.kind === 'video') {
      const video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, autoplay: true, playsInline: true });
      video.crossOrigin = 'anonymous';
      video.addEventListener('loadeddata', () => resolve(video), { once: true });
      video.addEventListener('error', () => reject(new Error('video')), { once: true });
      video.src = previewFileUrl(preview.asset);
      void video.play().catch(() => {});
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.addEventListener('load', () => resolve(image), { once: true });
    if (preview.kind === 'youtube') {
      const { large, fallback } = youtubeThumbnails(preview.videoId);
      image.addEventListener(
        'error',
        () => {
          image.addEventListener('error', () => reject(new Error('image')), { once: true });
          image.src = fallback;
        },
        { once: true },
      );
      image.src = large;
    } else {
      image.addEventListener('error', () => reject(new Error('image')), { once: true });
      image.src = previewFileUrl(preview.asset);
    }
  });
}

/** 빈 화면 대신 보여 줄 마스크: 성긴 체크 무늬 */
function placeholderMask(): Uint8Array {
  const mask = new Uint8Array(LCD_WIDTH * LCD_HEIGHT);
  for (let y = 0; y < LCD_HEIGHT; y++)
    for (let x = 0; x < LCD_WIDTH; x++) mask[y * LCD_WIDTH + x] = (x >> 2) % 2 === (y >> 2) % 2 && (x + y) % 2 === 0 ? 1 : 0;
  return mask;
}

/** 그림·영상 한 장면을 액정 해상도로 줄여 어두운/빈 픽셀 마스크로 만든다. */
function sourceToMask(source: HTMLImageElement | HTMLVideoElement, scratch: CanvasRenderingContext2D): Uint8Array {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth || source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight || source.height;
  if (!width || !height) return placeholderMask();
  const crop = coverCrop(width, height, LCD_WIDTH, LCD_HEIGHT);
  scratch.clearRect(0, 0, LCD_WIDTH, LCD_HEIGHT);
  scratch.imageSmoothingQuality = 'high';
  scratch.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, LCD_WIDTH, LCD_HEIGHT);
  try {
    return ditherToLcd(scratch.getImageData(0, 0, LCD_WIDTH, LCD_HEIGHT).data, LCD_WIDTH, LCD_HEIGHT);
  } catch {
    // 다른 출처 그림이라 픽셀을 못 읽으면 무늬로 대신한다.
    return placeholderMask();
  }
}

/** 화면에 보이지 않는 버튼. 3D 모델의 버튼과 같은 일을 하며, 스크린 리더와 Tab 키가 쓴다. */
function hiddenButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  return button;
}

/**
 * 메인 페이지의 휴대용 게임기 보기: three.js로 만든 게임기 3D 모델(`handheld/graphics/`)을 책상 위에 비스듬히 눕혀 두고,
 * 그 액정에 콘텐츠 미리 보기를 띄운다. 미리 보기는 액정 해상도(160 × 144)로 줄여 어두운 픽셀과 빈 픽셀로만 그린다.
 * 십자 버튼·B·화면 밀기·휠·화살표 키로 콘텐츠를 넘기고, 화면·A·START·Enter로 그 콘텐츠로 간다.
 * 3D 모델 코드는 이 보기를 열 때 따로 내려받는다. 돌려주는 함수를 부르면 입력·영상 갱신·렌더러를 멈춘다.
 */
export function showHandheld(root: HTMLElement): HomeViewHandle {
  const contents: CutContent[] = newestFirst(loadContents(contentsData));
  const count = contents.length;

  const stage = document.createElement('nav');
  stage.className = 'handheld-stage';
  stage.setAttribute('aria-label', '콘텐츠');

  const titleText = loadPageTitle(contentsData).replace(/\n/g, ' ');
  const heading = document.createElement('h1');
  heading.className = 'handheld-a11y';
  heading.textContent = titleText;
  const titleCanvas = createRansomCanvas(titleText, { letterSize: 72 });

  // 스크린 리더·키보드용: 지금 콘텐츠로 가는 링크와 버튼들 (보이지 않는다)
  const screenLink = document.createElement('a');
  const controls = {
    prev: hiddenButton('이전 콘텐츠'),
    next: hiddenButton('다음 콘텐츠'),
    first: hiddenButton('처음 콘텐츠'),
  };
  const a11y = document.createElement('div');
  a11y.className = 'handheld-a11y';
  a11y.append(heading, screenLink, controls.prev, controls.next, controls.first);
  stage.append(a11y);

  // 가로 화면 전용 (2026-12-10 사용자 요청): 장면은 늘 4:3 틀(`.handheld-frame`, 옛 CRT 비율)에 그리고, 비율이 다른 가로 화면은 둘레를 어둡게 둔다.
  // 세로 화면에서는 장면 대신 휴대폰을 가로로 돌리라는 그림(`.handheld-rotate`, 글 없음)만 보인다 (틀이 숨어 3D는 그리지 않는다).
  const frameBox = document.createElement('div');
  frameBox.className = 'handheld-frame';
  stage.append(frameBox, rotateHint());

  // 액정 텍스처: 픽셀 하나를 LCD_TEXEL 칸으로 키워 격자와 그림자를 넣는다.
  const lcd = document.createElement('canvas');
  lcd.width = LCD_WIDTH * LCD_TEXEL;
  lcd.height = LCD_HEIGHT * LCD_TEXEL;
  const lcdContext = lcd.getContext('2d');
  const pixels = lcdContext?.createImageData(lcd.width, lcd.height);
  const background = lcdBackground(LCD_WIDTH, LCD_HEIGHT);

  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = LCD_WIDTH;
  scratchCanvas.height = LCD_HEIGHT;
  const scratch = scratchCanvas.getContext('2d', { willReadFrequently: true });

  const masks = new Map<number, Uint8Array>();
  const sources = new Map<number, Promise<HTMLImageElement | HTMLVideoElement | null>>();
  const blank = new Uint8Array(LCD_WIDTH * LCD_HEIGHT);

  let view: HandheldView | null = null;
  let index = count > 0 ? savedPosition(count) : 0;
  let slide: { from: number; direction: number; startTime: number } | null = null;
  let frame = 0;
  let videoTimer = 0;
  let disposed = false;
  /** 콘텐츠 틀이 화면을 덮은 동안 (`suspend`~`resume`): 그리기·영상·입력을 멈춘다. */
  let suspended = false;
  // 로딩 화면 (2026-12-06 사용자 요청): 3D 모델과 지금 콘텐츠 미리 보기가 준비될 때까지 신호 없는 TV처럼 페이지 전체를
  // 화이트 노이즈로 덮고 가운데에 LOADING과 진행 막대를 띄운다. 다 되면 신호가 잡히며 노이즈가 걷히고 밑의 3D 장면이 나온다
  // (`staticScreen.ts`). 카메라는 처음부터 지금 구도에 있다.
  let booting = true;
  const bootStart = performance.now();
  let bootTimer = 0;
  /** 막대에 보이는 진행 몫 (목표를 천천히 따라간다) */
  let bootShown = 0;
  /** 막대가 다 찬 때 */
  let bootFullAt = 0;
  /** 신호가 잡히기 시작한 때 (0이면 아직 로딩 중) */
  let signalStart = 0;
  let viewSettled = false;
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 노이즈 덮개: 알갱이 하나를 `STATIC_GRAIN` CSS 픽셀로 키워 보이게 줄인 캔버스
  const staticCanvas = document.createElement('canvas');
  staticCanvas.className = 'handheld-static';
  staticCanvas.setAttribute('aria-hidden', 'true');
  const staticContext = staticCanvas.getContext('2d');
  let staticPixels: ImageData | null = null;
  let staticFrame = 0;
  let staticTimer = 0;
  /**
   * 노이즈 한 장을 그린다. 로딩 중(`coverage` 없음)이면 글자와 막대를 노이즈 속에 비치고,
   * 신호가 잡히는 중이면 `coverage` 몫만 남기고 걷는다.
   */
  const paintStatic = (now: number, coverage?: number) => {
    if (!staticContext) return;
    const width = Math.max(1, Math.ceil(window.innerWidth / STATIC_GRAIN));
    const height = Math.max(1, Math.ceil(window.innerHeight / STATIC_GRAIN));
    if (!staticPixels || staticPixels.width !== width || staticPixels.height !== height) {
      staticCanvas.width = width;
      staticCanvas.height = height;
      staticPixels = staticContext.createImageData(width, height);
    }
    const band = (now - bootStart) * 0.04;
    drawStatic(staticPixels.data, width, height, Math.random, band);
    if (coverage === undefined) {
      // 글자 세기는 프레임마다 흔들고, 가끔은 거의 꺼져 신호가 잠깐 끊긴 듯 보인다.
      const strength = Math.random() < 0.08 ? 0.15 : 0.45 + Math.random() * 0.4;
      drawLoading(staticPixels.data, width, height, bootShown, Math.random, strength);
    } else {
      dissolveStatic(staticPixels.data, width, height, coverage, Math.random, band * 3);
    }
    staticContext.putImageData(staticPixels, 0, 0);
  };

  const setPixel = (mask: Uint8Array, x: number, y: number, dark: boolean) => {
    if (x >= 0 && x < LCD_WIDTH && y >= 0 && y < LCD_HEIGHT) mask[y * LCD_WIDTH + x] = dark ? 1 : 0;
  };
  /** 넘길 콘텐츠가 있는 쪽에 화살표를 얹는다. 둘레는 빈 픽셀로 비워 그림 위에서도 보이게 한다. */
  const drawArrows = (mask: Uint8Array) => {
    const top = Math.round(LCD_HEIGHT / 2 - ARROW_ROWS.length / 2);
    const sides: [boolean, number][] = [
      [index > 0, -1],
      [index < count - 1, 1],
    ];
    for (const [show, side] of sides) {
      if (!show) continue;
      for (const pass of ['clear', 'ink'] as const) {
        ARROW_ROWS.forEach((row, r) => {
          for (let c = 0; c < row.length; c++) {
            const x = side > 0 ? LCD_WIDTH - 4 - row.length + c : 3 + row.length - 1 - c;
            if (pass === 'ink') setPixel(mask, x, top + r, true);
            else for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setPixel(mask, x + dx, top + r + dy, false);
          }
        });
      }
    }
  };

  /** 지금 화면(넘기는 중이면 옛 화면과 새 화면을 나란히)을 액정 텍스처로 칠한다. */
  const paint = (now: number) => {
    if (!lcdContext || !pixels) return;
    const current = masks.get(index) ?? blank;
    let composed: Uint8Array;
    if (slide) {
      const t = Math.min(1, (now - slide.startTime) / SLIDE_MS);
      const eased = 1 - (1 - t) ** 3;
      const previous = masks.get(slide.from) ?? blank;
      const shift = Math.round(eased * LCD_WIDTH);
      composed = new Uint8Array(current.length);
      for (let y = 0; y < LCD_HEIGHT; y++) {
        for (let x = 0; x < LCD_WIDTH; x++) {
          // 다음 콘텐츠는 오른쪽에서, 이전 콘텐츠는 왼쪽에서 들어온다.
          const sx = slide.direction > 0 ? x + shift : x - shift;
          composed[y * LCD_WIDTH + x] =
            sx >= 0 && sx < LCD_WIDTH
              ? previous[y * LCD_WIDTH + sx]
              : current[y * LCD_WIDTH + (slide.direction > 0 ? sx - LCD_WIDTH : sx + LCD_WIDTH)];
        }
      }
      if (t >= 1) slide = null;
    } else {
      composed = Uint8Array.from(current);
    }
    drawArrows(composed);
    paintLcd(composed, LCD_WIDTH, LCD_HEIGHT, background, pixels.data);
    lcdContext.putImageData(pixels, 0, 0);
    view?.lcdChanged();
  };

  const tick = (now: number) => {
    paint(now);
    frame = slide ? requestAnimationFrame(tick) : 0;
  };
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  /** CRT 모니터 화면에 지금 콘텐츠의 미리 보기를 컬러 그대로 띄운다 (아직 안 왔으면 온 뒤에) */
  const showOnMonitor = () => {
    const shown = index;
    const loading = sources.get(shown);
    if (!loading) return view?.showOnMonitor(null);
    void loading.then((source) => {
      if (!disposed && shown === index) view?.showOnMonitor(source);
    });
  };

  /** 지금 화면이 영상이면 일정한 간격으로 장면을 다시 읽어 그린다. */
  const playVideo = () => {
    window.clearInterval(videoTimer);
    videoTimer = 0;
    const shown = index;
    void sources.get(shown)?.then((source) => {
      if (disposed || suspended || shown !== index || !(source instanceof HTMLVideoElement) || !scratch) return;
      void source.play().catch(() => {});
      videoTimer = window.setInterval(() => {
        masks.set(shown, sourceToMask(source, scratch));
        view?.monitorFrameChanged();
        redraw();
      }, VIDEO_FRAME_MS);
    });
  };

  /** 그 콘텐츠의 미리 보기를 불러와 마스크를 만든다. 한 번 불러온 것은 다시 쓴다. */
  const prepare = (i: number) => {
    if (i < 0 || i >= count || sources.has(i) || !scratch) return;
    const loading = loadSource(contents[i].preview)
      .then((source) => {
        if (disposed) return null;
        masks.set(i, sourceToMask(source, scratch));
        if (i === index) {
          bootStep();
          redraw();
          if (source instanceof HTMLVideoElement) playVideo();
        }
        return source;
      })
      .catch(() => {
        masks.set(i, placeholderMask());
        if (i === index) {
          bootStep();
          redraw();
        }
        return null;
      });
    sources.set(i, loading);
  };

  const updateLink = () => {
    const content = contents[index];
    if (!content) {
      screenLink.removeAttribute('href');
      screenLink.textContent = '';
      return;
    }
    const { href, external } = targetLink(content.open);
    screenLink.href = href;
    screenLink.textContent = content.title;
    if (external) {
      screenLink.target = '_blank';
      screenLink.rel = 'noopener noreferrer';
    } else {
      screenLink.removeAttribute('target');
      screenLink.removeAttribute('rel');
    }
  };

  /** 로딩 중 한 번 (타이머와 준비가 하나 끝날 때마다): 노이즈를 새로 뿌리고 막대를 목표 쪽으로 채운다. 다 차면 잠깐 머문 뒤 신호를 잡는다. */
  function bootStep(): void {
    if (disposed || !booting || signalStart) return;
    const now = performance.now();
    const pictureReady = count === 0 || masks.has(index);
    const target = bootTarget(viewSettled, pictureReady, now - bootStart);
    bootShown = Math.min(target, bootShown + Math.max(0.004, (target - bootShown) * 0.18));
    if (target >= 1 && bootShown >= 0.999) {
      bootShown = 1;
      bootFullAt ||= now;
      if (now - bootFullAt >= FULL_HOLD_MS) {
        startSignal(now);
        return;
      }
    }
    paintStatic(now);
  }

  /** 신호가 잡힌다: 장면은 제자리에 둔 채 노이즈가 알갱이째 성글어져 걷힌다 (움직임 줄이기면 바로 장면). */
  function startSignal(now: number): void {
    window.clearInterval(bootTimer);
    view?.setPaused(suspended);
    if (reduceMotion) {
      endSignal();
      return;
    }
    signalStart = now;
    const step = (time: number) => {
      if (disposed) return;
      const t = (time - signalStart) / SIGNAL_MS;
      if (t >= 1) {
        endSignal();
        return;
      }
      paintStatic(time, signalCoverage(t));
      staticFrame = requestAnimationFrame(step);
    };
    staticCanvas.style.background = 'transparent';
    staticFrame = requestAnimationFrame(step);
    // 프레임이 넘어가지 않는 기기에서도 덮개는 반드시 걷는다.
    staticTimer = window.setTimeout(endSignal, SIGNAL_MS + 400);
  }

  /** 장면이 자리 잡았다: 덮개를 걷고 입력을 받는다. */
  function endSignal(): void {
    if (!booting) return;
    signalStart = 0;
    booting = false;
    cancelAnimationFrame(staticFrame);
    window.clearTimeout(staticTimer);
    staticCanvas.remove();
  }

  const goTo = (next: number) => {
    const clamped = clampIndex(next, count);
    if (booting || count === 0 || clamped === index) return;
    slide = { from: index, direction: Math.sign(clamped - index), startTime: performance.now() };
    index = clamped;
    savePosition(index);
    updateLink();
    prepare(index);
    prepare(index + 1);
    prepare(index - 1);
    playVideo();
    showOnMonitor();
    redraw();
  };
  const open = () => {
    if (!booting && count > 0) screenLink.click();
  };

  /** 게임기의 각 버튼이 하는 일 */
  const ACTIONS: Record<HandheldControl, () => void> = {
    left: () => goTo(index - 1),
    up: () => goTo(index - 1),
    b: () => goTo(index - 1),
    right: () => goTo(index + 1),
    down: () => goTo(index + 1),
    select: () => goTo(0),
    a: open,
    start: open,
    screen: open,
  };

  controls.prev.addEventListener('click', () => {
    view?.flash('left');
    ACTIONS.left();
  });
  controls.next.addEventListener('click', () => {
    view?.flash('right');
    ACTIONS.right();
  });
  controls.first.addEventListener('click', () => {
    view?.flash('select');
    ACTIONS.select();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (suspended) return;
    const keys: Record<string, [HandheldControl, () => void]> = {
      ArrowLeft: ['left', ACTIONS.left],
      ArrowUp: ['up', ACTIONS.up],
      ArrowRight: ['right', ACTIONS.right],
      ArrowDown: ['down', ACTIONS.down],
      Home: ['select', ACTIONS.select],
      End: ['right', () => goTo(count - 1)],
    };
    const entry = keys[event.key];
    if (entry) {
      event.preventDefault();
      view?.flash(entry[0]);
      entry[1]();
      return;
    }
    // 링크나 버튼에 포커스가 없을 때 Enter는 A 버튼이다.
    const focused = document.activeElement;
    if (event.key === 'Enter' && !(focused instanceof HTMLButtonElement) && focused !== screenLink) {
      event.preventDefault();
      view?.flash('a');
      open();
    }
  };

  // 휠: 한 칸에 하나씩. 트랙패드처럼 잘게 오는 값은 모아서 넘긴다.
  let wheelSum = 0;
  let wheelLock = 0;
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1;
    wheelSum += (Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit;
    if (Math.abs(wheelSum) < 50 || performance.now() < wheelLock) return;
    goTo(index + Math.sign(wheelSum));
    wheelSum = 0;
    wheelLock = performance.now() + SLIDE_MS;
  };

  stage.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  // 로딩이 끝날 때까지 페이지 전체를 노이즈 덮개로 가린다.
  paintStatic(bootStart);
  bootTimer = window.setInterval(bootStep, NOISE_FRAME_MS);

  root.replaceChildren(stage, staticCanvas);
  root.hidden = false;
  updateLink();
  prepare(index);
  prepare(index + 1);
  prepare(index - 1);
  playVideo();
  redraw();

  // 3D 모델(three.js)은 따로 내려받는다. WebGL을 못 쓰면 액정 그림만 평면으로 보여 준다.
  void import('./handheld/graphics/handheldView')
    .then(({ createHandheldView }) => {
      if (disposed) return;
      view = createHandheldView(frameBox, {
        lcdCanvas: lcd,
        titleCanvas,
        title: titleText,
        onPress: (control) => ACTIONS[control](),
        onSwipe: (direction) => goTo(index - direction),
      });
      view.lcdChanged();
      showOnMonitor();
      // 덮개가 다 가린 동안은 첫 장면 한 장만 그리고 멈춘다 (신호가 잡힐 때 다시 그린다).
      view.setPaused(booting || suspended);
      viewSettled = true;
      bootStep();
    })
    .catch(() => {
      if (disposed) return;
      lcd.className = 'handheld-flat';
      lcd.addEventListener('click', open);
      stage.append(lcd);
      viewSettled = true;
      bootStep();
    });

  const pauseVideos = () => {
    for (const loading of sources.values())
      void loading.then((source) => {
        if (source instanceof HTMLVideoElement) source.pause();
      });
  };

  /** 콘텐츠 틀이 덮었다: 3D 그리기와 영상만 멈추고 모델·텍스처·미리 보기는 메모리에 둔다. */
  const suspend = () => {
    if (suspended) return;
    suspended = true;
    view?.setPaused(true);
    window.clearInterval(videoTimer);
    videoTimer = 0;
    pauseVideos();
  };

  /**
   * 콘텐츠에서 돌아왔다: 리소스는 그대로라 로딩 없이, 로딩 끝의 "신호가 잡히는" 연출만 다시 보여 주며 장면을 드러낸다
   * (2026-12-08 사용자 결정: 짧은 노이즈 전환). 첫 로딩이 아직 안 끝났으면 그 로딩을 그대로 잇는다.
   */
  const resume = () => {
    if (!suspended) return;
    suspended = false;
    playVideo();
    if (booting) {
      // 첫 로딩 중: 덮개가 다 가린 동안은 멈춘 채, 신호가 잡히는 중이면 다시 그린다.
      view?.setPaused(signalStart === 0);
      return;
    }
    booting = true;
    bootShown = 1;
    const now = performance.now();
    root.append(staticCanvas);
    paintStatic(now, signalCoverage(0));
    startSignal(now);
  };

  const dispose = () => {
    disposed = true;
    window.removeEventListener('keydown', onKeyDown);
    window.clearInterval(videoTimer);
    window.clearInterval(bootTimer);
    cancelAnimationFrame(staticFrame);
    window.clearTimeout(staticTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    view?.dispose();
    view = null;
    pauseVideos();
  };

  return { dispose, suspend, resume };
}

/** 세로 화면에서 보이는 "가로로 돌리세요" 그림: 휴대폰 윤곽이 세로에서 가로로 돈다. 글은 쓰지 않는다 (CSS `.handheld-rotate`) */
function rotateHint(): HTMLElement {
  const hint = document.createElement('div');
  hint.className = 'handheld-rotate';
  hint.setAttribute('aria-hidden', 'true');
  hint.innerHTML = `<svg viewBox="-60 -60 120 120" width="120" height="120">
    <path class="handheld-rotate-arrow" d="M -38 -30 A 48 48 0 0 1 30 -38" />
    <path class="handheld-rotate-arrow" d="M 22 -46 L 31 -38 L 20 -31" />
    <g class="handheld-rotate-phone"><rect x="-16" y="-28" width="32" height="56" rx="6" /><line x1="-6" y1="22" x2="6" y2="22" /></g>
  </svg>`;
  return hint;
}
