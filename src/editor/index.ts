/**
 * 셰이더 편집기 (docs/tools/editor.md "편집기 쓰는 법").
 * 왼쪽에는 콘텐츠가 그대로 돌고, 오른쪽 패널에 셰이더 페이지를 한 장씩 보여 준다.
 * 콘텐츠 위쪽의 설정 버튼(⚙), 주소의 `&edit`, `` ` `` 키로 열고 닫는다. 개발 서버에만 붙고(2026-12-04 사용자 결정,
 * 배포 빌드는 `main.ts`가 불러오지 않는다), 값은 콘텐츠 폴더의 `tuning.json` 파일에 저장한다.
 * 패널(`panel.ts`, lil-gui 포함)은 처음 열 때 내려받는다.
 *
 * 편집기는 콘텐츠를 모르고 공용 튜닝 등록부(`lib/tuning/`)만 본다. 콘텐츠 id는 주소의 `?content=`이고,
 * 메인 페이지는 `home`을 넘긴다 (게임기 보기를 그릴 때 튜닝이 등록된다).
 */
import { storageKey } from '../lib/storage/namespace';
import { findEditScene, onEditScenesChanged, setEditorOpen, type PlaceTool } from '../lib/editable';
import { placedInLayoutApp } from '../lib/sceneObjects';
import { findTuning, onTuningsChanged } from '../lib/tuning';
import type { EditorPanel } from './panel';
import { clampPanelWidth, contentIdOf, layoutAppHref, readEditorState, writeEditorState, type EditorUrlState } from './state';
import './editor.css';

const WIDTH_KEY = storageKey('gameblog.tuningEditor.width');
const TOGGLE_KEY = 'Backquote';
const PAGE_KEYS: Record<string, number> = { BracketLeft: -1, BracketRight: 1, PageUp: -1, PageDown: 1 };

/** 설정 버튼의 톱니 그림 */
const GEAR_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="12" cy="12" r="3.2"/>' +
  '<path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>' +
  '<circle cx="12" cy="12" r="6.6"/></svg>';

const PLACE_KEYS: Readonly<Record<string, PlaceTool>> = { KeyW: 'move', KeyE: 'turn', KeyR: 'scale' };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** 실행 취소(-1)·다시 하기(1) 단축키인지. 글 입력칸에서는 브라우저의 실행 취소에 맡긴다. */
function undoKey(event: KeyboardEvent): -1 | 1 | 0 {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return 0;
  if (event.code === 'KeyZ') return event.shiftKey ? 1 : -1;
  if (event.code === 'KeyY' && !event.shiftKey) return 1;
  return 0;
}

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

export interface EditorOptions {
  /** 값이 바뀌고 이만큼(ms) 더 바뀌지 않으면 저장한다 (배치 앱). 없으면 저장 단추로만 */
  readonly autoSave?: number;
  /** 파일에 저장한 뒤 부른다 */
  readonly onSaved?: () => void;
  /**
   * 오브젝트 자리·카메라 구도를 여기서 바꿀지. 없으면 배치 앱에 올라간 콘텐츠는 끄고(재질만) 나머지는 켠다 (결정 L8).
   * 배치 앱은 켠다.
   */
  readonly placement?: boolean;
}

/** 설치한 편집기를 밖에서 부르는 손잡이 */
export interface EditorHandle {
  /** 저장 안 한 값을 정리하고(자동 저장은 바로 저장, 아니면 묻는다) 같은 창에서 `href`로 넘어간다. 머물기로 하면 넘어가지 않는다 */
  leaveTo(href: string): Promise<void>;
}

/** 편집기를 설치한다. 주소에 `&edit`가 있으면 바로 연다. `contentId`를 안 주면 주소에서 읽는다. */
export function installEditor(contentId: string | null = contentIdOf(location.search), options: EditorOptions = {}): EditorHandle {
  let panel: EditorPanel | null = null;
  let width = clampPanelWidth(readWidth(), window.innerWidth);
  let stopRegistry: (() => void) | null = null;
  let stopScenes: (() => void) | null = null;
  /** 패널에서 누른 채 끄는 중인지 (끄는 동안 엔진의 마우스 시점 돌리기를 막는다) */
  let dragging = false;
  /** 닫을 때 보던 페이지. ` 키로 다시 열면 그 페이지부터 */
  let lastPage: string | null = null;
  /** 패널 모듈을 내려받는 중 */
  let opening = false;
  let leaving = false;
  const leaveTo = async (href: string) => {
    if (leaving) return;
    leaving = true;
    try {
      if (panel && !(await panel.settleBeforeLeave())) return;
      location.assign(new URL(href, location.href).href);
    } finally {
      leaving = false;
    }
  };
  const launcher = createLauncher(() => (panel ? close() : void open(lastPage)));

  const updateUrl = () => {
    const state: EditorUrlState = { open: panel !== null, shader: panel?.page ?? null };
    if (panel?.mode === 'objects') state.mode = 'objects';
    if (panel?.object) state.object = panel.object;
    history.replaceState(history.state, '', writeEditorState(location.href, state));
  };

  const applyWidth = () => {
    document.documentElement.style.setProperty('--te-width', `${width}px`);
  };

  const open = async (wantedPage: string | null, initial: Pick<EditorUrlState, 'mode' | 'object'> = {}) => {
    if (panel || opening) return;
    opening = true;
    const { EditorPanel } = await import('./panel').finally(() => (opening = false));
    if (panel) return;
    const placement = options.placement ?? !placedInLayoutApp(contentId);
    panel = new EditorPanel(contentId, () => updateUrl(), options.autoSave ?? null, options.onSaved ?? null, placement);
    launcher.setAttribute('aria-pressed', 'true');
    const root = panel.root;
    // 패널 안의 입력이 게임(창·문서에 건 키·마우스 듣기)으로 가지 않게 막는다.
    for (const type of ['keydown', 'keyup', 'wheel', 'mousemove', 'pointerdown', 'click', 'contextmenu']) {
      root.addEventListener(type, (event) => {
        if (type === 'keydown') onPanelKey(event as KeyboardEvent);
        if (type === 'pointerdown') dragging = true;
        event.stopPropagation();
      });
    }
    setupResizer(root.querySelector('.te-resizer') as HTMLElement);
    // 배치 앱에 올라간 콘텐츠는 실제 화면 편집기에서 배치 앱으로 넘어갈 수 있다 (배치 앱 쪽은 작업 화면 단추 줄에 반대 단추)
    if (!options.placement && contentId && placedInLayoutApp(contentId)) {
      panel.addTool('배치 앱으로', '같은 창에서 배치 조정 앱을 연다. 저장 안 한 값은 저장할지 먼저 묻는다', () => void leaveTo(layoutAppHref(contentId)));
    }
    document.body.append(root);
    document.documentElement.classList.add('is-editing');
    // 콘텐츠가 숨긴 마우스(엔진의 포인터 잠금)를 풀어 패널과 화면을 누를 수 있게 한다.
    setEditorOpen(true);
    applyWidth();
    panel.attach(contentId ? (findTuning(contentId) ?? null) : null, wantedPage);
    panel.start();
    stopRegistry = onTuningsChanged(() => {
      if (panel && contentId) panel.attach(findTuning(contentId) ?? null, panel.page);
    });
    // 오브젝트 모드: 콘텐츠가 올린 편집 장면 (메인 페이지는 보기를 바꾸면 내려가고 다시 올라온다)
    panel.attachScene(contentId ? (findEditScene(contentId) ?? null) : null, initial.object ?? null);
    if (initial.mode === 'objects') panel.setMode('objects');
    stopScenes = onEditScenesChanged(() => {
      if (panel && contentId) panel.attachScene(findEditScene(contentId) ?? null);
    });
    updateUrl();
    window.dispatchEvent(new Event('resize'));
  };

  const close = () => {
    if (!panel) return;
    stopRegistry?.();
    stopRegistry = null;
    stopScenes?.();
    stopScenes = null;
    lastPage = panel.page;
    panel.dispose();
    panel = null;
    launcher.setAttribute('aria-pressed', 'false');
    document.documentElement.classList.remove('is-editing');
    setEditorOpen(false);
    updateUrl();
    window.dispatchEvent(new Event('resize'));
  };

  /** 편집기 단축키 (패널 안팎 공통). 처리했으면 `true` */
  const editorKey = (event: KeyboardEvent): boolean => {
    if (!panel) return false;
    const undo = undoKey(event);
    if (undo) {
      event.preventDefault();
      if (undo < 0) panel.undo();
      else panel.redo();
      return true;
    }
    if (event.code === 'Escape' && !isTyping(event.target) && panel.clearSelection()) {
      event.preventDefault();
      return true;
    }
    // 오브젝트 모드의 카메라: F 고른 것 보기, 자유 카메라 날기 (오른쪽 버튼을 누른 채 WASD·Q·E)
    if (!isTyping(event.target) && panel.cameraKey(event, true)) {
      event.preventDefault();
      return true;
    }
    // 오브젝트 모드의 끌기 도구: W 옮기기, E 돌리기, R 크기 (콘텐츠의 WASD로 가지 않는다)
    const tool = PLACE_KEYS[event.code];
    if (tool && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target) && panel.setPlaceTool(tool)) {
      event.preventDefault();
      return true;
    }
    return false;
  };

  const onPanelKey = (event: KeyboardEvent) => {
    if (editorKey(event)) return;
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

  window.addEventListener(
    'keydown',
    (event) => {
      // 콘텐츠가 같은 키(Esc는 일시 정지)를 받기 전에 편집기가 먼저 받는다.
      if (editorKey(event)) event.stopImmediatePropagation();
    },
    true,
  );
  // 자유 카메라 날기 키를 뗀다 (누를 때 받은 키는 콘텐츠로 보내지 않는다)
  window.addEventListener(
    'keyup',
    (event) => {
      if (panel?.cameraKey(event, false)) event.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener('keydown', (event) => {
    if (event.code !== TOGGLE_KEY || isTyping(event.target) || event.repeat) return;
    if (panel) close();
    else void open(lastPage);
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

  // 설정 버튼은 셰이더 페이지가 있는 콘텐츠에만 보인다 (2048처럼 없으면 숨김). 튜닝이 늦게 등록돼도 따라간다.
  const showLauncher = () => (launcher.hidden = !(contentId && findTuning(contentId)));
  showLauncher();
  onTuningsChanged(showLauncher);
  document.body.append(launcher);

  const state = readEditorState(location.search);
  if (state.open) void open(state.shader, { mode: state.mode, object: state.object });
  return { leaveTo };
}

/** 콘텐츠 위쪽의 설정 버튼(⚙). 누르면 편집기를 열고 닫는다. */
function createLauncher(onClick: () => void): HTMLButtonElement {
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'te-launch';
  launcher.title = '설정 (` 키)';
  launcher.setAttribute('aria-label', '설정');
  launcher.setAttribute('aria-pressed', 'false');
  launcher.innerHTML = GEAR_ICON;
  launcher.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  // 누르는 것이 게임 조작(끌기·시점 돌리기)으로 가지 않게 한다.
  for (const type of ['pointerdown', 'mousedown']) launcher.addEventListener(type, (event) => event.stopPropagation());
  return launcher;
}
