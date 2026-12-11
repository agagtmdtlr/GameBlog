import { describe, expect, it } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, PILLS, SCREEN, dpadDirection, fitDistance, fitPointsDistance, toModel } from './layout';
import { LCD_INK, LCD_TEXEL, lcdBackground, paintLcd } from './lcdPaint';
import { HOME_TUNING } from './tuning';
import { DESK_KIND_SPECS, DESK_LAYOUT, DESK_REGISTRY } from './deskLayout';
import { CAMERA_RULE, cameraPage, frameCamera, readCameraRule } from './cameraLayout';
import LAYOUT_DATA from './layout.json';
import { readLayout } from '../../../lib/sceneObjects';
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

describe('책상 위 볼 마우스', () => {
  it('버튼 판은 몸체 윤곽 안, 곡면 위에 있고 옆면이 파인 버튼 자리 밑까지 내려온다', async () => {
    const { MOUSE, buttonGeometry, outlineRadius, surfaceHeight } = await import('./graphics/deskMouse');
    const { rim, lift, skirt, recess } = MOUSE.buttons;
    expect(skirt).toBeGreaterThan(lift);
    for (const side of [-1, 1] as const) {
      const position = buttonGeometry(side).getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        expect(outlineRadius(x, y)).toBeLessThanOrEqual(rim + 1e-6);
        expect(Math.sign(x)).toBe(side);
        // 윗면은 파지 않은 곡면 위, 옆면 밑은 판 아래로
        expect(z).toBeGreaterThan(surfaceHeight(x, y) - skirt - 1e-6);
        expect(z).toBeLessThanOrEqual(surfaceHeight(x, y) + lift + 1e-6);
        expect(z).toBeGreaterThan(surfaceHeight(x, y) - recess - skirt);
      }
    }
  });

  it('끝까지 누른 버튼 앞 끝도 파인 버튼 자리 바닥 위에 있다', async () => {
    const { MOUSE, surfaceHeight } = await import('./graphics/deskMouse');
    const { lift, recess, start, rim } = MOUSE.buttons;
    // 경첩이라 앞 끝(윤곽 몫 rim 위)에서 가장 많이 (travel) 내려간다
    for (const x of [0.02, 0.1, 0.2]) {
      const y = MOUSE.halfLength * (rim ** MOUSE.outline - (x / MOUSE.halfWidth) ** MOUSE.outline) ** (1 / MOUSE.outline);
      expect(surfaceHeight(x, y) + lift - MOUSE.press.travel).toBeGreaterThan(surfaceHeight(x, y, true));
    }
    expect(surfaceHeight(0.1, start + 0.2, true)).toBeCloseTo(surfaceHeight(0.1, start + 0.2) - recess, 3);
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

describe('책상 소품 배치 파일 (layout.json)', () => {
  it('CRT 모니터 두 대 구도의 자리다 (2026-12-11: 오른쪽이 주인공, 왼쪽 옆 모니터는 뒤에서 비스듬히 잘려 보임, 키보드는 주인공 앞 장패드 위, 소품은 앞에 모음. 스탠드 달력은 두 모니터 사이, 주인공 모니터 양옆에 스피커 한 쌍(왼쪽은 달력 뒤))', () => {
    expect(Object.fromEntries(DESK_LAYOUT.objects.map((o) => [o.id, o.spot]))).toEqual({
      handheld: [0.5, -1.7, 0.35, 1],
      magazine: [-2.2, -1.6, 0.4, 1],
      keyboard: [0.8, -0.7, -0.18, 1],
      mouse: [4.4, -0.25, -0.18, 1],
      discs: [-4.3, -0.9, 0, 1],
      earphones: [1.4, -0.9, -0.5, 1],
      clock: [3.5, -1.9, -0.35, 0.9],
      glass: [3.3, 0.2, 0.3, 0.9],
      deskMat: [-0.87, 0.14, -0.18, 1],
      calendar: [-2.4, 1.6, 0.35, 1],
      monitor: [1.6, 1.2, -0.18, 1],
      monitor2: [-4.2, 3.2, 0.5, 1],
      speakerLeft: [-1.2, 2.5, 0.15, 1],
      speakerRight: [4.6, 1.3, -0.45, 1],
    });
  });

  it('게임기는 크기를 바꾸지 않는다', () => {
    expect(HOME_TUNING.page('objects').params.handheld).toMatchObject({ axes: ['x', 'y', 'turn'], label: '게임기' });
  });

  it('오브젝트 배치 페이지는 배치 파일에 저장하고, 무더기는 크기를 바꾸지 않는다', () => {
    const page = HOME_TUNING.page('objects');
    expect(page.kind).toBe('objects');
    expect(page.store?.file).toBe('src/content/home/handheld/layout.json');
    expect(page.params.discs).toMatchObject({ space: 'plane', extent: 7, scale: [0.5, 2], axes: ['x', 'y', 'turn'], label: '게임 디스크 무더기' });
    expect(page.params.magazine).toMatchObject({ label: '잡지' });
    expect(page.store?.write(page.store.saved as never)).toEqual(LAYOUT_DATA);
  });

  it('재질 슬롯은 tuning.json의 materials 페이지에 있고 종류 명세가 같은 키를 가리킨다', () => {
    const keys = Object.values(DESK_KIND_SPECS).flatMap((spec) => spec.materials?.map((m) => m.key) ?? []);
    expect(keys.sort()).toEqual(Object.keys(HOME_TUNING.page('materials').params).sort());
  });

  it('모양 값이 없는 종류라 params를 적으면 거부한다', () => {
    const data = { version: 1, objects: [{ id: 'm', kind: 'magazine', space: 'desk', transform: [0, 0, 0, 1], params: { size: 2 } }] };
    expect(() => readLayout(data, DESK_REGISTRY)).toThrow('(m).params: 이 종류는 모양 값이 없다 (size)');
  });
});

describe('메인 카메라 구도 (layout.json camera)', () => {
  const DEG = Math.PI / 180;
  // 가로 1, 세로 2의 네모 윤곽 (z = 0.1)
  const outline = [-0.5, -1, 0.1, 0.5, -1, 0.1, 0.5, 1, 0.1, -0.5, 1, 0.1];
  const body = { radius: 0.5, aim: [0, -0.06] as const, outline, outlineCenter: [0.02, 0.03] as const };

  /** 규칙 값을 얹지 않은 구도 (옮기기 0, 거리 배수 1, 숙임 0) */
  const PLAIN = { fovY: 26, shift: [0, 0] as const, distance: 1, pitch: 0, portraitFill: 0.94 };

  it('배치 파일 값은 CRT 모니터 두 대 구도다 (2026-12-11: 오른쪽 모니터로 겨누고 왼쪽 옆 모니터와 앞 장패드까지 들어오게)', () => {
    expect(CAMERA_RULE).toEqual({ fovY: 26, shift: [-1, 0], distance: 1.3, pitch: -33, portraitFill: 0.94 });
  });

  it('규칙 값을 얹지 않으면 가로 화면은 공, 세로 화면은 윤곽에 맞춘다', () => {
    const wide = frameCamera(PLAIN, 16 / 9, body);
    expect(wide.target).toEqual([0, -0.06, 0]);
    expect(wide.position).toEqual([0, -0.06, fitDistance(0.5, 26 * DEG, 16 / 9)]);
    const tall = frameCamera(PLAIN, 0.5, body);
    expect(tall.target).toEqual([0.02, 0.03, 0]);
    const portrait = Math.min(fitDistance(0.5, 26 * DEG, 0.5), fitPointsDistance(outline, 0.02, 0.03, 26 * DEG, 0.5, 0.94));
    expect(tall.position).toEqual([0.02, 0.03, portrait]);
  });

  it('옮기기·거리 배수·숙임은 모든 화면 비율에서 같은 규칙으로 얹힌다', () => {
    const rule = { ...PLAIN, shift: [0.1, 0.2] as const, distance: 2, pitch: 30 };
    for (const aspect of [16 / 9, 1, 0.5]) {
      const base = frameCamera(PLAIN, aspect, body);
      const moved = frameCamera(rule, aspect, body);
      const d = base.position[2] * 2;
      expect(moved.target).toEqual([base.target[0] + 0.1, base.target[1] + 0.2, 0]);
      expect(moved.position[0]).toBeCloseTo(moved.target[0], 12);
      expect(moved.position[1]).toBeCloseTo(moved.target[1] + d * Math.sin(30 * DEG), 12);
      expect(moved.position[2]).toBeCloseTo(d * Math.cos(30 * DEG), 12);
    }
  });

  it('잘못된 camera 값은 어느 값인지 적어 거부한다', () => {
    const camera = (patch: object) => ({ camera: { ...CAMERA_RULE, ...patch } });
    expect(() => readCameraRule({})).toThrow('camera: 객체');
    expect(() => readCameraRule(camera({ fovY: 5 }))).toThrow('camera.fovY');
    expect(() => readCameraRule(camera({ shift: [0] }))).toThrow('camera.shift');
    expect(() => readCameraRule(camera({ zoom: 2 }))).toThrow('모르는 값 (zoom)');
  });

  it('카메라 페이지와 소품 배치 페이지는 같은 배치 파일에 한 내용으로 저장한다', () => {
    expect(HOME_TUNING.page('camera').store?.file).toBe('src/content/home/handheld/layout.json');
    expect(HOME_TUNING.values.camera).toEqual(CAMERA_RULE);
    HOME_TUNING.set('camera', 'fovY', 30);
    try {
      const files = HOME_TUNING.saveFiles().filter((f) => f.file === 'src/content/home/handheld/layout.json');
      expect(files).toHaveLength(1);
      expect(files[0].values).toEqual({ ...LAYOUT_DATA, camera: { ...LAYOUT_DATA.camera, fovY: 30 } });
      HOME_TUNING.set('objects', 'magazine', [2, 0.5, -0.42, 1]);
      const both = HOME_TUNING.saveFiles().filter((f) => f.file === 'src/content/home/handheld/layout.json');
      expect(both).toHaveLength(1);
      const data = both[0].values as typeof LAYOUT_DATA;
      expect(data.camera.fovY).toBe(30);
      expect(data.objects.find((o) => o.id === 'magazine')?.transform).toEqual([2, 0.5, -0.42, 1]);
    } finally {
      HOME_TUNING.resetToSaved('camera', 'fovY');
      HOME_TUNING.resetToSaved('objects', 'magazine');
    }
  });
});

describe('카메라 구도 페이지', () => {
  it('배치 값 페이지라 배치 앱에서 고친다 (실제 화면 편집기는 넘기기에서 뺀다)', () => {
    expect(cameraPage().placement).toBe(true);
  });
});
