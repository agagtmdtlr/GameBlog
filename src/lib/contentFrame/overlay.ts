import { CONTENT_FRAME_CLASS, HOME_MESSAGE, homeHrefOf, isContentUrl, isSamePage, plainLinkClick } from '.';

/** 콘텐츠 틀이 열리고 닫힐 때 틀을 연 콘텐츠(메인 페이지)에 알리는 곳 */
export interface ContentFrameHost {
  /** 틀이 화면을 덮었다: 그리기·영상·입력을 멈춘다 (리소스는 그대로 둔다). */
  suspend(): void;
  /** 틀이 닫혔다: 다시 그린다. */
  resume(): void;
}

/** 주소에서 콘텐츠 쿼리(`content`, 옛 `scene`·`game`)를 뺀 메인 페이지 주소 */
function homeHref(): string {
  return homeHrefOf(location.href);
}

/**
 * 메인 페이지에서 씬을 열 때 페이지를 옮기지 않고 화면 전체를 덮는 틀(iframe)에 띄운다 (2026-12-08 사용자 요청).
 * 메인 페이지의 3D 모델·텍스처·WebGL은 그대로 메모리에 두고 그리기만 멈춰서, "메인으로"나 뒤로 가기로 돌아오면
 * 로딩 없이 바로 보인다. 콘텐츠의 메모리는 틀을 지울 때 브라우저가 문서째 비운다.
 * 주소창에는 콘텐츠 주소를 `pushState`로 남겨 뒤로 가기·앞으로 가기·주소 공유가 그대로 된다.
 */
export function installContentFrame(host: ContentFrameHost): () => void {
  let frame: HTMLIFrameElement | null = null;

  const open = (href: string) => {
    close(false);
    const iframe = document.createElement('iframe');
    iframe.className = CONTENT_FRAME_CLASS;
    iframe.title = '콘텐츠';
    iframe.allow = 'autoplay; fullscreen; gamepad';
    iframe.src = href;
    // 키보드 입력이 바로 콘텐츠로 가게 한다.
    iframe.addEventListener('load', () => iframe.contentWindow?.focus());
    frame = iframe;
    host.suspend();
    document.documentElement.classList.add('has-content-frame');
    document.body.append(iframe);
    iframe.focus();
  };

  function close(resume = true): void {
    if (!frame) return;
    frame.remove();
    frame = null;
    document.documentElement.classList.remove('has-content-frame');
    if (resume) host.resume();
  }

  // 메인 페이지의 콘텐츠 링크 (게임기 화면·A 버튼, 스크린 리더용 링크)
  const onClick = (event: MouseEvent) => {
    const link = plainLinkClick(event);
    if (!link) return;
    const url = new URL(link.href);
    if (!isSamePage(url) || !isContentUrl(url)) return;
    event.preventDefault();
    history.pushState({ contentFrame: true }, '', url.href);
    open(url.href);
  };

  // 틀 안의 "메인으로"
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== location.origin || !frame || event.source !== frame.contentWindow) return;
    if ((event.data as { type?: unknown } | null)?.type !== HOME_MESSAGE) return;
    if ((history.state as { contentFrame?: boolean } | null)?.contentFrame) {
      history.back();
    } else {
      history.replaceState(null, '', homeHref());
      close();
    }
  };

  // 뒤로 가기·앞으로 가기
  const onPopState = () => {
    if (isContentUrl(new URL(location.href))) open(location.href);
    else close();
  };

  document.addEventListener('click', onClick);
  window.addEventListener('message', onMessage);
  window.addEventListener('popstate', onPopState);
  /** 틀을 닫고 이어 둔 것을 끊는다 (틀을 연 콘텐츠를 지울 때) */
  return () => {
    document.removeEventListener('click', onClick);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('popstate', onPopState);
    close(false);
  };
}
