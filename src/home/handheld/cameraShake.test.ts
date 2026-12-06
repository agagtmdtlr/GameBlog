import { describe, expect, it } from 'vitest';
import { FOLLOW_SPRING, KICK_SPRING, followTarget, idleShake, kickImpulse, smoothNoise, stepSpring, type Spring } from './cameraShake';

const PARAMS = { amount: 1, speed: 1, roll: 1, breath: 1, drift: 1 };
const DEG = Math.PI / 180;

describe('손에 든 카메라', () => {
  it('노이즈는 -1~1 안에서 매끄럽게 이어진다', () => {
    let previous = smoothNoise(0, 1);
    for (let t = 0.01; t < 20; t += 0.01) {
      const v = smoothNoise(t, 1);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v - previous)).toBeLessThan(0.05);
      previous = v;
    }
  });

  it('흔들림은 은은하다: 돌기 0.6° 안, 기울기 0.2° 안이고 1/60초 사이에 크게 튀지 않는다', () => {
    let maxYaw = 0;
    let maxPitch = 0;
    let maxRoll = 0;
    let previous = idleShake(0, PARAMS);
    for (let t = 1 / 60; t < 120; t += 1 / 60) {
      const pose = idleShake(t, PARAMS);
      maxYaw = Math.max(maxYaw, Math.abs(pose.yaw));
      maxPitch = Math.max(maxPitch, Math.abs(pose.pitch));
      maxRoll = Math.max(maxRoll, Math.abs(pose.roll));
      expect(Math.abs(pose.yaw - previous.yaw)).toBeLessThan(0.02 * DEG);
      expect(Math.abs(pose.pitch - previous.pitch)).toBeLessThan(0.02 * DEG);
      previous = pose;
    }
    expect(maxYaw).toBeLessThan(0.6 * DEG);
    expect(maxPitch).toBeLessThan(0.6 * DEG);
    expect(maxRoll).toBeLessThan(0.2 * DEG);
    // 살아 있다고 느낄 만큼은 움직인다
    expect(maxYaw).toBeGreaterThan(0.08 * DEG);
  });

  it('세기를 0으로 하면 흔들리지 않는다', () => {
    const still = idleShake(12.3, { amount: 0, speed: 1, roll: 0, breath: 0, drift: 0 });
    expect(Math.abs(still.yaw) + Math.abs(still.pitch) + Math.abs(still.roll) + Math.abs(still.push)).toBe(0);
  });

  it('반동은 아래로 숙였다가 0.4° 안에서 돌아온다', () => {
    const spring: Spring = { x: 0, v: kickImpulse(1, 1).pitch };
    let lowest = 0;
    for (let i = 0; i < 120; i++) {
      stepSpring(spring, 0, 1 / 60, KICK_SPRING.frequency, KICK_SPRING.damping);
      lowest = Math.min(lowest, spring.x);
    }
    expect(lowest).toBeLessThan(-0.2 * DEG);
    expect(lowest).toBeGreaterThan(-0.45 * DEG);
    expect(Math.abs(spring.x)).toBeLessThan(0.01 * DEG);
    expect(kickImpulse(-1, 1).yaw).toBeGreaterThan(0);
    expect(kickImpulse(1, 1).yaw).toBeLessThan(0);
  });

  it('포인터 고개는 목표를 넘치지 않고 따라간다', () => {
    const target = followTarget(1, 0, 1).yaw;
    expect(target).toBeCloseTo(-0.8 * DEG);
    expect(followTarget(5, 0, 1).yaw).toBeCloseTo(target);
    const spring: Spring = { x: 0, v: 0 };
    for (let i = 0; i < 600; i++) {
      stepSpring(spring, target, 1 / 60, FOLLOW_SPRING.frequency, FOLLOW_SPRING.damping);
      expect(spring.x).toBeGreaterThanOrEqual(target - 1e-9);
    }
    expect(spring.x).toBeCloseTo(target, 6);
  });
});
