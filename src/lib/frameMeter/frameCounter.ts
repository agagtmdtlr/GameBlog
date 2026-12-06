import { FrameMeter, formatFrameStats, type FrameStats } from './meter';

let latest: FrameStats | null = null;
let installed = false;

/** 공용 측정기가 마지막으로 낸 수치. 아직 없으면 null. 콘텐츠의 디버그 보기가 따로 재지 않고 이것을 읽는다. */
export function latestFrameStats(): FrameStats | null {
  return latest;
}

/**
 * 화면 왼쪽 위에 지금 프레임 수를 띄운다 (docs/analysis/frameMeter.md). 메인 페이지·씬·미니 게임 모두 `main.ts`가 한 번 부른다.
 * 콘텐츠의 그리기 고리와 따로 requestAnimationFrame을 돌려 브라우저가 실제로 화면을 그리는 빠르기를 잰다.
 * 누르기를 막지 않고(`pointer-events: none`), 캔버스 그림(`toDataURL` 미리 보기)에는 들지 않는다.
 */
export function showFrameCounter(host: HTMLElement = document.body): void {
  if (installed) return;
  installed = true;
  const label = document.createElement('div');
  label.className = 'frame-counter';
  label.setAttribute('aria-hidden', 'true');
  label.textContent = '-- FPS';
  host.append(label);
  const meter = new FrameMeter();
  const loop = (now: number) => {
    const stats = meter.tick(now);
    if (stats) {
      latest = stats;
      label.textContent = formatFrameStats(stats);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
