import { showCardList } from './cardListPage';
import { showComicPage } from './comicPage';
import { showHandheld } from './handheldPage';

/** 메인 페이지 보기: 휴대용 게임기(`handheld`, 기본), 코믹 프레임(`comic`), 아치형 카드 목록(`cards`) */
export type HomeView = 'handheld' | 'comic' | 'cards';

/** 전환 버튼을 누를 때마다 이 순서로 돈다. */
const VIEW_ORDER: readonly HomeView[] = ['handheld', 'cards', 'comic'];

const SHOW_VIEW: Record<HomeView, (root: HTMLElement) => () => void> = {
  handheld: showHandheld,
  cards: showCardList,
  comic: showComicPage,
};

const nextView = (view: HomeView): HomeView => VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length];

const VIEW_KEY = 'gameblog.homeView';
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
 * 메인 페이지. 게임기·카드 목록·코믹 프레임 가운데 고른 보기를 그리고, 구석의 버튼으로 차례로 바꾼다.
 * 고른 보기는 이 브라우저에 기억해 다음에 열 때 그대로 쓴다.
 */
export function showHomePage(root: HTMLElement): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'home-view-toggle';

  let view = savedView();
  let dispose = () => {};

  const show = (next: HomeView) => {
    dispose();
    view = next;
    dispose = SHOW_VIEW[view](root);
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
}
