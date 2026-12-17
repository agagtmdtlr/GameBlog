import { describe, expect, it } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, MODEL_SCALE } from '../../lib/handheld/layout';
import { DEVICE, DEVICE_HALF_WIDTH, DEVICE_TOP, onDevice } from './objects/device';
import { BUSHES, MOSS, SHELVES, TOADSTOOLS, VINES } from './objects/growth';
import { COLUMNS, LAST_STAGE, PlantToy, ROWS } from './objects/plantToy';
import { groundHeight, islandEdge, onIsland } from './objects/terrain';
import { LAYOUT } from './placement';

describe('섬', () => {
  it('가운데가 가장자리보다 솟아 있다', () => {
    for (let a = 0; a < 6.28; a += 0.3) {
      const edge = islandEdge(a);
      expect(groundHeight(Math.cos(a) * edge, Math.sin(a) * edge)).toBeLessThan(groundHeight(0, 0));
    }
  });

  it('놓인 오브제는 모두 섬 위에 있다', () => {
    for (const object of LAYOUT.objects) {
      const [x, y] = object.spot;
      expect(onIsland(x, -y), object.id).toBe(true);
    }
  });
});

describe('게임기에 붙은 것', () => {
  /** 앞면의 점이 그림 좌표(왼쪽 위 원점, 너비 100)에서 어디인지 */
  const onFace = ([x, y]: readonly number[]) => [(x + DEVICE_HALF_WIDTH) / MODEL_SCALE, BODY.height - (y + DEVICE.buried) / MODEL_SCALE];

  it('겉면 좌표는 땅에서 0, 꼭대기에서 1이다', () => {
    expect(onDevice('left', 0.5, 0).position[1]).toBe(0);
    expect(onDevice('left', 0.5, 1).position[1]).toBeCloseTo(DEVICE_TOP);
    expect(onDevice('top', 0.5, 0.5).position[1]).toBeCloseTo(DEVICE_TOP);
  });

  it('앞면의 덩굴은 화면 테두리와 버튼을 가리지 않는다', () => {
    for (const vine of VINES) {
      for (const p of vine.path.filter(({ normal }) => normal[2] === 1)) {
        const [x, y] = onFace(p.position);
        const inBezel = x > BEZEL.x && x < BEZEL.x + BEZEL.width && y > BEZEL.y && y < BEZEL.y + BEZEL.height;
        expect(inBezel, `${x}, ${y}`).toBe(false);
        for (const button of [DPAD, FACE_BUTTONS.a, FACE_BUTTONS.b]) expect(Math.hypot(x - button.x, y - button.y)).toBeGreaterThan(8);
      }
    }
  });

  it('덤불과 빨간 버섯은 윗면 오른쪽, 선반버섯은 오른쪽 옆면에 모인다', () => {
    for (const { at } of [...BUSHES, ...TOADSTOOLS]) {
      expect(at.normal).toEqual([0, 1, 0]);
      expect(at.position[0]).toBeGreaterThan(0);
    }
    for (const { at } of SHELVES) expect(at.normal).toEqual([1, 0, 0]);
  });

  it('이끼 띠는 겉면 안에 있다', () => {
    for (const { from, to } of MOSS) for (const v of [...from, ...to]) expect(v >= 0 && v <= 1).toBe(true);
  });
});

describe('화분 놀이', () => {
  it('A로 꽃까지 자라고 B로 씨앗까지 줄어든다', () => {
    const toy = new PlantToy();
    for (let i = 0; i < 9; i++) toy.press('a');
    expect(toy.stage).toBe(LAST_STAGE);
    expect(toy.press('a')).toBe(false);
    for (let i = 0; i < 9; i++) toy.press('b');
    expect(toy.stage).toBe(0);
  });

  it('START는 씨앗으로 되돌리고, 그림은 늘 액정 칸에 맞는다', () => {
    const toy = new PlantToy();
    for (const button of ['left', 'left', 'left', 'a', 'a', 'select'] as const) toy.press(button);
    expect(toy.lean).toBe(-2);
    const cells = toy.cells();
    expect(cells).toHaveLength(COLUMNS * ROWS);
    expect(cells.every((tone) => tone >= 0 && tone <= 3)).toBe(true);
    toy.press('start');
    expect([toy.stage, toy.lean]).toEqual([0, 0]);
  });
});
