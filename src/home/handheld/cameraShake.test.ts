import { describe, expect, it } from 'vitest';
import saved from './tuning.json';
import { FOLLOW_SPRING, followTarget, idleShake, smoothNoise, stepSpring, type Spring } from './cameraShake';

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

  it('지금 값은 더 약하고 느리다: 돌기 0.3° 안이고 1/60초 사이 움직임이 세기 1의 절반 아래다', () => {
    const tuned = saved.handheldCamera;
    let maxYaw = 0;
    let fastStep = 0;
    let fullStep = 0;
    for (let t = 1 / 60; t < 120; t += 1 / 60) {
      const pose = idleShake(t, tuned);
      maxYaw = Math.max(maxYaw, Math.abs(pose.yaw), Math.abs(pose.pitch));
      fastStep = Math.max(fastStep, Math.abs(pose.yaw - idleShake(t - 1 / 60, tuned).yaw));
      fullStep = Math.max(fullStep, Math.abs(idleShake(t, PARAMS).yaw - idleShake(t - 1 / 60, PARAMS).yaw));
    }
    expect(maxYaw).toBeLessThan(0.3 * DEG);
    expect(fastStep).toBeLessThan(fullStep / 2);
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
