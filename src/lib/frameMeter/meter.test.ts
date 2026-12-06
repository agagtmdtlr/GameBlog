import { describe, expect, it } from 'vitest';
import { FrameMeter, formatFrameStats } from './meter';

describe('FrameMeter', () => {
  it('간격이 차면 FPS·평균·최대 프레임 시간을 낸다', () => {
    const meter = new FrameMeter(0.25);
    let now = 0;
    expect(meter.tick(now)).toBeNull();
    let stats = null;
    for (let i = 0; i < 20 && !stats; i++) stats = meter.tick((now += 1000 / 60));
    expect(stats).not.toBeNull();
    expect(stats!.fps).toBeCloseTo(60, 5);
    expect(stats!.averageMs).toBeCloseTo(16.667, 2);
    expect(stats!.worstMs).toBeCloseTo(16.667, 2);
  });

  it('긴 프레임은 최대에 잡히고 평균을 낮춘다', () => {
    const meter = new FrameMeter(0.1);
    meter.tick(0);
    meter.tick(10);
    meter.tick(20);
    const stats = meter.tick(120);
    expect(stats!.worstMs).toBeCloseTo(100, 5);
    expect(stats!.fps).toBeCloseTo(3 / 0.12, 5);
  });

  it('탭을 가렸다 돌아온 긴 틈은 버리고 새로 모은다', () => {
    const meter = new FrameMeter(0.25);
    meter.tick(0);
    meter.tick(100);
    expect(meter.tick(5100)).toBeNull();
    let now = 5100;
    let stats = null;
    while (!stats) stats = meter.tick((now += 20));
    expect(stats.fps).toBeCloseTo(50, 5);
  });

  it('짧은 글로 적는다', () => {
    expect(formatFrameStats({ fps: 59.6, averageMs: 16.78, worstMs: 20 })).toBe('60 FPS  16.8 ms');
  });
});
