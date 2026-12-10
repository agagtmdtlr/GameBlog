import { describe, expect, it } from 'vitest';
import { DEFAULT_FIXED_STEP_SECONDS, FixedStepper, MAX_FRAME_SECONDS } from './fixedStepper';
import { Ticker } from './ticker';

describe('고정 간격 시계', () => {
  it('기본 간격은 120Hz, 프레임 상한은 0.1초다', () => {
    expect(DEFAULT_FIXED_STEP_SECONDS).toBe(1 / 120);
    expect(MAX_FRAME_SECONDS).toBe(0.1);
    expect(new FixedStepper().stepSeconds).toBe(1 / 120);
  });

  it('콘텐츠가 간격을 바꾸면 다음 진행부터 새 간격으로 센다', () => {
    const stepper = new FixedStepper();
    stepper.setStep(1 / 60);
    const dts: number[] = [];
    const alpha = stepper.advance(0.04, (dt) => dts.push(dt));
    expect(dts).toEqual([1 / 60, 1 / 60]);
    expect(alpha).toBeCloseTo(0.4);
  });

  it('0이나 음수 간격은 받지 않는다', () => {
    expect(() => new FixedStepper(0)).toThrow();
    expect(() => new FixedStepper().setStep(-1)).toThrow();
    expect(() => new FixedStepper().setStep(Number.NaN)).toThrow();
  });
});

describe('박자 (Ticker)', () => {
  it('고정 걸음을 세어 찬 박자 수를 돌려준다', () => {
    const ticker = new Ticker(0.25);
    expect(ticker.advance(0.1)).toBe(0);
    expect(ticker.advance(0.1)).toBe(0);
    expect(ticker.advance(0.1)).toBe(1);
    expect(ticker.progress).toBeCloseTo(0.2);
    expect(ticker.advance(0.5)).toBe(2);
  });

  it('120Hz 걸음 30번은 0.125초 박자 2번이다', () => {
    const ticker = new Ticker(0.125);
    let ticks = 0;
    for (let i = 0; i < 30; i++) ticks += ticker.advance(1 / 120);
    expect(ticks).toBe(2);
  });

  it('간격을 바꾸고 새 판에서 쌓인 시간을 버린다', () => {
    const ticker = new Ticker(1);
    ticker.advance(0.6);
    ticker.setInterval(0.5);
    expect(ticker.advance(0)).toBe(1);
    ticker.advance(0.3);
    ticker.reset();
    expect(ticker.progress).toBe(0);
    expect(() => ticker.setInterval(0)).toThrow();
  });
});
