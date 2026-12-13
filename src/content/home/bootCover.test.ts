import { describe, expect, it } from 'vitest';
import { titleCardRect } from '../../lib/shading/post/passes/titleCard/params';
import { TITLE_CARD_LOOK } from '../../lib/titleCard';
import { BOOT_MIN_MS, FONT_WAIT_MS, bootTarget, bootTitleBox, easeProgress, frameBox, revealOpacity } from './bootCover';

describe('로딩 화면 (노을 표지)', () => {
  it('진행은 3D, 그림, 글꼴, 최소 시간이 다 차야 1이다', () => {
    expect(bootTarget(false, false, false, 0)).toBe(0);
    expect(bootTarget(true, true, true, BOOT_MIN_MS)).toBeCloseTo(1);
    expect(bootTarget(true, true, false, BOOT_MIN_MS)).toBeLessThan(1);
    // 글꼴이 늦으면 기다리는 한도를 넘긴 뒤 글꼴 몫을 채운다
    expect(bootTarget(true, true, false, FONT_WAIT_MS)).toBeCloseTo(1);
  });

  it('진행 줄은 목표를 넘지 않고 따라간다', () => {
    let shown = 0;
    for (let i = 0; i < 200; i++) shown = easeProgress(shown, 0.6);
    expect(shown).toBeCloseTo(0.6);
    expect(easeProgress(0.5, 0.5)).toBe(0.5);
  });

  it('4:3 틀은 화면 안 가장 큰 크기로 가운데에 있다', () => {
    expect(frameBox(1600, 900)).toEqual({ left: 200, top: 0, width: 1200, height: 900 });
    expect(frameBox(1024, 1000)).toEqual({ left: 0, top: 116, width: 1024, height: 768 });
  });

  it('제목은 장면 제목 카드와 같은 자리에 놓인다', () => {
    const values = { width: 0.86, top: 0.04, offsetX: 0 };
    const box = bootTitleBox(1600, 900, values);
    const [u, v, w, h] = titleCardRect(values, 4 / 3, TITLE_CARD_LOOK.width / TITLE_CARD_LOOK.height);
    expect(box.left).toBeCloseTo(200 + u * 1200);
    expect(box.top).toBeCloseTo((1 - v - h) * 900);
    expect(box.width).toBeCloseTo(w * 1200);
    expect(box.height).toBeCloseTo(h * 900);
    // 틀 위쪽 여백 `top`만큼 내려와 있고, 그림 비율을 지킨다
    expect(box.top).toBeCloseTo(0.04 * 900);
    expect(box.width / box.height).toBeCloseTo(TITLE_CARD_LOOK.width / TITLE_CARD_LOOK.height);
  });

  it('걷힐 때 진행 줄이 먼저, 제목이 가장 늦게 빠진다', () => {
    expect(revealOpacity(1)).toEqual({ sky: 1, title: 1, progress: 1 });
    expect(revealOpacity(0)).toEqual({ sky: 0, title: 0, progress: 0 });
    const mid = revealOpacity(0.5);
    expect(mid.progress).toBeLessThan(mid.sky);
    expect(mid.title).toBeGreaterThan(mid.sky);
  });
});
