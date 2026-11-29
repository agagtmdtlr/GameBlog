/**
 * 셰이더 편집기 (개발 서버 전용, docs/analysis/tuningEditor.md "편집기 쓰는 법").
 * 왼쪽에는 콘텐츠가 그대로 돌고, 오른쪽 패널에 셰이더 페이지를 한 장씩 보여 준다.
 * 주소에 `&edit`를 붙이거나 `` ` `` 키로 열고 닫는다. `main.ts`가 `import.meta.env.DEV`일 때만 불러온다.
 *
 * 편집기는 콘텐츠를 모르고 공용 튜닝 등록부(`lib/tuning/`)만 본다. 콘텐츠 id는 주소의 `?game=`이나 `?scene=`이다.
 */
import { findTuning, onTuningsChanged } from '../lib/tuning';
import { EditorPanel } from './panel';
import { clampPanelWidth, contentIdOf, readEditorState, writeEditorState } from './state';
import './editor.css';

const WIDTH_KEY = 'gameblog.tuningEditor.width';
const TOGGLE_KEY = 'Backquote';
const PAGE_KEYS: Record<string, number> = { BracketLeft: -1, BracketRight: 1, PageUp: -1, PageDown: 1 };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function readWidth(): number {
  try {
    return Number(localStorage.getItem(WIDTH_KEY) ?? NaN);
  } catch {
    return NaN;
  }
}

function storeWidth(width: number): void {
  try {
    localStorage.setItem(WIDTH_KEY, String(width));
  } catch {
    // 저장소를 못 쓰면 다음에 기본 폭으로 연다.
  }
}

/** 편집기를 설치한다. 주소에 `&edit`가 있으면 바로 연다. */
export function installEditor(): void {
  const contentId = contentIdOf(location.search);
  let panel: EditorPanel | null = null;
  let width = clampPanelWidth(readWidth(), window.innerWidth);
  let stopRegistry: (() => void) | null = null;
  /** 패널에서 누른 채 끄는 중인지 (끄는 동안 엔진의 마우스 시점 돌리기를 막는다) */
  let dragging = false;
  /** 닫을 때 보던 페이지. ` 키로 다시 열면 그 페이지부터 */
  let lastPage: string | null = null;

  const updateUrl = () => {
    history.replaceState(history.state, '', writeEditorState(location.href, { open: panel !== null, shader: panel?.page ?? null }));
  };

  const applyWidth = () => {
    document.documentElement.style.setProperty('--te-width', `${width}px`);
  };

  const open = (wantedPage: string | null) => {
    if (panel) return;
    panel = new EditorPanel(contentId, () => updateUrl());
    const root = panel.root;
    // 패널 안의 입력이 게임(창·문서에 건 키·마우스 듣기)으로 가지 않게 막는다.
    for (const type of ['keydown', 'keyup', 'wheel', 'mousemove', 'pointerdown', 'touchstart', 'touchmove', 'click', 'contextmenu']) {
      root.addEventListener(type, (event) => {
        if (type === 'keydown') onPanelKey(event as KeyboardEvent);
        if (type === 'pointerdown') dragging = true;
        event.stopPropagation();
      });
    }
    setupResizer(root.querySelector('.te-resizer') as HTMLElement);
    document.body.append(root);
    document.documentElement.classList.add('is-editing');
    applyWidth();
    panel.attach(contentId ? (findTuning(contentId) ?? null) : null, wantedPage);
    panel.start();
    stopRegistry = onTuningsChanged(() => {
      if (panel && contentId) panel.attach(findTuning(contentId) ?? null, panel.page);
    });
    updateUrl();
    window.dispatchEvent(new Event('resize'));
  };

  const close = () => {
    if (!panel) return;
    stopRegistry?.();
    stopRegistry = null;
    lastPage = panel.page;
    panel.dispose();
    panel = null;
    document.documentElement.classList.remove('is-editing');
    updateUrl();
    window.dispatchEvent(new Event('resize'));
  };

  const onPanelKey = (event: KeyboardEvent) => {
    if (event.code === TOGGLE_KEY && !isTyping(event.target)) {
      event.preventDefault();
      close();
      return;
    }
    const step = PAGE_KEYS[event.code];
    if (step !== undefined && !isTyping(event.target)) {
      event.preventDefault();
      panel?.step(step);
    }
  };

  const setupResizer = (handle: HTMLElement) => {
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const move = (e: PointerEvent) => {
        width = clampPanelWidth(window.innerWidth - e.clientX, window.innerWidth);
        applyWidth();
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        storeWidth(width);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
  };

  window.addEventListener('keydown', (event) => {
    if (event.code !== TOGGLE_KEY || isTyping(event.target) || event.repeat) return;
    if (panel) close();
    else open(lastPage);
  });
  // 패널에서 누른 채 밖으로 끌어도 엔진이 마우스 끌기를 시점 돌리기로 받지 않게 한다 (lil-gui는 pointermove를 쓴다).
  window.addEventListener('mousemove', (event) => dragging && event.stopPropagation(), true);
  window.addEventListener('pointerup', () => (dragging = false), true);
  window.addEventListener('resize', () => {
    const next = clampPanelWidth(width, window.innerWidth);
    if (next !== width) {
      width = next;
      applyWidth();
    }
  });

  const state = readEditorState(location.search);
  if (state.open) open(state.shader);
}
