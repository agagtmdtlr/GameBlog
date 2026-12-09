import { describe, expect, it } from 'vitest';
import { MAX_FRAME_SECONDS, runFrames } from './index';

/** 손으로 프레임을 넘기는 가짜 `requestAnimationFrame` */
function manualFrames() {
  let pending: ((now: number) => void) | null = null;
  return {
    schedule: (callback: (now: number) => void) => {
      pending = callback;
      return 0;
    },
    at(now: number) {
      const callback = pending;
      pending = null;
      callback?.(now);
    },
  };
}

describe('runFrames', () => {
  it('지난 프레임부터 흐른 초를 넘기고, 상한을 넘지 않는다', () => {
    const clock = manualFrames();
    const seen: number[] = [];
    runFrames((seconds) => seen.push(seconds), { schedule: clock.schedule, start: 1000 });
    clock.at(1016);
    clock.at(1032);
    clock.at(5000);
    expect(seen[0]).toBeCloseTo(0.016);
    expect(seen[1]).toBeCloseTo(0.016);
    expect(seen[2]).toBe(MAX_FRAME_SECONDS);
  });

  it('멈추면 더 부르지 않는다', () => {
    const clock = manualFrames();
    let calls = 0;
    const stop = runFrames(() => calls++, { schedule: clock.schedule, start: 0 });
    clock.at(16);
    stop();
    clock.at(32);
    clock.at(48);
    expect(calls).toBe(1);
  });
});
