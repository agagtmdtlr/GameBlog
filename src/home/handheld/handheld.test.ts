import { describe, expect, it } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, PILLS, SCREEN, dpadDirection, fitDistance, fitPointsDistance, toModel } from './layout';
import { LCD_INK, LCD_TEXEL, lcdBackground, paintLcd } from './lcdPaint';

describe('게임기 파츠 배치', () => {
  it('그림 좌표를 가운데 원점, y 위 모델 좌표로 옮긴다', () => {
    expect(toModel(0, 0)).toEqual([-BODY.width / 2, BODY.height / 2]);
    expect(toModel(BODY.width / 2, BODY.height / 2)).toEqual([0, 0]);
  });

  it('액정 창은 화면 테두리 안에, 버튼은 몸체 안에 있다', () => {
    expect(SCREEN.x).toBeGreaterThan(BEZEL.x);
    expect(SCREEN.x + SCREEN.width).toBeLessThan(BEZEL.x + BEZEL.width);
    expect(SCREEN.y + SCREEN.height).toBeLessThan(BEZEL.y + BEZEL.height);
    expect(SCREEN.width / SCREEN.height).toBeCloseTo(160 / 144);
    for (const at of [FACE_BUTTONS.a, FACE_BUTTONS.b, PILLS.select, PILLS.start, DPAD]) {
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(BODY.width);
      expect(at.y).toBeGreaterThan(BEZEL.y + BEZEL.height);
      expect(at.y).toBeLessThan(BODY.height);
    }
  });

  it('눌린 버튼도 몸체 위로 조금 나와 있다', () => {
    expect(FACE_BUTTONS.pressedLift).toBeGreaterThan(0);
    expect(FACE_BUTTONS.pressedLift).toBeLessThan(FACE_BUTTONS.lift);
    expect(PILLS.pressedLift).toBeGreaterThan(0);
    expect(PILLS.pressedLift).toBeLessThan(PILLS.lift);
  });

  it('십자 버튼은 더 벗어난 축의 팔을 고른다', () => {
    expect(dpadDirection(8, 1)).toBe('right');
    expect(dpadDirection(-8, 2)).toBe('left');
    expect(dpadDirection(1, 9)).toBe('up');
    expect(dpadDirection(-2, -9)).toBe('down');
  });

  it('좁은 화면일수록 카메라가 멀어진다', () => {
    const fov = (26 * Math.PI) / 180;
    expect(fitDistance(1, fov, 0.5)).toBeGreaterThan(fitDistance(1, fov, 1.5));
    expect(fitDistance(1, fov, 2)).toBeCloseTo(1 / Math.sin(fov / 2));
  });

  it('점들의 윤곽에 붙여 맞춘 거리에서 가장 바깥 점이 화면 가장자리의 fill 몫에 닿는다', () => {
    const fov = Math.PI / 4;
    const points = [-1, -0.5, 0, 1, 0.5, 0, 0, 0, 0.2];
    const aspect = 0.5;
    const d = fitPointsDistance(points, 0, 0, fov, aspect, 0.9);
    expect(1 / d).toBeCloseTo(Math.tan(fov / 2) * aspect * 0.9);
    // 같은 점들을 감싼 공보다 가깝다
    expect(d).toBeLessThan(fitDistance(Math.hypot(1, 0.5), fov, aspect));
  });
});

describe('액정 텍스처', () => {
  it('어두운 픽셀 칸은 잉크색, 격자 줄은 바탕색으로 남는다', () => {
    const width = 3;
    const height = 2;
    const background = lcdBackground(width, height);
    const out = new Uint8ClampedArray(background.length);
    const mask = [0, 1, 0, 0, 0, 0];
    paintLcd(mask, width, height, background, out);
    const w = width * LCD_TEXEL;
    const at = (u: number, v: number) => Array.from(out.slice((v * w + u) * 4, (v * w + u) * 4 + 3));
    expect(at(LCD_TEXEL + 1, 1)).toEqual([...LCD_INK]);
    expect(at(LCD_TEXEL, 1)).toEqual(Array.from(background.slice((1 * w + LCD_TEXEL) * 4, (1 * w + LCD_TEXEL) * 4 + 3)));
    // 빈 픽셀 칸은 바탕 그대로, 어두운 픽셀의 오른쪽 아래 이웃은 그림자로 어두워진다.
    expect(at(1, 1)).toEqual(Array.from(background.slice((1 * w + 1) * 4, (1 * w + 1) * 4 + 3)));
    const shadowIndex = ((LCD_TEXEL + 1) * w + LCD_TEXEL * 2 + 1) * 4;
    expect(out[shadowIndex]).toBeLessThan(background[shadowIndex]);
  });
});
