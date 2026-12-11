/**
 * 길잡이 모듈: 콘텐츠 주소와, 메인 페이지가 콘텐츠를 페이지를 옮기지 않고 위에 띄우는 틀(iframe) (docs/content/home.md "콘텐츠 틀").
 * 틀을 여는 쪽(메인 페이지)은 `overlay.ts`의 `installContentFrame`, 틀 안 콘텐츠 쪽("돌아가기")은 `main.ts`가 `routeHomeLinksToParent`를 부른다.
 */

/** 주소에 `?content=`가 없을 때 여는 진입 콘텐츠(메인 페이지)의 id */
export const HOME_CONTENT_ID = 'home';

/** 틀 안 콘텐츠가 "메인으로"를 눌렀을 때 부모(메인 페이지)에 보내는 알림의 `type` */
export const HOME_MESSAGE = 'gameblog:home';

/** 콘텐츠 틀 iframe의 클래스. 틀 안 문서는 이것으로 자기가 틀 안에 떠 있는지 안다. */
export const CONTENT_FRAME_CLASS = 'content-frame';

/** 콘텐츠를 고르는 주소 쿼리 이름: `?content=<id>` (docs/engine/architecture.md 결정 R2). 없으면 진입 콘텐츠(`HOME_CONTENT_ID`)다 */
export const CONTENT_PARAM = 'content';
/** 옛 쿼리. `scene`은 같은 id로 바꿔 읽고, 걷은 미니 게임의 `game`은 메인 페이지로 연다 */
const LEGACY_SCENE_PARAM = 'scene';
const LEGACY_GAME_PARAM = 'game';

/** 주소 쿼리(`location.search`)에서 콘텐츠 id. 옛 `?scene=`도 읽는다. 없으면 `null`(메인 페이지) */
export function contentIdOf(search: string): string | null {
  const params = new URLSearchParams(search);
  return params.get(CONTENT_PARAM) ?? params.get(LEGACY_SCENE_PARAM);
}

/** 콘텐츠 `id`를 여는 주소 쿼리 */
export function contentHref(id: string): string {
  return `?${CONTENT_PARAM}=${encodeURIComponent(id)}`;
}

/**
 * 옛 쿼리(`?scene=`, `?game=`)를 새 주소로 바꾼 주소. 바꿀 것이 없으면 `null`.
 * `scene`은 `content`로 이름만 바꾸고(다른 쿼리와 순서, 값 없는 `&edit`는 그대로), `game`은 지운다 (메인 페이지가 열린다).
 * 밖에 걸린 옛 링크를 받아 주소창을 `history.replaceState`로 새 주소로 고칠 때 쓴다.
 */
export function modernizeContentUrl(href: string): string | null {
  const url = new URL(href);
  const parts = queryParts(url);
  const keyOf = queryKey;
  if (!parts.some((part) => keyOf(part) === LEGACY_SCENE_PARAM || keyOf(part) === LEGACY_GAME_PARAM)) return null;
  let placed = parts.some((part) => keyOf(part) === CONTENT_PARAM);
  const next = parts.flatMap((part) => {
    const key = keyOf(part);
    if (key === LEGACY_GAME_PARAM) return [];
    if (key !== LEGACY_SCENE_PARAM) return [part];
    // `content`가 이미 있거나 `scene`이 둘이면 첫 값만 쓴다 (`contentIdOf`와 같다).
    if (placed) return [];
    placed = true;
    const equals = part.indexOf('=');
    return [CONTENT_PARAM + (equals < 0 ? '' : part.slice(equals))];
  });
  url.search = next.length > 0 ? `?${next.join('&')}` : '';
  return url.toString();
}

/** 이 사이트의 콘텐츠 주소인지 (`?content=`, 옛 `?scene=`) */
export function isContentUrl(url: URL): boolean {
  return contentIdOf(url.search) !== null;
}

/** 주소에서 콘텐츠 쿼리를 모두 뺀 메인 페이지 주소 (경로·나머지 쿼리·해시는 그대로) */
export function homeHrefOf(href: string): string {
  const url = new URL(href);
  const drop = [CONTENT_PARAM, LEGACY_SCENE_PARAM, LEGACY_GAME_PARAM];
  const rest = queryParts(url).filter((part) => !drop.includes(queryKey(part)));
  return url.pathname + (rest.length > 0 ? `?${rest.join('&')}` : '') + url.hash;
}

/** 쿼리를 `&`로 나눈 조각. 값 없는 쿼리(`edit`)를 `edit=`로 바꾸지 않으려고 `URLSearchParams` 대신 쓴다 */
function queryParts(url: URL): string[] {
  return url.search.replace(/^\?/, '').split('&').filter(Boolean);
}

/** 쿼리 조각의 이름 */
function queryKey(part: string): string {
  return decodeURIComponent(part.split('=')[0].replace(/\+/g, ' '));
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
