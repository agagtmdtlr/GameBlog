import { createRansomCanvas } from '../lib/ransomText';
import { storageKey } from '../lib/storage/namespace';
import { type ArcLayout, arcLayout, cardPose, clampIndex, rubberBand, snapIndex } from './cardArc';
import { type CutContent, type CutTarget, loadContents, loadPageTitle, newestFirst, targetLink } from './comicContents';
import contentsData from './contents.json';
import { previewElement } from './previewMedia';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 마지막으로 포커스한 카드. 콘텐츠에 들어갔다가 돌아오면 그 카드에서 다시 시작한다. */
const POSITION_KEY = storageKey('gameblog.cardIndex');

/** 이만큼(px) 넘게 움직여야 누르기가 아니라 끌기로 본다. */
const DRAG_THRESHOLD = 6;

/** 휠을 멈추고 이만큼(ms) 지나면 가까운 카드에 맞춘다. */
const WHEEL_SETTLE_MS = 140;

/**
 * 카드 모서리 표시: 가는 곳의 종류를 그림으로 알린다 (타로 카드의 무늬 자리).
 * 씬은 고리 행성, 미니 게임은 네 갈래 별, YouTube는 재생 삼각형, 외부 주소는 화살표다.
 */
const MARK_PATHS: Record<CutTarget['kind'], string> = {
  scene: 'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11Z M2.5 14.5c2.5 2 16.5-3 19-7',
  game: 'M12 2.5 14.2 9.8 21.5 12 14.2 14.2 12 21.5 9.8 14.2 2.5 12 9.8 9.8Z',
  youtube: 'M7.5 4.5 19.5 12 7.5 19.5Z',
  url: 'M5 19 19 5 M9 5h10v10',
};

function cardMark(kind: CutTarget['kind'], corner: 'top' | 'bottom'): HTMLElement {
  const mark = document.createElement('span');
  mark.className = `arc-card-mark is-${corner}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', MARK_PATHS[kind]);
  svg.append(path);
  mark.append(svg);
  return mark;
}

function cardElement(content: CutContent): HTMLAnchorElement {
  const card = document.createElement('a');
  card.className = `arc-card is-${content.open.kind}`;
  const { href, external } = targetLink(content.open);
  card.href = href;
  card.title = content.title;
  card.setAttribute('aria-label', content.title);
  card.draggable = false;
  if (external) {
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
  }
  const art = document.createElement('span');
  art.className = 'arc-card-art';
  art.append(previewElement(content.preview, content.title), cardMark(content.open.kind, 'top'), cardMark(content.open.kind, 'bottom'));
  card.append(art);
  return card;
}

function savedPosition(count: number): number {
  try {
    const value = Number(sessionStorage.getItem(POSITION_KEY));
    return Number.isInteger(value) ? clampIndex(value, count) : 0;
  } catch {
    return 0;
  }
}

/**
 * 메인 페이지의 카드 목록 보기: 콘텐츠를 타로 카드 꼴로 호를 따라 늘어놓고 가운데 카드를 포커스한다.
 * 나머지 카드는 어둡게 덮는다. 마우스 휠·가로 끌기(터치 포함)·화살표 키로 넘기고, 포커스 카드를 누르면 그 콘텐츠로 간다.
 * 옆 카드를 누르면 그 카드로 넘어간다. 최근에 더한 콘텐츠가 맨 앞(왼쪽 끝)이다.
 * 배치 계산은 `cardArc.ts`에 있다. 돌려주는 함수를 부르면 입력과 화면 크기 감시를 멈춘다.
 */
export function showCardList(root: HTMLElement): () => void {
  const contents = newestFirst(loadContents(contentsData));
  const count = contents.length;

  const stage = document.createElement('nav');
  stage.className = 'card-list';
  stage.setAttribute('aria-label', '콘텐츠');

  const header = document.createElement('h1');
  header.className = 'card-list-title';
  const titleText = loadPageTitle(contentsData).replace(/\n/g, ' ');
  const title = createRansomCanvas(titleText, { letterSize: 72 });
  title.setAttribute('aria-label', titleText);
  header.append(title);

  const cards = contents.map(cardElement);
  stage.append(header, ...cards);

  let layout: ArcLayout = arcLayout(1, 1);
  /** 지금 그리는 자리(카드 번호, 소수 가능)와 가려는 자리 */
  let position = savedPosition(count);
  let target = position;
  let focused = -1;

  const render = () => {
    const { cardWidth, cardHeight } = layout;
    cards.forEach((card, i) => {
      const pose = cardPose(i - position, layout);
      card.style.transform =
        `translate(${(pose.x - cardWidth / 2).toFixed(2)}px, ${(pose.y - cardHeight / 2).toFixed(2)}px) ` +
        `rotate(${pose.angle.toFixed(4)}rad) scale(${pose.scale.toFixed(4)})`;
      card.style.zIndex = String(pose.z);
      card.style.visibility = pose.visible ? '' : 'hidden';
      card.style.setProperty('--dim', pose.dim.toFixed(3));
    });
    const nearest = clampIndex(Math.round(position), count);
    if (nearest !== focused) {
      cards[focused]?.classList.remove('is-focused');
      cards[focused]?.removeAttribute('aria-current');
      focused = nearest;
      cards[focused]?.classList.add('is-focused');
      cards[focused]?.setAttribute('aria-current', 'true');
    }
  };

  // 가려는 자리로 부드럽게 다가간다. 움직일 것이 없으면 프레임을 멈춘다.
  let frame = 0;
  let lastTime = 0;
  let dragging = false;
  const tick = (now: number) => {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    if (!dragging) {
      position += (target - position) * (1 - Math.exp(-dt * 11));
      if (Math.abs(target - position) < 0.0008) position = target;
    }
    render();
    frame = dragging || position !== target ? requestAnimationFrame(tick) : 0;
  };
  const animate = () => {
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const goTo = (index: number) => {
    target = clampIndex(index, count);
    try {
      sessionStorage.setItem(POSITION_KEY, String(target));
    } catch {
      // 저장소를 못 쓰면 돌아올 때 처음 카드에서 시작한다.
    }
    animate();
  };

  const place = () => {
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (width === 0 || height === 0) return;
    layout = arcLayout(width, height);
    stage.style.setProperty('--card-w', `${layout.cardWidth}px`);
    for (const card of cards) {
      card.style.width = `${layout.cardWidth}px`;
      card.style.height = `${layout.cardHeight}px`;
    }
    // 제목은 포커스 카드 위의 빈 곳에 맞춘다.
    header.style.height = `${Math.max(0, layout.centerY - layout.cardHeight / 2) * 0.78}px`;
    render();
  };

  // 휠: 마우스 휠은 한 칸에 카드 하나, 트랙패드처럼 잘게 오는 값은 따라가다가 멈추면 가까운 카드에 맞춘다.
  let wheelTimer = 0;
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1;
    const delta = (Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit;
    if (delta === 0) return;
    window.clearTimeout(wheelTimer);
    if (Math.abs(delta) >= 50) {
      // 여러 칸이 한 이벤트로 합쳐 오면(한 칸 ≈ 100) 그만큼 넘긴다.
      goTo(Math.round(target) + Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) / 100)));
      return;
    }
    target = rubberBand(target + delta / (layout.cardWidth * 0.82), count);
    animate();
    wheelTimer = window.setTimeout(() => goTo(Math.round(target)), WHEEL_SETTLE_MS);
  };

  // 끌기: 문턱을 넘기 전에는 누르기로 두어 링크가 그대로 열리게 하고, 넘으면 카드를 따라 움직인다.
  // 마우스·펜은 포인터 이벤트로, 손가락은 터치 이벤트로 받는다. 휴대폰 브라우저와 앱 안 브라우저마다
  // 터치를 포인터 이벤트로 넘겨주는 방식이 달라, 터치를 쓸 수 있으면 터치 이벤트를 쓴다.
  const touchInput = 'ontouchstart' in window;
  let drag: { id: number; startX: number; startPosition: number; lastX: number; lastTime: number; velocity: number } | null = null;
  let suppressClick = false;
  const spacing = () => layout.cardWidth * 0.82;

  const dragStart = (id: number, x: number, time: number) => {
    if (drag) return;
    suppressClick = false;
    drag = { id, startX: x, startPosition: position, lastX: x, lastTime: time, velocity: 0 };
  };
  /** 끌기를 시작했으면 true. 포인터는 이때 붙잡는다. */
  const dragMove = (id: number, x: number, time: number, onStart?: () => void): boolean => {
    if (!drag || id !== drag.id) return false;
    const dx = x - drag.startX;
    if (!dragging) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return false;
      dragging = true;
      onStart?.();
      stage.classList.add('is-dragging');
      window.clearTimeout(wheelTimer);
    }
    const dt = (time - drag.lastTime) / 1000;
    if (dt > 0) {
      const velocity = -(x - drag.lastX) / spacing() / dt;
      drag.velocity = drag.velocity * 0.6 + velocity * 0.4;
    }
    drag.lastX = x;
    drag.lastTime = time;
    position = target = rubberBand(drag.startPosition - dx / spacing(), count);
    animate();
    return true;
  };
  const dragEnd = (id: number, time: number) => {
    if (!drag || id !== drag.id) return;
    // 손을 멈췄다 놓으면 튕기지 않는다.
    const velocity = time - drag.lastTime > 90 ? 0 : drag.velocity;
    drag = null;
    if (!dragging) return;
    dragging = false;
    suppressClick = true;
    stage.classList.remove('is-dragging');
    goTo(snapIndex(position, velocity, count));
  };

  const isTouchPointer = (event: PointerEvent) => touchInput && event.pointerType === 'touch';
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || isTouchPointer(event)) return;
    dragStart(event.pointerId, event.clientX, event.timeStamp);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (isTouchPointer(event)) return;
    dragMove(event.pointerId, event.clientX, event.timeStamp, () => {
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // 이미 놓인 포인터면 붙잡지 않아도 된다.
      }
    });
  };
  const onPointerUp = (event: PointerEvent) => {
    if (isTouchPointer(event)) return;
    dragEnd(event.pointerId, event.timeStamp);
  };

  // 터치: 손가락 하나만 따라간다. 좌우로 끄는 동안에는 브라우저의 스크롤·뒤로 가기 몸짓을 막는다.
  const onTouchStart = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (event.touches.length === 1 && touch) dragStart(touch.identifier, touch.clientX, event.timeStamp);
  };
  const onTouchMove = (event: TouchEvent) => {
    for (const touch of Array.from(event.changedTouches)) {
      if (dragMove(touch.identifier, touch.clientX, event.timeStamp) && event.cancelable) event.preventDefault();
    }
  };
  const onTouchEnd = (event: TouchEvent) => {
    for (const touch of Array.from(event.changedTouches)) dragEnd(touch.identifier, event.timeStamp);
  };

  // 끌고 난 뒤의 누르기는 버린다. 옆 카드를 누르면 열지 않고 그 카드로 넘어간다.
  const onClick = (event: MouseEvent) => {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const index = cards.findIndex((card) => card.contains(event.target as Node));
    if (index >= 0 && index !== Math.round(target)) {
      event.preventDefault();
      goTo(index);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const jump = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : undefined;
    if (step === undefined && jump === undefined) return;
    event.preventDefault();
    const next = clampIndex(jump ?? Math.round(target) + (step ?? 0), count);
    goTo(next);
    if (cards.includes(document.activeElement as HTMLAnchorElement)) cards[next].focus({ preventScroll: true });
  };

  // 탭으로 카드를 고르면 그 카드로 넘어간다. 마우스로 누를 때 생기는 포커스는 누르기(onClick)가 맡는다.
  // 숨은 넘침 영역이 스크롤되지 않게 되돌린다.
  const onFocusIn = (event: FocusEvent) => {
    const card = event.target as HTMLAnchorElement;
    const index = cards.indexOf(card);
    if (index >= 0 && index !== Math.round(target) && card.matches(':focus-visible')) goTo(index);
  };
  const onScroll = () => {
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
  };

  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchmove', onTouchMove, { passive: false });
  stage.addEventListener('touchend', onTouchEnd);
  stage.addEventListener('touchcancel', onTouchEnd);
  stage.addEventListener('click', onClick, true);
  stage.addEventListener('focusin', onFocusIn);
  stage.addEventListener('scroll', onScroll);
  window.addEventListener('keydown', onKeyDown);

  root.replaceChildren(stage);
  root.hidden = false;
  place();
  const observer = new ResizeObserver(place);
  observer.observe(root);

  return () => {
    observer.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.clearTimeout(wheelTimer);
    cancelAnimationFrame(frame);
    frame = 0;
  };
}
