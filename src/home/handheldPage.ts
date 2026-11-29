import { createRansomCanvas } from '../lib/ransomText';
import { clampIndex } from './cardArc';
import { type CutContent, type CutPreview, loadContents, loadPageTitle, newestFirst, targetLink, youtubeThumbnails } from './comicContents';
import contentsData from './contents.json';
import { LCD_HEIGHT, LCD_WIDTH, coverCrop, ditherToLcd } from './lcdDither';
import { previewFileUrl } from './previewMedia';

/** 마지막으로 화면에 띄운 콘텐츠. 콘텐츠에 들어갔다가 돌아오면 그 콘텐츠에서 다시 시작한다. */
const POSITION_KEY = 'gameblog.handheldIndex';

/** 어두운 픽셀 색 (RGBA). 빈 픽셀은 투명해 액정 바탕색이 비친다. */
const INK: readonly [number, number, number, number] = [24, 36, 16, 235];

/** 콘텐츠를 넘길 때 화면이 미끄러지는 시간(ms) */
const SLIDE_MS = 220;

/** 영상 미리 보기를 다시 그리는 간격(ms). 옛 액정처럼 뚝뚝 끊겨 보인다. */
const VIDEO_FRAME_MS = 110;

/** 이만큼(px) 넘게 움직여야 누르기가 아니라 밀기로 본다. */
const SWIPE_THRESHOLD = 24;

/** 화면 양옆에 그리는 넘기기 화살표 (가운데 줄 기준, 오른쪽 화살표 모양. 왼쪽은 뒤집는다) */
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

/** 미리 보기 원본(그림·영상)을 불러온다. YouTube 썸네일은 CORS로 받아야 픽셀을 읽을 수 있다. */
function loadSource(preview: CutPreview): Promise<HTMLImageElement | HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    if (preview.kind === 'video') {
      const video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, autoplay: true, playsInline: true });
      video.addEventListener('loadeddata', () => resolve(video), { once: true });
      video.addEventListener('error', () => reject(new Error('video')), { once: true });
      video.src = previewFileUrl(preview.file);
      void video.play().catch(() => {});
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.addEventListener('load', () => resolve(image), { once: true });
    if (preview.kind === 'youtube') {
      const { large, fallback } = youtubeThumbnails(preview.videoId);
      image.crossOrigin = 'anonymous';
      image.addEventListener('error', () => {
        image.addEventListener('error', () => reject(new Error('image')), { once: true });
        image.src = fallback;
      }, { once: true });
      image.src = large;
    } else {
      image.addEventListener('error', () => reject(new Error('image')), { once: true });
      image.src = previewFileUrl(preview.file);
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

function pressable(className: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.title = label;
  return button;
}

function part(className: string, tag = 'span'): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

/**
 * 납작한 요소에 두께를 준다: 같은 모양의 옆면 층을 뒤(-z)로 겹겹이 쌓는다.
 * 층 사이 간격과 개수는 CSS(`--depth`)가 아니라 여기서 정하고, 색은 `.handheld-layer`의 부모 클래스별 CSS가 정한다.
 */
function extrude(element: HTMLElement, layers: number): HTMLElement {
  for (let i = 1; i <= layers; i++) {
    const layer = part('handheld-layer');
    layer.style.setProperty('--k', String(i / layers));
    element.append(layer);
  }
  return element;
}

/**
 * 메인 페이지의 휴대용 게임기 보기: 화면 가운데 게임기를 두고, 그 액정에 콘텐츠 미리 보기를 띄운다.
 * 미리 보기는 액정 해상도(160 × 144)로 줄여 어두운 픽셀과 빈 픽셀로만 그린다 (`lcdDither.ts`).
 * 십자 버튼·B·화면 밀기·휠·화살표 키로 콘텐츠를 넘기고, 화면·A·START·Enter로 그 콘텐츠로 간다.
 * 돌려주는 함수를 부르면 입력과 영상 갱신을 멈춘다.
 */
export function showHandheld(root: HTMLElement): () => void {
  const contents: CutContent[] = newestFirst(loadContents(contentsData));
  const count = contents.length;

  const stage = part('handheld-stage', 'nav');
  stage.setAttribute('aria-label', '콘텐츠');
  const device = part('handheld');

  // 바닥 그림자와 몸체 두께, 위 테두리 홈과 전원 스위치 자리
  const body = extrude(part('handheld-body'), 10);
  device.append(part('handheld-shadow'), body, part('handheld-ridge'), part('handheld-switch'));

  // 화면 테두리, 전원 불빛, 액정
  const bezel = part('handheld-bezel');
  const screenLink = document.createElement('a');
  screenLink.className = 'handheld-screen';
  screenLink.draggable = false;
  const lcd = document.createElement('canvas');
  lcd.width = LCD_WIDTH;
  lcd.height = LCD_HEIGHT;
  lcd.setAttribute('aria-hidden', 'true');
  screenLink.append(lcd);
  bezel.append(part('handheld-stripes'), part('handheld-led'), screenLink);

  // 회사 상표 자리에는 이 블로그의 오림 글자 제목을 붙인다.
  const titleText = loadPageTitle(contentsData).replace(/\n/g, ' ');
  const title = createRansomCanvas(titleText, { letterSize: 72 });
  title.setAttribute('aria-label', titleText);
  const badge = part('handheld-title', 'h1');
  badge.append(title);

  const dpad = part('handheld-dpad');
  const dpadButtons = {
    up: pressable('handheld-dpad-up', '이전 콘텐츠'),
    down: pressable('handheld-dpad-down', '다음 콘텐츠'),
    left: pressable('handheld-dpad-left', '이전 콘텐츠'),
    right: pressable('handheld-dpad-right', '다음 콘텐츠'),
  };
  const cross = part('handheld-dpad-cross');
  cross.append(extrude(part('handheld-dpad-bar is-vertical'), 6), extrude(part('handheld-dpad-bar is-horizontal'), 6), part('handheld-dpad-dimple'));
  dpad.append(cross, ...Object.values(dpadButtons));

  const buttonB = extrude(pressable('handheld-button is-b', '이전 콘텐츠'), 6);
  const buttonA = extrude(pressable('handheld-button is-a', '콘텐츠 열기'), 6);
  const select = extrude(pressable('handheld-pill is-select', '처음 콘텐츠'), 4);
  const start = extrude(pressable('handheld-pill is-start', '콘텐츠 열기'), 4);
  const speaker = part('handheld-speaker');
  for (let i = 0; i < 6; i++) speaker.append(part('handheld-slot'));

  device.append(bezel, badge, dpad, buttonB, buttonA, select, start, speaker);
  stage.append(device);

  // 액정 그리기: 마스크를 어두운 픽셀로 칠하고, 넘길 때는 옛 화면과 새 화면을 나란히 밀어 넣는다.
  const lcdContext = lcd.getContext('2d');
  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = LCD_WIDTH;
  scratchCanvas.height = LCD_HEIGHT;
  const scratch = scratchCanvas.getContext('2d', { willReadFrequently: true });
  const pixels = lcdContext?.createImageData(LCD_WIDTH, LCD_HEIGHT);

  const masks = new Map<number, Uint8Array>();
  const sources = new Map<number, Promise<HTMLImageElement | HTMLVideoElement | null>>();
  const blank = new Uint8Array(LCD_WIDTH * LCD_HEIGHT);

  let index = count > 0 ? savedPosition(count) : 0;
  let slide: { from: number; direction: number; startTime: number } | null = null;
  let frame = 0;
  let videoTimer = 0;
  let disposed = false;

  const arrowPixel = (x: number, y: number, dark: boolean, mask: Uint8Array) => {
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
            if (pass === 'ink') arrowPixel(x, top + r, true, mask);
            else for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) arrowPixel(x + dx, top + r + dy, false, mask);
          }
        });
      }
    }
  };

  const paint = (now: number) => {
    if (!lcdContext || !pixels) return;
    const current = masks.get(index) ?? blank;
    let composed = current;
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
          const value =
            sx >= 0 && sx < LCD_WIDTH
              ? previous[y * LCD_WIDTH + sx]
              : current[y * LCD_WIDTH + (slide.direction > 0 ? sx - LCD_WIDTH : sx + LCD_WIDTH)];
          composed[y * LCD_WIDTH + x] = value;
        }
      }
      if (t >= 1) slide = null;
    } else {
      composed = Uint8Array.from(current);
    }
    drawArrows(composed);
    const data = pixels.data;
    for (let i = 0; i < composed.length; i++) {
      const o = i * 4;
      if (composed[i]) {
        data[o] = INK[0];
        data[o + 1] = INK[1];
        data[o + 2] = INK[2];
        data[o + 3] = INK[3];
      } else data[o + 3] = 0;
    }
    lcdContext.putImageData(pixels, 0, 0);
  };

  const tick = (now: number) => {
    paint(now);
    frame = slide ? requestAnimationFrame(tick) : 0;
  };
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  /** 그 콘텐츠의 미리 보기를 불러와 마스크를 만든다. 한 번 불러온 것은 다시 쓴다. */
  const prepare = (i: number) => {
    if (i < 0 || i >= count || sources.has(i) || !scratch) return;
    const loading = loadSource(contents[i].preview)
      .then((source) => {
        if (disposed) return null;
        masks.set(i, sourceToMask(source, scratch));
        if (i === index) {
          redraw();
          if (source instanceof HTMLVideoElement) playVideo();
        }
        return source;
      })
      .catch(() => {
        masks.set(i, placeholderMask());
        if (i === index) redraw();
        return null;
      });
    sources.set(i, loading);
  };

  /** 지금 화면이 영상이면 일정한 간격으로 장면을 다시 읽어 그린다. */
  const playVideo = () => {
    window.clearInterval(videoTimer);
    videoTimer = 0;
    const shown = index;
    void sources.get(shown)?.then((source) => {
      if (disposed || shown !== index || !(source instanceof HTMLVideoElement) || !scratch) return;
      void source.play().catch(() => {});
      videoTimer = window.setInterval(() => {
        masks.set(shown, sourceToMask(source, scratch));
        redraw();
      }, VIDEO_FRAME_MS);
    });
  };

  const updateLink = () => {
    const content = contents[index];
    if (!content) {
      screenLink.removeAttribute('href');
      return;
    }
    const { href, external } = targetLink(content.open);
    screenLink.href = href;
    screenLink.title = content.title;
    screenLink.setAttribute('aria-label', content.title);
    if (external) {
      screenLink.target = '_blank';
      screenLink.rel = 'noopener noreferrer';
    } else {
      screenLink.removeAttribute('target');
      screenLink.removeAttribute('rel');
    }
  };

  const goTo = (next: number) => {
    const clamped = clampIndex(next, count);
    if (count === 0 || clamped === index) return;
    slide = { from: index, direction: Math.sign(clamped - index), startTime: performance.now() };
    index = clamped;
    savePosition(index);
    updateLink();
    prepare(index);
    prepare(index + 1);
    prepare(index - 1);
    playVideo();
    redraw();
  };
  const open = () => {
    if (count > 0) screenLink.click();
  };

  // 누른 버튼은 잠깐 눌린 모양을 보여 준다 (키로 눌렀을 때도).
  const flash = (button: HTMLElement) => {
    button.classList.add('is-pressed');
    window.setTimeout(() => button.classList.remove('is-pressed'), 140);
  };
  const press = (button: HTMLElement, action: () => void) => {
    button.addEventListener('click', () => {
      flash(button);
      action();
    });
  };
  press(dpadButtons.left, () => goTo(index - 1));
  press(dpadButtons.up, () => goTo(index - 1));
  press(dpadButtons.right, () => goTo(index + 1));
  press(dpadButtons.down, () => goTo(index + 1));
  press(buttonB, () => goTo(index - 1));
  press(select, () => goTo(0));
  press(buttonA, open);
  press(start, open);

  const onKeyDown = (event: KeyboardEvent) => {
    const keys: Record<string, [HTMLElement, () => void]> = {
      ArrowLeft: [dpadButtons.left, () => goTo(index - 1)],
      ArrowUp: [dpadButtons.up, () => goTo(index - 1)],
      ArrowRight: [dpadButtons.right, () => goTo(index + 1)],
      ArrowDown: [dpadButtons.down, () => goTo(index + 1)],
      Home: [select, () => goTo(0)],
      End: [dpadButtons.right, () => goTo(count - 1)],
    };
    const entry = keys[event.key];
    if (entry) {
      event.preventDefault();
      flash(entry[0]);
      entry[1]();
      return;
    }
    // 화면 링크나 버튼에 포커스가 없을 때 Enter는 A 버튼이다.
    if (event.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement) && document.activeElement !== screenLink) {
      event.preventDefault();
      flash(buttonA);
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

  // 화면 밀기: 좌우로 밀면 넘기고, 민 뒤의 누르기는 버린다.
  let swipe: { id: number; x: number; y: number } | null = null;
  let suppressClick = false;
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    suppressClick = false;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      suppressClick = true;
      goTo(index - Math.sign(dx));
    }
  };
  const onScreenClick = (event: MouseEvent) => {
    if (suppressClick || count === 0) {
      suppressClick = false;
      event.preventDefault();
    }
  };

  screenLink.addEventListener('pointerdown', onPointerDown);
  screenLink.addEventListener('pointerup', onPointerUp);
  screenLink.addEventListener('pointercancel', () => (swipe = null));
  screenLink.addEventListener('click', onScreenClick);
  stage.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  root.replaceChildren(stage);
  root.hidden = false;
  updateLink();
  prepare(index);
  prepare(index + 1);
  prepare(index - 1);
  playVideo();
  redraw();

  return () => {
    disposed = true;
    window.removeEventListener('keydown', onKeyDown);
    window.clearInterval(videoTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    for (const loading of sources.values())
      void loading.then((source) => {
        if (source instanceof HTMLVideoElement) source.pause();
      });
  };
}
