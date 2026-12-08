/**
 * 메인 페이지가 콘텐츠(씬·미니 게임)를 페이지를 옮기지 않고 위에 띄우는 틀(iframe)의 약속 (docs/analysis/home.md "콘텐츠 틀").
 * 메인 페이지 쪽은 `home/contentFrame.ts`, 틀 안 콘텐츠 쪽은 `main.ts`가 `routeHomeLinksToParent`를 부른다.
 */

/** 틀 안 콘텐츠가 "메인으로"를 눌렀을 때 부모(메인 페이지)에 보내는 알림의 `type` */
export const HOME_MESSAGE = 'gameblog:home';

/** 콘텐츠 틀 iframe의 클래스. 틀 안 문서는 이것으로 자기가 틀 안에 떠 있는지 안다. */
export const CONTENT_FRAME_CLASS = 'content-frame';

/** 이 사이트의 콘텐츠 주소인지 (`?scene=` 또는 `?game=`) */
export function isContentUrl(url: URL): boolean {
  return url.searchParams.has('scene') || url.searchParams.has('game');
}

/** 같은 페이지(같은 출처·경로)를 가리키는 주소인지. 콘텐츠와 메인 페이지는 쿼리만 다르다. */
export function isSamePage(url: URL): boolean {
  return url.origin === location.origin && url.pathname === location.pathname;
}

/** 눌린 것이 페이지를 옮기는 평범한 왼쪽 누르기 링크면 그 링크. 새 탭·수정 키·이미 막은 누르기는 `null` */
export function plainLinkClick(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(target instanceof HTMLAnchorElement) || (target.target && target.target !== '_self') || target.hasAttribute('download')) return null;
  return target;
}

/** 이 문서가 메인 페이지가 띄운 콘텐츠 틀 안에 있는지 */
export function isInContentFrame(): boolean {
  try {
    return window.parent !== window && window.frameElement?.classList.contains(CONTENT_FRAME_CLASS) === true;
  } catch {
    return false;
  }
}

/**
 * 틀 안 콘텐츠에서: 메인 페이지로 가는 링크(같은 경로의 콘텐츠 아닌 주소, 예: `./`)를 누르면 페이지를 옮기지 않고
 * 부모에게 알린다. 부모는 틀을 닫고 메모리에 남겨 둔 메인 페이지를 다시 보여 준다.
 */
export function routeHomeLinksToParent(): void {
  document.addEventListener(
    'click',
    (event) => {
      const link = plainLinkClick(event);
      if (!link) return;
      const url = new URL(link.href);
      if (!isSamePage(url) || isContentUrl(url)) return;
      event.preventDefault();
      window.parent.postMessage({ type: HOME_MESSAGE }, location.origin);
    },
    true,
  );
}
