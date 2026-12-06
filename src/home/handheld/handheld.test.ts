import { describe, expect, it } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, PILLS, SCREEN, dpadDirection, easeInOutCubic, fitDistance, fitPlaneDistance, fitPointsDistance, toModel } from './layout';
import { LCD_INK, LCD_TEXEL, lcdBackground, paintLcd } from './lcdPaint';
import { loadingMask, loadingPanel, signalMask } from './tvSignal';
import { HOME_TUNING } from './tuning';
import { SOCKET, circle, cross, dedupe, handheldSockets, stadium, type Point } from './sockets';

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

describe('로딩 화면', () => {
  /** 시험용 고정 난수 */
  const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  it('노이즈 위 가운데 빈 판에 LOADING과 진행 막대가 있고, 막대는 진행만큼 찬다', () => {
    const width = 160;
    const height = 144;
    const { box, bar } = loadingPanel(width, height);
    expect(Math.abs(box.top + box.height / 2 - height / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.left + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    const empty = loadingMask(width, height, 0, seeded());
    const half = loadingMask(width, height, 0.5, seeded());
    const full = loadingMask(width, height, 1, seeded());
    // 판 밖은 노이즈
    const outside = [...empty.keys()].filter((i) => {
      const x = i % width;
      const y = Math.floor(i / width);
      return x < box.left || x >= box.left + box.width || y < box.top || y >= box.top + box.height;
    });
    const dark = outside.reduce((n, i) => n + empty[i], 0) / outside.length;
    expect(dark).toBeGreaterThan(0.25);
    expect(dark).toBeLessThan(0.7);
    // 막대 안쪽 줄의 채운 칸
    const row = bar.top + Math.floor(bar.height / 2);
    const filled = (mask: Uint8Array) => {
      let n = 0;
      for (let x = bar.left + 2; x < bar.left + bar.width - 2; x++) n += mask[row * width + x];
      return n;
    };
    expect(filled(empty)).toBe(0);
    expect(filled(full)).toBe(bar.width - 4);
    expect(Math.abs(filled(half) - (bar.width - 4) / 2)).toBeLessThanOrEqual(1);
  });

  it('신호가 잡히는 연출은 노이즈에서 시작해 끝에서 그림 그대로가 된다', () => {
    const width = 160;
    const height = 144;
    const picture = new Uint8Array(width * height);
    for (let i = 0; i < picture.length; i++) picture[i] = (i % width) < width / 2 ? 1 : 0;
    expect(signalMask(picture, width, height, 1, seeded())).toEqual(picture);
    const same = (mask: Uint8Array) => mask.reduce((n, v, i) => n + (v === picture[i] ? 1 : 0), 0) / mask.length;
    expect(same(signalMask(picture, width, height, 0, seeded()))).toBeLessThan(0.7);
    expect(same(signalMask(picture, width, height, 0.9, seeded()))).toBeGreaterThan(same(signalMask(picture, width, height, 0.3, seeded())));
  });

  it('액정 정면 거리에서 판이 화면의 좁은 쪽을 fill 몫만큼 채운다', () => {
    const fov = Math.PI / 6;
    const tan = Math.tan(fov / 2);
    const wide = fitPlaneDistance(1, 0.9, fov, 2, 0.9);
    expect(0.45 / wide).toBeCloseTo(tan * 0.9);
    const tall = fitPlaneDistance(1, 0.9, fov, 0.5, 0.9);
    expect(0.5 / tall).toBeCloseTo(tan * 0.5 * 0.9);
  });

  it('카메라 무빙 곡선은 0에서 1로 천천히 출발해 천천히 멈춘다', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(2)).toBe(1);
  });
});

describe('책상 위 옛 키보드', () => {
  it('키는 키 배열 안에 겹치지 않게 놓인다', async () => {
    const { KEY_AREA, keyboardLayout } = await import('./graphics/deskKeyboard');
    const keys = keyboardLayout();
    expect(keys.length).toBe(101);
    for (const key of keys) {
      expect(key.x).toBeGreaterThanOrEqual(0);
      expect(key.y).toBeGreaterThanOrEqual(0);
      expect(key.x + key.w).toBeLessThanOrEqual(KEY_AREA.width + 1e-9);
      expect(key.y + key.h).toBeLessThanOrEqual(KEY_AREA.depth + 1e-9);
    }
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i];
        const b = keys[j];
        const overlap = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
        expect(overlap, `${a.legend.join(' ')} / ${b.legend.join(' ')}`).toBe(false);
      }
    }
  });

  it('키캡은 윗 케이스 위로 나오고, 끝까지 눌러도 키 밑 판에 닿지 않는다', async () => {
    const { KEYBOARD } = await import('./graphics/deskKeyboard');
    const plateTop = -0.012 + 0.014;
    const capTop = -0.012 + KEYBOARD.capRest + KEYBOARD.capHeight * KEYBOARD.unit;
    const rimTop = KEYBOARD.topCase.height - KEYBOARD.topCase.sink;
    expect(-0.012 + KEYBOARD.capRest - KEYBOARD.press.travel).toBeGreaterThan(plateTop);
    expect(capTop - KEYBOARD.press.travel).toBeGreaterThan(rimTop);
  });
});

describe('버튼·스피커 구멍', () => {
  const inside = (p: Point, poly: readonly Point[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const sockets = handheldSockets();
  const byName = (name: string) => sockets.find((s) => s.name === name)!;

  it('윤곽은 시계 반대 방향이고 접시 바닥은 테두리와 점 수가 같다', () => {
    for (const s of sockets) {
      const area = s.rim.reduce((sum, [x, y], i) => {
        const [nx, ny] = s.rim[(i + 1) % s.rim.length];
        return sum + x * ny - nx * y;
      }, 0);
      expect(area, s.name).toBeGreaterThan(0);
      if (s.floor) expect(s.floor.length, s.name).toBe(s.rim.length);
    }
  });

  it('구멍은 앞면 뚜껑 안에 있고 서로 겹치지 않는다', () => {
    const lid = { x0: -BODY.width / 2 + BODY.bevel, x1: BODY.width / 2 - BODY.bevel, y0: -BODY.height / 2 + BODY.bevel, y1: BODY.height / 2 - BODY.bevel };
    const corner = BODY.radii[2] - BODY.bevel;
    for (const s of sockets) {
      for (const [x, y] of s.rim) {
        expect(x > lid.x0 && x < lid.x1 && y > lid.y0 && y < lid.y1, s.name).toBe(true);
        // 오른쪽 아래 큰 둥근 모서리
        const cx = lid.x1 - corner;
        const cy = lid.y0 + corner;
        if (x > cx && y < cy) expect(Math.hypot(x - cx, y - cy), s.name).toBeLessThan(corner);
      }
    }
    for (const a of sockets) {
      for (const b of sockets) {
        if (a === b) continue;
        expect(a.rim.some((p) => inside(p, b.rim)), `${a.name} / ${b.name}`).toBe(false);
      }
    }
  });

  it('버튼은 구멍 벽과 틈을 두고 들어간다', () => {
    for (const name of ['a', 'b'] as const) {
      const c = toModel(FACE_BUTTONS[name].x, FACE_BUTTONS[name].y);
      const hole = byName(name).hole;
      for (const [x, y] of hole) expect(Math.hypot(x - c[0], y - c[1])).toBeCloseTo(FACE_BUTTONS.radius + SOCKET.gap);
      for (const p of circle(c, FACE_BUTTONS.radius + SOCKET.gap * 0.9)) expect(inside(p, hole)).toBe(true);
    }
    for (const name of ['select', 'start'] as const) {
      const c = toModel(PILLS[name].x, PILLS[name].y);
      const button = stadium(c, PILLS.length + SOCKET.gap * 1.8, PILLS.thickness + SOCKET.gap * 1.8, PILLS.angle);
      for (const p of button) expect(inside(p, byName(name).hole), name).toBe(true);
    }
    const dpad = byName('dpad');
    const c = toModel(DPAD.x, DPAD.y);
    for (const p of cross(c, DPAD.span + SOCKET.gap, DPAD.arm + SOCKET.gap)) expect(inside(p, dedupe(dpad.hole))).toBe(true);
    // 십자 구멍 모서리가 둥근 접시 바닥 안에 든다.
    for (const p of dedupe(dpad.hole)) expect(inside(p, dpad.floor!)).toBe(true);
  });

  it('눌린 버튼 밑도 구멍 밑바닥 위에 있다', () => {
    expect(FACE_BUTTONS.pressedLift - 7).toBeGreaterThan(-SOCKET.depth);
    expect(PILLS.pressedLift - (PILLS.lift + 3)).toBeGreaterThan(-SOCKET.depth);
    expect(-5 - Math.sin(DPAD.tilt) * (DPAD.span / 2)).toBeGreaterThan(-SOCKET.depth);
  });
});

describe('메인 페이지 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(HOME_TUNING.problems).toEqual([]);
  });
});
