import { showHomePage } from './home/homePage';
import { isInContentFrame, routeHomeLinksToParent } from './lib/contentFrame';
import { showFrameCounter } from './lib/frameMeter';
import { showStartError } from './lib/gameShell';
import './style.css';

/** 편집기를 붙인다. 배포 빌드에서는 이 갈래가 빠져 편집기 코드가 번들에 들지 않는다. */
const installEditor = (contentId?: string): void => {
  if (import.meta.env.DEV) void import('./editor').then((editor) => editor.installEditor(contentId));
};

/**
 * 주소에 `?scene=<id>`가 있으면 엔진(`engine/`)을 만들고 콘텐츠(`content/`)의 그 씬을 올린다.
 * `?game=<id>`가 있으면 엔진 없이 미니 게임(`games/`)을 연다.
 * 둘 다 없으면 메인 페이지(코믹 프레임이나 카드 목록, `home/`)를 보여 준다. 메인 페이지는 엔진·씬·게임 코드를 내려받지 않는다.
 * 개발 서버에서는 씬·미니 게임과 메인 페이지(콘텐츠 id `home`, 게임기 보기의 후처리 값, 2026-12-02 사용자 결정)에
 * 셰이더 편집기(`editor/`, 위쪽 설정 버튼 ⚙, `&edit`, ` 키)를 붙이고 값은 `tuning.json`에 저장한다.
 * 메인 페이지에서 연 씬·미니 게임은 메인 페이지 위의 콘텐츠 틀(iframe, `home/contentFrame.ts`)에서 이 함수가 다시 돈다.
 * 틀 안에서는 "메인으로" 링크가 페이지를 옮기지 않고 부모에게 알려, 메모리에 남은 메인 페이지로 바로 돌아간다.
 * 배포 사이트에는 편집기를 붙이지 않는다 (2026-12-04 사용자 결정: 편집 환경은 개발 서버 전용). 편집기 패널은 처음 열 때 내려받는다.
 */
async function main(): Promise<void> {
  // 메인 페이지·씬·미니 게임 모두 왼쪽 위에 지금 프레임 수를 띄운다 (2026-12-06 사용자 요청, 배포 사이트에도).
  showFrameCounter();
  if (isInContentFrame()) routeHomeLinksToParent();
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('game');
  if (gameId !== null) {
    const { findGame } = await import('./games');
    const game = findGame(gameId);
    if (game) {
      document.documentElement.classList.add('is-game');
      const root = document.getElementById('play') as HTMLElement;
      root.hidden = false;
      try {
        game.start(root);
      } catch (error) {
        // WebGL2가 없거나 그래픽을 만들지 못하면 게임 자리에 안내를 띄운다 (씬은 engine/app.ts가 같은 말로 띄운다).
        showStartError(root, error);
      }
      installEditor();
      return;
    }
  }
  const sceneId = params.get('scene');
  if (sceneId === null) {
    document.documentElement.classList.add('is-home');
    showHomePage(document.getElementById('home') as HTMLElement);
    installEditor('home');
    return;
  }
  const [{ findScene }, { App }] = await Promise.all([import('./content'), import('./engine/app')]);
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const app = App.create(canvas);
  if (!app) return;
  app.load(findScene(sceneId));
  app.start();
  installEditor();
}

void main();

// 개발 서버에서만: 로컬 시험 자리의 리소스를 쓰는 중이면 화면 구석에 알린다 (lib/assets/devBadge.ts).
if (import.meta.env.DEV) void import('./lib/assets/devBadge').then((badge) => badge.showLocalAssetBadge());
