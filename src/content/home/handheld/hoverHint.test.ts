import { describe, expect, it } from 'vitest';
import { hintFor, placeHint, type HintTarget } from './hoverHint';
import type { HandheldControl } from './graphics/handheldModel';

const CONTROLS: HandheldControl[] = ['left', 'right', 'up', 'down', 'a', 'b', 'select', 'start', 'screen'];

describe('hintFor', () => {
  it('모든 버튼·화면에 글이 있다', () => {
    for (const control of CONTROLS) {
      expect(hintFor({ kind: 'handheld', control }, false).text).not.toBe('');
      expect(hintFor({ kind: 'monitor', control, side: false }, false).text).not.toBe('');
      expect(hintFor({ kind: 'monitor', control, side: true }, false).text).not.toBe('');
    }
  });

  it('버튼 글은 하는 일(handheldPage의 ACTIONS)을 따른다', () => {
    const text = (control: HandheldControl) => hintFor({ kind: 'handheld', control }, false).text;
    expect(new Set(['left', 'up', 'b'].map((c) => text(c as HandheldControl)))).toEqual(new Set(['previous']));
    expect(new Set(['right', 'down'].map((c) => text(c as HandheldControl)))).toEqual(new Set(['next']));
    expect(text('a')).toBe(text('start'));
  });

  it('옆 모니터 화면은 다음으로, 주인공 모니터·게임기 화면은 열기다', () => {
    expect(hintFor({ kind: 'monitor', control: 'screen', side: true }, false).text).toContain('next');
    expect(hintFor({ kind: 'monitor', control: 'screen', side: false }, false).text).toContain('open');
    expect(hintFor({ kind: 'handheld', control: 'screen' }, false).text).toContain('open');
  });

  it('스피커·라디오 글은 음악 상태를 따른다', () => {
    const speaker: HintTarget = { kind: 'speaker' };
    expect(hintFor(speaker, false).text).toContain('play');
    expect(hintFor(speaker, true).text).toContain('stop');
  });

  it('글은 영어 소문자다', () => {
    const all: HintTarget[] = [
      ...CONTROLS.map((control): HintTarget => ({ kind: 'handheld', control })),
      ...CONTROLS.map((control): HintTarget => ({ kind: 'monitor', control, side: true })),
      { kind: 'key' },
      { kind: 'mouse' },
      { kind: 'speaker' },
    ];
    for (const target of all)
      for (const on of [false, true]) {
        const hint = hintFor(target, on);
        for (const line of [hint.text, hint.sub ?? '']) expect(line).toBe(line.toLowerCase());
      }
  });
});

describe('placeHint', () => {
  const W = 800;
  const H = 600;

  it('넓으면 포인터 위에, 꼬리 쪽이 포인터에 오게 놓는다', () => {
    const spot = placeHint(400, 300, 120, 40, W, H);
    expect(spot.below).toBe(false);
    expect(spot.flipX).toBe(false);
    expect(spot.top + 40).toBeLessThan(300);
    expect(spot.left).toBeLessThan(400);
    expect(spot.left + 120).toBeGreaterThan(400);
  });

  it('위가 모자라면 아래로, 오른쪽이 모자라면 왼쪽으로 뒤집는다', () => {
    const top = placeHint(400, 10, 120, 40, W, H);
    expect(top.below).toBe(true);
    expect(top.top).toBeGreaterThan(10);
    const right = placeHint(790, 300, 120, 40, W, H);
    expect(right.flipX).toBe(true);
    expect(right.left + 120).toBeLessThanOrEqual(W);
  });

  it('어디에 있어도 틀 안이다', () => {
    for (const [x, y] of [
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
      [5, 300],
    ]) {
      const spot = placeHint(x, y, 200, 50, W, H);
      expect(spot.left).toBeGreaterThanOrEqual(0);
      expect(spot.top).toBeGreaterThanOrEqual(0);
      expect(spot.left + 200).toBeLessThanOrEqual(W);
      expect(spot.top + 50).toBeLessThanOrEqual(H);
    }
  });
});
