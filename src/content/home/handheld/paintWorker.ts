import { runPaintJob, type PaintJob } from './paintJobs';

/** 그림을 하나씩 받아 그려 돌려주는 워커 (`paintAhead.ts`가 부른다). 픽셀은 복사하지 않고 넘긴다 */
self.onmessage = ({ data: job }: MessageEvent<PaintJob>) => {
  const pixels = runPaintJob(job).buffer as ArrayBuffer;
  self.postMessage(pixels, { transfer: [pixels] });
};
