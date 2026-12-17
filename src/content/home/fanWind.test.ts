import { describe, expect, it } from 'vitest';
import { FAN_WIND_SETTLE_S, fanWindAudible } from './fanWind';
import { FAN_SPIN, fanSpeedStep } from './handheld/fanSpin';
import { soundDefaults } from './soundTuning';

const FAN_WIND = soundDefaults('soundFan');

describe('선풍기 바람 소리 (fanWind.ts)', () => {
  it('선풍기가 켜졌고 덮이지도 가려지지도 않았을 때만 들린다', () => {
    expect(fanWindAudible({ on: true, covered: false, hidden: false })).toBe(true);
    expect(fanWindAudible({ on: false, covered: false, hidden: false })).toBe(false);
    expect(fanWindAudible({ on: true, covered: true, hidden: false })).toBe(false);
    expect(fanWindAudible({ on: true, covered: false, hidden: true })).toBe(false);
  });

  it('배경 음악 밑에 깔리고, 멎을 때 더 낮고 먹먹하다', () => {
    expect(FAN_WIND.volume).toBeGreaterThan(0);
    expect(FAN_WIND.volume).toBeLessThan(soundDefaults('soundMusic').volume);
    expect(FAN_WIND.cutoffStill).toBeLessThan(FAN_WIND.cutoff);
    expect(FAN_WIND.pulse).toBeGreaterThan(0);
    expect(FAN_WIND.pulse).toBeLessThan(1);
  });

  it('오디오를 멈추는 때에는 날개도 멎어 있다', () => {
    let speed: number = FAN_SPIN.turns;
    for (let t = 0; t < FAN_WIND_SETTLE_S; t += 1 / 30) speed = fanSpeedStep(speed, false, 1 / 30);
    expect(speed).toBe(0);
  });
});
