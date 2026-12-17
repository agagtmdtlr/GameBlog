import { describe, expect, it } from 'vitest';
import { LIMITER, createWakeBook } from './audioMixer';

describe('소리 섞기 (audioMixer.ts)', () => {
  it('처음 깨어난 채널에서 깨우고, 마지막으로 잠든 채널에서만 멈춘다', () => {
    const book = createWakeBook<string>();
    expect(book.wake('music')).toBe(true);
    expect(book.wake('outside')).toBe(false);
    expect(book.wake('music')).toBe(false);
    expect(book.awake).toBe(2);
    expect(book.sleep('music')).toBe(false);
    // 깨어 있지 않은 채널이 다시 자도 멈추지 않는다
    expect(book.sleep('music')).toBe(false);
    expect(book.sleep('click')).toBe(false);
    expect(book.sleep('outside')).toBe(true);
    expect(book.awake).toBe(0);
    expect(book.wake('click')).toBe(true);
  });

  it('리미터는 봉우리만 누르고 평소 소리는 지나게 둔다', () => {
    expect(LIMITER.threshold).toBeLessThan(0);
    expect(LIMITER.threshold - LIMITER.knee / 2).toBeGreaterThan(-20);
    expect(LIMITER.ratio).toBeGreaterThanOrEqual(10);
    expect(LIMITER.attack).toBeLessThan(0.01);
  });
});
