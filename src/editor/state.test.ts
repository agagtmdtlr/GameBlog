import { describe, expect, it } from 'vitest';
import {
  autoStep,
  clampPanelWidth,
  contentIdOf,
  displayColor,
  editorHref,
  initialPage,
  insertWhereValid,
  layoutAppHref,
  linearToSrgb,
  moveItem,
  readEditorState,
  srgbToLinear,
  stepPage,
  storedColor,
  writeEditorState,
} from './state';

describe('편집기 주소 상태', () => {
  it('&edit는 값이 없어도 켜짐이고, &shader로 페이지를 기억한다', () => {
    expect(readEditorState('?content=meadow&edit')).toEqual({ open: true, shader: null });
    expect(readEditorState('?content=meadow&edit&shader=grass')).toEqual({ open: true, shader: 'grass' });
    expect(readEditorState('?content=meadow&edit=0')).toEqual({ open: false, shader: null });
    expect(readEditorState('?content=meadow')).toEqual({ open: false, shader: null });
  });

  it('주소에 쓰고 지우며 다른 값은 그대로 둔다', () => {
    const base = 'http://localhost:5173/?content=meadow#x';
    const opened = writeEditorState(base, { open: true, shader: 'grass' });
    expect(opened).toBe('http://localhost:5173/?content=meadow&edit&shader=grass#x');
    expect(readEditorState(new URL(opened).search)).toEqual({ open: true, shader: 'grass' });
    expect(writeEditorState(opened, { open: false, shader: 'grass' })).toBe(base);
    expect(writeEditorState(base, { open: true, shader: null })).toBe('http://localhost:5173/?content=meadow&edit#x');
  });

  it('오브젝트 모드와 고른 오브젝트를 주소에 남긴다', () => {
    expect(readEditorState('?edit&mode=objects&object=magazine')).toEqual({ open: true, shader: null, mode: 'objects', object: 'magazine' });
    expect(readEditorState('?edit&mode=other')).toEqual({ open: true, shader: null });
    const base = 'http://localhost:5173/';
    const url = writeEditorState(base, { open: true, shader: 'post', mode: 'objects', object: 'magazine' });
    expect(url).toBe('http://localhost:5173/?edit&shader=post&mode=objects&object=magazine');
    expect(writeEditorState(url, { open: true, shader: 'post' })).toBe('http://localhost:5173/?edit&shader=post');
    expect(writeEditorState(url, { open: false, shader: null })).toBe(base);
  });

  it('콘텐츠 id는 ?content=이다 (옛 ?scene=도 읽고, 걷은 미니 게임의 옛 ?game=은 보지 않는다)', () => {
    expect(contentIdOf('?game=snake&edit')).toBeNull();
    expect(contentIdOf('?content=meadow&edit')).toBe('meadow');
    expect(contentIdOf('?scene=meadow')).toBe('meadow');
    expect(contentIdOf('')).toBeNull();
  });
});

describe('페이지 넘기기', () => {
  const ids = ['environment', 'grass', 'rain'];

  it('앞뒤로 넘기고 끝에서 돈다', () => {
    expect(stepPage(ids, 'grass', 1)).toBe('rain');
    expect(stepPage(ids, 'rain', 1)).toBe('environment');
    expect(stepPage(ids, 'environment', -1)).toBe('rain');
    expect(stepPage(ids, 'nope', 1)).toBe('environment');
    expect(stepPage([], null, 1)).toBeNull();
  });

  it('처음 페이지는 주소의 페이지, 없으면 첫 페이지', () => {
    expect(initialPage(ids, 'rain')).toBe('rain');
    expect(initialPage(ids, 'nope')).toBe('environment');
    expect(initialPage([], 'rain')).toBeNull();
  });
});

describe('패널 값', () => {
  it('패널 폭은 최소 280, 화면의 60%까지', () => {
    expect(clampPanelWidth(Number.NaN, 1600)).toBe(360);
    expect(clampPanelWidth(100, 1600)).toBe(280);
    expect(clampPanelWidth(1200, 1600)).toBe(960);
    expect(clampPanelWidth(500, 400)).toBe(280);
  });

  it('선형 색은 sRGB로 보여 주고 되돌린다', () => {
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBeCloseTo(1);
    expect(linearToSrgb(0.214)).toBeCloseTo(0.5, 2);
    for (const c of [0, 0.001, 0.05, 0.3, 0.9]) expect(srgbToLinear(linearToSrgb(c))).toBeCloseTo(c, 6);
    expect(displayColor([0.214, 0, 1], 'linear')[0]).toBeCloseTo(0.5, 2);
    expect(displayColor([0.5, 0, 1], 'srgb')).toEqual([0.5, 0, 1]);
    expect(storedColor(displayColor([0.2, 0.4, 0.6], 'linear'), 'linear').map((c) => +c.toFixed(6))).toEqual([0.2, 0.4, 0.6]);
  });

  it('슬라이더 한 칸은 범위의 1/1000쯤인 보기 좋은 수', () => {
    expect(autoStep(0, 1)).toBe(0.001);
    expect(autoStep(0, 500)).toBe(0.5);
    expect(autoStep(-2, 2)).toBeCloseTo(0.005);
    expect(autoStep(1, 1)).toBe(0.001);
  });
});

describe('목록 고치기', () => {
  it('항목을 다른 자리로 옮긴다', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });

  it('규칙에 맞는 가장 뒤 자리에 더한다', () => {
    // 'z'는 늘 맨 뒤여야 한다
    const zLast = (list: readonly string[]) => (list.includes('z') && list[list.length - 1] !== 'z' ? 'z는 맨 뒤' : null);
    expect(insertWhereValid(['a', 'z'], 'b', zLast)).toEqual(['a', 'b', 'z']);
    expect(insertWhereValid(['a'], 'b', zLast)).toEqual(['a', 'b']);
    expect(insertWhereValid(['a'], 'b', () => '안 됨')).toBeNull();
  });
});

describe('셰이더 편집기 ↔ 배치 앱 전환 주소', () => {
  it('같은 서버의 상대 주소로 오간다', () => {
    expect(layoutAppHref('home')).toBe('layout.html?content=home');
    expect(editorHref('home')).toBe('./?edit');
    expect(editorHref('meadow')).toBe('./?content=meadow&edit');
    expect(new URL(layoutAppHref('home'), 'http://localhost:25180/?edit').href).toBe('http://localhost:25180/layout.html?content=home');
    expect(new URL(editorHref('home'), 'http://localhost:25180/layout.html?content=home&edit&mode=objects').href).toBe('http://localhost:25180/?edit');
  });
});
