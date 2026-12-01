import { findAssetUrl } from '../lib/assets/assetUrl';
import { type CutPreview, youtubeThumbnails } from './comicContents';

/**
 * 미리 보기 리소스(`preview/<콘텐츠>`)의 주소. 없으면 빈 글. 파일은 R2에 있어 다른 출처다:
 * 픽셀을 읽으려면(`handheldPage`) `crossOrigin = 'anonymous'`로 불러온다.
 */
export function previewFileUrl(asset: string): string {
  return findAssetUrl(asset);
}

/** 콘텐츠 미리 보기(그림·소리 없는 반복 영상·YouTube 썸네일) 요소. 코믹 컷과 카드가 함께 쓴다. */
export function previewElement(preview: CutPreview, title: string): HTMLElement {
  if (preview.kind === 'video') {
    const video = document.createElement('video');
    video.src = previewFileUrl(preview.asset);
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
    image.src = previewFileUrl(preview.asset);
  }
  image.alt = title;
  image.decoding = 'async';
  image.draggable = false;
  return image;
}
