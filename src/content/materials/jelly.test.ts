import { describe, expect, it } from 'vitest';
import { JellySpring, pickRay, raySphere, squashMatrix, SQUISH_LIMIT } from './jelly';
import { cameraView, cellCenter, MATERIAL_STYLES } from './styles';

const JELLY = MATERIAL_STYLES.findIndex((s) => s.id === 'jelly');

describe('젤리 누르기', () => {
  it('누르면 눌렸다가 되튀어 늘어나고, 얼마 뒤 제자리로 선다', () => {
    const spring = new JellySpring();
    spring.press([0, 0, 1]);
    let peak = 0;
    let trough = 0;
    for (let i = 0; i < 60; i++) {
      spring.advance(1 / 60);
      peak = Math.max(peak, spring.amount);
      trough = Math.min(trough, spring.amount);
    }
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(SQUISH_LIMIT.max);
    expect(trough).toBeLessThan(-0.05);
    expect(trough).toBeGreaterThanOrEqual(SQUISH_LIMIT.min);
    for (let i = 0; i < 240; i++) spring.advance(1 / 60);
    expect(Math.abs(spring.amount)).toBeLessThan(0.01);
    expect(spring.axis).toEqual([0, 0, 1]);
  });

  it('긴 프레임 하나도 한도까지만 풀어 튀지 않는다', () => {
    const spring = new JellySpring();
    spring.press([1, 0, 0]);
    spring.advance(5);
    expect(spring.amount).toBeLessThanOrEqual(SQUISH_LIMIT.max);
    expect(spring.amount).toBeGreaterThan(0);
  });

  it('눌림 행렬은 축 방향을 줄이고 옆을 늘린다', () => {
    const m = squashMatrix([0, 1, 0], 0.4);
    expect(m[4]).toBeCloseTo(0.6);
    expect(m[0]).toBeCloseTo(1.2);
    expect(m[8]).toBeCloseTo(1.2);
    expect(squashMatrix([0, 0, 1], 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('젤리 칸 가운데를 누르면 광선이 젤리 몸 앞면에 닿고, 옆 칸 사이는 안 닿는다', () => {
    const view = cameraView(1.6);
    const center = cellCenter(JELLY);
    const halfH = Math.tan(view.fovY / 2) * view.position[2];
    const ndc = (x: number, y: number) => [x / (halfH * 1.6), y / halfH] as const;
    const [x, y] = ndc(center[0], center[1]);
    const hit = raySphere(view.position, pickRay(view, x, y, 1.6), center, 1);
    expect(hit).not.toBeNull();
    expect(hit![2]).toBeCloseTo(1, 1);
    const [gx, gy] = ndc(center[0] + 1.7, center[1]);
    expect(raySphere(view.position, pickRay(view, gx, gy, 1.6), center, 1)).toBeNull();
  });
});
