import { HOME_CONTENT_ID } from '../../lib/contentFrame';
import { installContentFrame } from '../../lib/contentFrame/overlay';
import type { ContentDefinition } from '../../runtime/content';
import { createCredits } from './credits';
import { showHandheld } from './handheldPage';

/**
 * 메인 페이지의 렌더러 종류 (단계 8e: 기본이 WebGPU다. WebGPU를 쓸 수 없는 브라우저에서는 three.js가 WebGL2 백엔드로 그린다).
 * 주소에 `?webgl`(또는 `?webgpu=0`·`off`·`false`)이면 예전 WebGLRenderer 길로 연다 (단계 9에서 이 길을 지운다).
 */
export function homeBackend(search: string = typeof location === 'undefined' ? '' : location.search): 'webgl' | 'webgpu' {
  const params = new URLSearchParams(search);
  if (params.has('webgl')) return 'webgl';
  const value = params.get('webgpu')?.toLowerCase();
  return value === '0' || value === 'off' || value === 'false' ? 'webgl' : 'webgpu';
}

/**
 * 메인 페이지: 진입 콘텐츠 (docs/content/home.md "흐름", 결정 R5). 주소에 `?content=`가 없으면 연다.
 * 다른 콘텐츠와 같은 실행 틀에서 돌고, 다른 점은 길잡이 모듈 "링크 지도"(`lib/linkMap`)와 콘텐츠 틀(`lib/contentFrame/overlay.ts`)을 쓰는 것이다.
 *
 * - 그리기: 층 대신 게임기 장면을 실행 틀의 렌더러(`graphics.webgl`, 기본은 `graphics.webgpu`, `?webgl`이면 `graphics.webgl`)로 직접 그린다 (`draw`). 움직인 것이 없으면 그리지 않는다.
 *   WebGL2를 쓸 수 없어도 열고(`optional`), 그때는 액정 그림만 평면으로 보인다.
 * - 놀이 상태: 시작 화면 없이 바로 `playing`. 콘텐츠 틀이 덮으면 `paused`로 두고 그리기·영상·입력을 멈춘다. 틀이 닫히면 이어 간다.
 *   탭을 가렸다 돌아오면 실행 틀이 멈춘 것을 다시 이어 간다 (덮여 있지 않을 때).
 * - 저작권 표시(오른쪽 아래 ©, 2026-12-04 사용자 요청)를 붙인다.
 */
export const homeContent: ContentDefinition = {
  id: HOME_CONTENT_ID,
  graphics: { antialias: false, powerPreference: 'default', optional: true, backend: homeBackend() },
  create(ctx) {
    const root = document.getElementById('home') as HTMLElement;
    document.documentElement.classList.add('is-home');
    // 떠날 때는 맡긴 반대 차례로 끊는다: 탭 감시 → 콘텐츠 틀 → 게임기 장면 → 페이지 비우기.
    ctx.own(() => {
      root.replaceChildren();
      root.hidden = true;
      document.documentElement.classList.remove('is-home');
    });
    const handheld = ctx.own(showHandheld(root, ctx.graphics.webgpu ?? ctx.graphics.webgl));
    root.append(...createCredits().nodes);

    let covered = false;
    ctx.session.start();
    // 콘텐츠는 페이지를 옮기지 않고 위에 띄워, 돌아오면 이 보기를 로딩 없이 다시 보여 준다.
    ctx.own(
      installContentFrame({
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
      }),
    );
    const onVisibility = () => {
      if (!document.hidden && !covered) ctx.session.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    ctx.own(() => document.removeEventListener('visibilitychange', onVisibility));

    return {
      update: () => handheld.update(performance.now()),
      draw: () => handheld.draw(performance.now()),
    };
  },
};
