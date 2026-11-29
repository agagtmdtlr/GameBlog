import { describe, expect, it } from 'vitest';
import { arcLayout, CARD_ASPECT, cardPose, clampIndex, rubberBand, snapIndex } from './cardArc';
import { loadContents, newestFirst } from './comicContents';
import contentsData from './contents.json';

describe('카드 목록 부채꼴 배치', () => {
  const screens = [[1280, 720], [375, 812]] as const;
  const layouts = screens.map(([width, height]) => arcLayout(width, height));

  it('카드는 화면 안에 들어가는 타로 카드 비율이다', () => {
    for (const [width, height] of screens) {
      const layout = arcLayout(width, height);
      expect(layout.cardWidth / layout.cardHeight).toBeCloseTo(CARD_ASPECT);
      expect(layout.cardWidth).toBeLessThan(width);
      expect(layout.centerY + layout.cardHeight / 2).toBeLessThan(height);
    }
  });

  it('포커스 카드는 가운데에 똑바로 서서 어둡지 않고 가장 앞이다', () => {
    for (const layout of layouts) {
      const pose = cardPose(0, layout);
      expect(pose.x).toBeCloseTo(layout.centerX);
      expect(pose.y).toBeCloseTo(layout.centerY);
      expect(pose.angle).toBe(0);
      expect(pose.scale).toBe(1);
      expect(pose.dim).toBe(0);
      expect(pose.z).toBeGreaterThan(cardPose(1, layout).z);
    }
  });

  it('카드는 포커스 카드 아래 끝보다 아래의 쥔 곳을 중심으로 돈다', () => {
    for (const layout of layouts) {
      expect(layout.pivotX).toBeCloseTo(layout.centerX);
      expect(layout.pivotY).toBeCloseTo(layout.centerY + layout.radius);
      expect(layout.pivotY).toBeGreaterThan(layout.centerY + layout.cardHeight / 2);
    }
  });

  it('양옆 카드는 호를 따라 내려가며 바깥으로 기울고, 멀수록 어둡다', () => {
    for (const layout of layouts) {
      const left = cardPose(-1, layout);
      const right = cardPose(1, layout);
      const far = cardPose(2, layout);
      expect(left.x).toBeCloseTo(2 * layout.centerX - right.x);
      expect(left.y).toBeCloseTo(right.y);
      expect(right.y).toBeGreaterThan(layout.centerY);
      expect(far.y).toBeGreaterThan(right.y);
      expect(right.angle).toBeGreaterThan(0);
      expect(left.angle).toBeLessThan(0);
      expect(right.dim).toBeGreaterThan(0);
      expect(far.dim).toBeGreaterThan(right.dim);
      // 카드 중심은 모두 같은 원 위에 있다
      const cy = layout.centerY + layout.radius;
      expect(Math.hypot(far.x - layout.centerX, far.y - cy)).toBeCloseTo(layout.radius);
    }
  });

  it('호 옆으로 넘어간 카드는 숨긴다', () => {
    const layout = layouts[0];
    const beyond = Math.ceil(Math.PI / 2 / layout.step) + 1;
    expect(cardPose(beyond, layout).visible).toBe(false);
    expect(cardPose(1, layout).visible).toBe(true);
  });

  it('놓으면 가까운 카드에 맞추고, 튕기면 그 방향으로 더 가되 목록 밖으로는 안 간다', () => {
    expect(snapIndex(2.4, 0, 7)).toBe(2);
    expect(snapIndex(2.4, 6, 7)).toBe(3);
    expect(snapIndex(2, 100, 7)).toBe(4);
    expect(snapIndex(0.2, -20, 7)).toBe(0);
    expect(snapIndex(5.8, 20, 7)).toBe(6);
    expect(clampIndex(9, 0)).toBe(0);
  });

  it('목록 끝을 넘겨 끌면 덜 따라간다', () => {
    expect(rubberBand(3, 7)).toBe(3);
    expect(rubberBand(-1, 7)).toBeCloseTo(-0.3);
    expect(rubberBand(8, 7)).toBeCloseTo(6.6);
  });

  it('카드는 최근에 더한 콘텐츠부터 늘어선다', () => {
    const cards = newestFirst(loadContents(contentsData));
    for (let i = 1; i < cards.length; i++) expect(cards[i - 1].added >= cards[i].added).toBe(true);
  });
});
