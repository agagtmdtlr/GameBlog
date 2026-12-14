/**
 * 길잡이 모듈 "링크 지도" (docs/content/home.md, docs/engine/architecture.md 단계 6): 다른 콘텐츠로 가는 링크 목록.
 * 콘텐츠를 가져오지 않고 id와 주소로만 가리킨다. 원본은 메인 페이지의 `src/content/home/contents.json`이고,
 * 여기서 모양을 검사해 쓰기 좋은 꼴로 바꾼다. DOM 없이 계산하므로 테스트할 수 있다.
 *
 * ```json
 * { "title": "Game Blog", "contents": [{ "title": "...", "added": "2026-11-28", "updated": "2026-11-29T14:20", "preview": { ... }, "open": { ... } }] }
 * ```
 *
 * - `updated`: 마지막으로 최신화한(보이는 모습이나 놀이를 바꾼) 때 (`YYYY-MM-DDTHH:mm`, 시각은 빼도 된다). 놓이는 순서를 정한다.
 *   같으면 더한 날(`added`)이 늦은 것, 그것도 같으면 목록에서 뒤에 있는 것이 먼저다.
 * - `added`: 더한 날 (`YYYY-MM-DD`). 새 콘텐츠는 목록 끝에 더하고 `updated`도 같은 때로 적는다.
 * - `preview`: `{ "image": "<리소스 이름>" }`, `{ "video": "<리소스 이름>" }`(소리 없이 반복),
 *   `{ "youtube": "<영상 id>" }`(YouTube 썸네일), `{ "draw": "<이름>" }`(메인 페이지가 코드로 그리는 그림) 중 하나.
 *   리소스 이름은 `assets/manifest.json`의 이름(`preview/<콘텐츠>`)이다. 그림·영상 파일은 git에 없고 R2에 있다 (`assets/README.md`).
 * - `open`: `{ "content": "<콘텐츠 id>" }`(이 사이트의 콘텐츠로 들어감, 주소 `?content=<id>`),
 *   `{ "youtube": "<영상 id>" }`, `{ "url": "https://..." }`(새 탭) 중 하나
 * - `title`: 화면에 글로 쓰지 않고 스크린 리더에만 쓴다 (마우스 툴팁은 띄우지 않는다).
 * - `hidden`: `true`면 모양은 검사하되 메인 페이지에 놓지 않는다 (주소로는 그대로 열린다). 빼면 `false`.
 */

import { ASSET_ID_PATTERN } from '../assets/assetUrl';
import { contentHref } from '../contentFrame';

export type LinkPreview =
  | { readonly kind: 'image'; readonly asset: string }
  | { readonly kind: 'video'; readonly asset: string }
  | { readonly kind: 'youtube'; readonly videoId: string }
  | { readonly kind: 'draw'; readonly name: string };

export type LinkTarget =
  | { readonly kind: 'content'; readonly contentId: string }
  | { readonly kind: 'youtube'; readonly videoId: string }
  | { readonly kind: 'url'; readonly href: string };

export interface LinkedContent {
  readonly title: string;
  /** 더한 날 (`YYYY-MM-DD`) */
  readonly added: string;
  /** 마지막으로 최신화한 때 (`YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:mm`). 놓이는 순서를 정한다. */
  readonly updated: string;
  readonly preview: LinkPreview;
  readonly open: LinkTarget;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const DRAWN_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 하나만 있는 키와 그 문자열 값. 아니면 오류 */
function onlyKey(value: unknown, where: string, keys: readonly string[]): [string, string] {
  if (!isRecord(value)) throw new Error(`${where}: 객체여야 합니다`);
  const entries = Object.entries(value);
  if (entries.length !== 1 || !keys.includes(entries[0][0]))
    throw new Error(`${where}: ${keys.join(', ')} 중 하나만 있어야 합니다`);
  const [key, text] = entries[0];
  if (typeof text !== 'string' || text === '') throw new Error(`${where}.${key}: 빈 문자열이 아닌 글이어야 합니다`);
  return [key, text];
}

function readPreview(value: unknown, where: string): LinkPreview {
  const [key, text] = onlyKey(value, where, ['image', 'video', 'youtube', 'draw']);
  if (key === 'draw') {
    if (!DRAWN_NAME.test(text)) throw new Error(`${where}.draw: 그린 미리 보기 이름(소문자·숫자·-, 예: box-stack)이어야 합니다`);
    return { kind: 'draw', name: text };
  }
  if (key === 'youtube') {
    if (!YOUTUBE_ID.test(text)) throw new Error(`${where}.youtube: 11자 영상 id여야 합니다`);
    return { kind: 'youtube', videoId: text };
  }
  if (!ASSET_ID_PATTERN.test(text)) throw new Error(`${where}.${key}: 리소스 이름(assets/manifest.json, 예: preview/meadow)이어야 합니다`);
  return key === 'image' ? { kind: 'image', asset: text } : { kind: 'video', asset: text };
}

function readTarget(value: unknown, where: string): LinkTarget {
  const [key, text] = onlyKey(value, where, ['content', 'youtube', 'url']);
  if (key === 'content') return { kind: 'content', contentId: text };
  if (key === 'youtube') {
    if (!YOUTUBE_ID.test(text)) throw new Error(`${where}.youtube: 11자 영상 id여야 합니다`);
    return { kind: 'youtube', videoId: text };
  }
  if (!/^https:\/\//.test(text)) throw new Error(`${where}.url: https:// 주소여야 합니다`);
  return { kind: 'url', href: text };
}

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DATE_TIME = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?$/;

/**
 * `contents.json`의 콘텐츠 목록을 적힌 순서대로 읽는다. 모양이 틀리면 어디가 틀렸는지 알리는 오류를 던진다.
 * `hidden: true`인 콘텐츠도 검사하지만 돌려주지 않는다.
 */
export function loadContents(data: unknown): LinkedContent[] {
  if (!isRecord(data) || !Array.isArray(data.contents)) throw new Error('contents: { "contents": [ ... ] } 꼴이어야 합니다');
  return data.contents.flatMap((entry: unknown, i) => {
    const where = `contents[${i}]`;
    if (!isRecord(entry)) throw new Error(`${where}: 객체여야 합니다`);
    if (typeof entry.title !== 'string' || entry.title.trim() === '') throw new Error(`${where}.title: 이름이 필요합니다`);
    if (typeof entry.added !== 'string' || !DATE.test(entry.added)) throw new Error(`${where}.added: YYYY-MM-DD 날짜여야 합니다`);
    if (typeof entry.updated !== 'string' || !DATE_TIME.test(entry.updated))
      throw new Error(`${where}.updated: YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm 이어야 합니다`);
    if (entry.updated.slice(0, 10) < entry.added) throw new Error(`${where}.updated: 더한 날(added)보다 앞설 수 없습니다`);
    if (entry.hidden !== undefined && typeof entry.hidden !== 'boolean') throw new Error(`${where}.hidden: true나 false여야 합니다`);
    const content: LinkedContent = {
      title: entry.title,
      added: entry.added,
      updated: entry.updated,
      preview: readPreview(entry.preview, `${where}.preview`),
      open: readTarget(entry.open, `${where}.open`),
    };
    return entry.hidden === true ? [] : [content];
  });
}

const later = (a: string, b: string) => (a === b ? 0 : a < b ? 1 : -1);

/**
 * 콘텐츠를 최근에 최신화한(`updated`) 것부터 늘어놓는다.
 * 같으면 더한 날(`added`)이 늦은 것, 그것도 같으면 목록에서 뒤에 있는 것이 먼저다.
 */
export function newestFirst(contents: readonly LinkedContent[]): LinkedContent[] {
  return contents
    .map((content, index) => ({ content, index }))
    .sort(
      (a, b) =>
        later(a.content.updated, b.content.updated) || later(a.content.added, b.content.added) || b.index - a.index,
    )
    .map((entry) => entry.content);
}

/** `contents.json`의 `title`: 오림 글자 제목 (게임기 상표 자리·잡지 마스트헤드). 영어만 쓴다 (오림 글자가 영어만 지원). */
export function loadPageTitle(data: unknown): string {
  const title = isRecord(data) ? data.title : undefined;
  if (typeof title !== 'string' || !/^[A-Za-z0-9 .,!?&'\-:\n]+$/.test(title) || title.trim() === '')
    throw new Error("contents.title: 영어 글자, 숫자, 공백, 줄바꿈, . , ! ? & ' - : 로만 된 제목이어야 합니다");
  return title;
}

/** 링크를 눌렀을 때 갈 주소와 새 탭으로 열지 여부 */
export function targetLink(target: LinkTarget): { href: string; external: boolean } {
  switch (target.kind) {
    case 'content':
      return { href: contentHref(target.contentId), external: false };
    case 'youtube':
      return { href: `https://www.youtube.com/watch?v=${target.videoId}`, external: true };
    case 'url':
      return { href: target.href, external: true };
  }
}

/**
 * YouTube 영상의 16:9 썸네일 주소. 큰 그림(`maxresdefault`)이 없는 영상이 있어 작은 그림(`mqdefault`)을 대신 쓴다.
 * `hqdefault`는 4:3 안에 검은 띠가 들어 있어 쓰지 않는다.
 */
export function youtubeThumbnails(videoId: string): { large: string; fallback: string } {
  const base = `https://i.ytimg.com/vi/${videoId}`;
  return { large: `${base}/maxresdefault.jpg`, fallback: `${base}/mqdefault.jpg` };
}
