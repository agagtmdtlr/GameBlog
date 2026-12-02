import { showHomePage } from './home/homePage';
import './style.css';

/**
 * 주소에 `?scene=<id>`가 있으면 엔진(`engine/`)을 만들고 콘텐츠(`content/`)의 그 씬을 올린다.
 * `?game=<id>`가 있으면 엔진 없이 미니 게임(`games/`)을 연다.
 * 둘 다 없으면 메인 페이지(코믹 프레임이나 카드 목록, `home/`)를 보여 준다. 메인 페이지는 엔진·씬·게임 코드를 내려받지 않는다.
 * 씬·미니 게임과 메인 페이지(콘텐츠 id `home`, 게임기 보기의 후처리 값, 2026-12-02 사용자 결정)에는 셰이더 편집기(`editor/`, 위쪽 설정 버튼 ⚙, `&edit`, ` 키)를 붙인다. 개발 서버에서는 값을 `tuning.json`에,
 * 배포 사이트에서는 보는 사람의 브라우저에 남긴다. 편집기 패널은 처음 열 때 내려받는다.
 */
async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('game');
  if (gameId !== null) {
    const { findGame } = await import('./games');
    const game = findGame(gameId);
    if (game) {
      document.documentElement.classList.add('is-game');
      const root = document.getElementById('play') as HTMLElement;
      root.hidden = false;
      game.start(root);
      void import('./editor').then((editor) => editor.installEditor());
      return;
    }
  }
  const sceneId = params.get('scene');
  if (sceneId === null) {
    document.documentElement.classList.add('is-home');
    showHomePage(document.getElementById('home') as HTMLElement);
    void import('./editor').then((editor) => editor.installEditor('home'));
    return;
  }
  const [{ findScene }, { App }] = await Promise.all([import('./content'), import('./engine/app')]);
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const app = App.create(canvas);
  if (!app) return;
  app.load(findScene(sceneId));
  app.start();
  void import('./editor').then((editor) => editor.installEditor());
}

void main();

// 개발 서버에서만: 로컬 시험 자리의 리소스를 쓰는 중이면 화면 구석에 알린다 (lib/assets/devBadge.ts).
if (import.meta.env.DEV) void import('./lib/assets/devBadge').then((badge) => badge.showLocalAssetBadge());
