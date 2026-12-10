import { HOME_CONTENT_ID } from '../lib/contentFrame';
import { installContentFrame } from '../lib/contentFrame/overlay';
import type { ContentDefinition } from '../runtime/content';
import { createCredits } from './credits';
import { showHandheld } from './handheldPage';

/**
 * 메인 페이지: 진입 콘텐츠 (docs/plans/contentRuntime.md "메인 페이지는 진입 콘텐츠"). 주소에 `?content=`가 없으면 연다.
 * 다른 콘텐츠와 같은 실행 틀에서 돌고, 다른 점은 길잡이 모듈 "링크 지도"(`lib/linkMap`)와 콘텐츠 틀(`lib/contentFrame/overlay.ts`)을 쓰는 것이다.
 *
 * - 그리기: 층 대신 게임기 장면을 실행 틀의 렌더러(`graphics.webgl`)로 직접 그린다 (`draw`). 움직인 것이 없으면 그리지 않는다.
 *   WebGL2를 쓸 수 없어도 열고(`optional`), 그때는 액정 그림만 평면으로 보인다.
 * - 놀이 상태: 시작 화면 없이 바로 `playing`. 콘텐츠 틀이 덮으면 `paused`로 두고 그리기·영상·입력을 멈춘다. 틀이 닫히면 이어 간다.
 *   탭을 가렸다 돌아오면 실행 틀이 멈춘 것을 다시 이어 간다 (덮여 있지 않을 때).
 * - 저작권 표시(오른쪽 아래 ©, 2026-12-04 사용자 요청)를 붙인다.
 */
export const homeContent: ContentDefinition = {
  id: HOME_CONTENT_ID,
  graphics: { antialias: false, powerPreference: 'default', optional: true },
  create(ctx) {
    const root = document.getElementById('home') as HTMLElement;
    document.documentElement.classList.add('is-home');
    const handheld = showHandheld(root, ctx.graphics.webgl);
    root.append(...createCredits().nodes);

    let covered = false;
    ctx.session.start();
    // 콘텐츠는 페이지를 옮기지 않고 위에 띄워, 돌아오면 이 보기를 로딩 없이 다시 보여 준다.
    const stopFrame = installContentFrame({
      suspend: () => {
        covered = true;
        ctx.session.pause();
        handheld.suspend();
      },
      resume: () => {
        covered = false;
        ctx.session.resume();
        handheld.resume();
      },
    });
    const onVisibility = () => {
      if (!document.hidden && !covered) ctx.session.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return {
      update: () => handheld.update(performance.now()),
      draw: () => handheld.draw(performance.now()),
      dispose() {
        document.removeEventListener('visibilitychange', onVisibility);
        stopFrame();
        handheld.dispose();
        root.replaceChildren();
        root.hidden = true;
        document.documentElement.classList.remove('is-home');
      },
    };
  },
};
