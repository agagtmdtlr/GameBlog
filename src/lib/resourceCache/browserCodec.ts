import type { ImageCodec } from './types';

/**
 * 브라우저의 그림 부호기: 캔버스 → PNG(무손실), PNG → `createImageBitmap`(메인 스레드 밖에서 풂).
 * 색 변환·알파 곱하기를 끈다. 그림이 저장 전과 같은 픽셀로 돌아와야 해서다.
 */
export const browserCodec: ImageCodec = {
  encode(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 부호화 실패'))), 'image/png');
    });
  },
  decode(blob) {
    return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  },
  toCanvas(decoded, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(decoded as ImageBitmap, 0, 0);
    return canvas;
  },
  release(decoded) {
    (decoded as ImageBitmap).close();
  },
};
