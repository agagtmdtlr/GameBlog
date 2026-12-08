import { storageKey } from '../lib/storage/namespace';
import { showCardList } from './cardListPage';
import { showComicPage } from './comicPage';
import { installContentFrame } from './contentFrame';
import { createCredits } from './credits';
import { showHandheld } from './handheldPage';

/** 메인 페이지 보기: 휴대용 게임기(`handheld`, 기본), 코믹 프레임(`comic`), 아치형 카드 목록(`cards`) */
export type HomeView = 'handheld' | 'comic' | 'cards';

/**
 * 보여 줄 보기. 전환 버튼을 누를 때마다 이 순서로 돈다. 보기가 하나면 버튼을 그리지 않는다.
 * 카드 목록(`cards`)과 코믹 프레임(`comic`)은 2026-12-02 사용자 요청으로 숨겼다 (메인 페이지는 게임기 하나만).
 * 코드는 남겨 두었으니 이 목록에 다시 넣으면 돌아온다.
 */
const VIEW_ORDER: readonly HomeView[] = ['handheld'];

/** 띄운 보기를 다루는 손잡이. 콘텐츠 틀이 덮은 동안 멈추고(`suspend`) 닫히면 다시 그린다(`resume`). */
export interface HomeViewHandle {
  dispose(): void;
  suspend?(): void;
  resume?(): void;
}

const SHOW_VIEW: Record<HomeView, (root: HTMLElement) => HomeViewHandle> = {
  handheld: showHandheld,
  cards: (root) => ({ dispose: showCardList(root) }),
  comic: (root) => ({ dispose: showComicPage(root) }),
};

const nextView = (view: HomeView): HomeView => VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length];

const VIEW_KEY = storageKey('gameblog.homeView');
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * 전환 버튼에 그리는 그림: 바꿀 보기의 모양. 게임기는 화면과 버튼이 있는 몸체,
 * 카드 목록은 부채꼴로 편 카드 셋, 코믹 프레임은 사선으로 나눈 컷.
 */
const VIEW_ICONS: Record<HomeView, string[]> = {
  handheld: ['M6 2.5h12v19H6Z', 'M8.5 5h7v6.5h-7Z', 'M8.5 16.5h3.5 M10.25 14.75v3.5', 'M15.5 15.2v.1 M14.2 17.4v.1'],
  cards: ['M3.2 9.6 7.6 8.4 10 17.2 5.6 18.4Z', 'M9.5 5h5v9.5h-5Z', 'M16.4 8.4 20.8 9.6 18.4 18.4 14 17.2Z'],
  comic: ['M3.5 3.5h17v17h-17Z', 'M3.5 11h17', 'M12 3.5 10.5 11', 'M9 11 13 20.5'],
};

const VIEW_LABELS: Record<HomeView, string> = {
  handheld: '게임기로 보기',
  cards: '카드 목록으로 보기',
  comic: '코믹 프레임으로 보기',
};

function savedView(): HomeView {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    return VIEW_ORDER.find((view) => view === saved) ?? 'handheld';
  } catch {
    return 'handheld';
  }
}

function saveView(view: HomeView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // 저장소를 못 쓰면 다음에 기본 보기로 연다.
  }
}

function drawIcon(button: HTMLButtonElement, view: HomeView): void {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of VIEW_ICONS[view]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  button.replaceChildren(svg);
}

/**
 * 메인 페이지. `VIEW_ORDER`의 보기 가운데 고른 보기를 그리고, 보기가 둘 이상이면 구석의 버튼으로 차례로 바꾼다.
 * 고른 보기는 이 브라우저에 기억해 다음에 열 때 그대로 쓴다. 기억한 보기가 숨긴 보기면 첫 보기(게임기)로 연다.
 * 씬·미니 게임은 콘텐츠 틀(`contentFrame.ts`)에 띄우고 이 페이지는 메모리에 남긴다.
 */
export function showHomePage(root: HTMLElement): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'home-view-toggle';

  let view = savedView();
  let handle: HomeViewHandle = { dispose: () => {} };
  // 남의 저작물 저작권 표시 (오른쪽 아래 ©, 2026-12-04 사용자 요청). 보기가 화면을 비우므로 보기마다 다시 붙인다.
  const credits = createCredits();

  const show = (next: HomeView) => {
    handle.dispose();
    view = next;
    handle = SHOW_VIEW[view](root);
    root.append(...credits.nodes);
    if (VIEW_ORDER.length < 2) return;
    const other = nextView(view);
    drawIcon(button, other);
    button.setAttribute('aria-label', VIEW_LABELS[other]);
    button.title = VIEW_LABELS[other];
    root.append(button);
  };

  button.addEventListener('click', () => {
    const next = nextView(view);
    saveView(next);
    show(next);
    button.focus({ preventScroll: true });
  });

  show(view);
  // 콘텐츠는 페이지를 옮기지 않고 위에 띄워, 돌아오면 이 보기를 로딩 없이 다시 보여 준다.
  installContentFrame({
    suspend: () => handle.suspend?.(),
    resume: () => handle.resume?.(),
  });
}
