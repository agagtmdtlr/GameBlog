import { type CutPreview, youtubeThumbnails } from './comicContents';

/** `previews/`의 그림·영상 파일 이름 → 빌드된 주소 */
const PREVIEW_FILES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./previews/*', { query: '?url', import: 'default', eager: true }),
  ).map(([path, url]) => [path.slice('./previews/'.length), url]),
);

/** `previews/` 안 파일의 빌드된 주소. 없으면 빈 글 */
export function previewFileUrl(file: string): string {
  return PREVIEW_FILES[file] ?? '';
}

/** 콘텐츠 미리 보기(그림·소리 없는 반복 영상·YouTube 썸네일) 요소. 코믹 컷과 카드가 함께 쓴다. */
export function previewElement(preview: CutPreview, title: string): HTMLElement {
  if (preview.kind === 'video') {
    const video = document.createElement('video');
    video.src = PREVIEW_FILES[preview.file] ?? '';
    Object.assign(video, { muted: true, loop: true, autoplay: true, playsInline: true });
    video.setAttribute('aria-hidden', 'true');
    return video;
  }
  const image = document.createElement('img');
  if (preview.kind === 'youtube') {
    const { large, fallback } = youtubeThumbnails(preview.videoId);
    image.src = large;
    image.addEventListener('error', () => (image.src = fallback), { once: true });
  } else {
    image.src = PREVIEW_FILES[preview.file] ?? '';
  }
  image.alt = title;
  image.decoding = 'async';
  image.draggable = false;
  return image;
}
