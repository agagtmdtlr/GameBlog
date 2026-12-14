import { describe, expect, it } from 'vitest';
import { DESK_LAYOUT } from './deskLayout';
import { BASKETBALL, basketballPixel, seamDistance } from './graphics/deskBasketball';
import { CHAIR } from './graphics/deskChair';
import { chairSeatSurface, onChairSeat } from './graphics/deskObjects';

// 의자 자리의 농구공 (2026-12-14 사용자 요청, docs/content/home/chair.md "농구공")

/** 단위 방향 → 그림 uv (`SphereGeometry`와 같은 셈, 그림 위가 v 0) */
const uvOf = (x: number, y: number, z: number): [number, number] => {
  const theta = Math.acos(y);
  const phi = Math.atan2(z, -x);
  return [((phi / (Math.PI * 2)) % 1 + 1) % 1, theta / Math.PI];
};
const norm = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

describe('농구공 그림', () => {
  it('큰 원 둘과 휜 이음매가 검고, 그 사이 가죽은 주황이다', () => {
    // 큰 원 위 (x = 0), 다른 큰 원 위 (y = 0), 휜 이음매 위 (z = 0에서 |x| = base − bend·y²)
    const y = 0.5;
    const cx = Math.sqrt(1 - y * y);
    const onCurve = (() => {
      // |x| = base + bend(z² − y²)를 z = 0 둘레에서 푼다
      for (let yy = 0; yy < 1; yy += 0.0005) {
        const xx = Math.sqrt(1 - yy * yy);
        if (Math.abs(xx - (BASKETBALL.curve.base - BASKETBALL.curve.bend * yy * yy)) < 0.002) return [xx, yy, 0] as [number, number, number];
      }
      throw new Error('휜 이음매를 못 찾았다');
    })();
    for (const d of [norm(0, y, cx), norm(0.6, 0, 0.8), onCurve] as [number, number, number][]) {
      expect(seamDistance(...d)).toBeLessThan(0.01);
      const [r, g] = basketballPixel(...uvOf(...d));
      expect(r).toBeLessThan(80);
      expect(g).toBeLessThan(60);
    }
    // 이음매에서 먼 가죽
    const panel = norm(0.35, 0.45, 0.82);
    expect(seamDistance(...panel)).toBeGreaterThan(0.1);
    const [r, g, b] = basketballPixel(...uvOf(...panel));
    expect(r).toBeGreaterThan(150);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('이음매가 공을 여덟 조각으로 나누고 조각마다 가죽이 넉넉하다', () => {
    // 구 위 고른 점 중 이음매 반폭 안에 드는 몫 (실제 공은 약 1할)
    let seam = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const phi = i * 2.399963;
      if (seamDistance(Math.cos(phi) * r, y, Math.sin(phi) * r) < BASKETBALL.seamHalfWidth) seam++;
    }
    expect(seam / n).toBeGreaterThan(0.03);
    expect(seam / n).toBeLessThan(0.12);
  });
});

describe('농구공 자리', () => {
  const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;

  it('의자 좌판 위에 올라가고, 공이 좌판 밖으로 나가지 않는다 (2026-12-14 사용자 결정: 의자 위)', () => {
    const chair = spotOf('chair');
    const [x, y] = spotOf('basketball');
    expect(onChairSeat(x, y, chair)).toBe(true);
    // 공 둘레가 좌판 안: 의자 제 좌표로 돌려 좌판 가운데에서 잰다
    const [cx, cy, turn, scale] = chair;
    const u = (x - cx) * Math.cos(turn) + (y - cy) * Math.sin(turn);
    const v = -(x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn) - CHAIR.seat.forward * scale;
    expect(Math.abs(u) + BASKETBALL.radius).toBeLessThanOrEqual((CHAIR.seat.width * scale) / 2);
    expect(Math.abs(v) + BASKETBALL.radius).toBeLessThanOrEqual((CHAIR.seat.depth * scale) / 2);
    expect(chairSeatSurface(chair)).toBeCloseTo(CHAIR.seat.top - CHAIR.seat.sink);
  });

  it('좌판 밖 점은 좌판 위가 아니다', () => {
    const chair = spotOf('chair');
    expect(onChairSeat(chair[0] + 5, chair[1], chair)).toBe(false);
    expect(onChairSeat(chair[0], chair[1] - 3, chair)).toBe(false);
  });
});
