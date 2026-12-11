import { findAssetUrl } from '../../lib/assets/assetUrl';

/**
 * 미리 보기 리소스(`preview/<콘텐츠>`)의 주소. 없으면 빈 글. 파일은 R2에 있어 다른 출처다:
 * 픽셀을 읽으려면(`handheldPage`) `crossOrigin = 'anonymous'`로 불러온다.
 */
export function previewFileUrl(asset: string): string {
  return findAssetUrl(asset);
}
