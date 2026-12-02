import { describe, expect, it } from 'vitest';
import { UndoHistory } from './undo';

const change = (key: string, before: number, after: number) => ({ page: 'p', key, before, after });

describe('실행 취소', () => {
  it('묶음을 되돌리고 다시 한다', () => {
    const history = new UndoHistory<number>();
    history.push([change('a', 0, 1)], 0);
    history.push([change('b', 0, 2), change('c', 0, 3)], 1000);
    expect(history.undo()).toEqual([change('b', 0, 2), change('c', 0, 3)]);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toEqual([change('b', 0, 2), change('c', 0, 3)]);
    expect(history.undo()?.length).toBe(2);
    expect(history.undo()).toEqual([change('a', 0, 1)]);
    expect(history.undo()).toBeNull();
    expect(history.canUndo).toBe(false);
  });

  it('같은 값을 잇달아 바꾸면 한 묶음으로 합치고, 새 동작은 다시 하기를 비운다', () => {
    const history = new UndoHistory<number>(600);
    history.push([change('a', 0, 1)], 0);
    history.push([change('a', 1, 2)], 100);
    history.push([change('a', 2, 3)], 200);
    // 시간이 지나면 새 묶음
    history.push([change('a', 3, 4)], 2000);
    expect(history.undo()).toEqual([change('a', 3, 4)]);
    expect(history.undo()).toEqual([change('a', 0, 3)]);
    history.redo();
    history.push([change('b', 0, 1)], 3000);
    expect(history.canRedo).toBe(false);
  });

  it('되돌린 뒤 바로 같은 값을 바꾸면 합치지 않는다', () => {
    const history = new UndoHistory<number>(600);
    history.push([change('a', 0, 1)], 0);
    history.push([change('b', 0, 1)], 10);
    history.undo();
    history.push([change('a', 1, 5)], 20);
    expect(history.undo()).toEqual([change('a', 1, 5)]);
    expect(history.undo()).toEqual([change('a', 0, 1)]);
  });

  it('같은 동작 번호의 바뀜은 시간과 상관없이 한 묶음이고, 다른 동작과는 합치지 않는다', () => {
    const history = new UndoHistory<number[]>(600);
    history.push([{ page: 'objects', key: 'a', before: [0], after: [1] }], 0, 1);
    history.push([{ page: 'objects', key: 'a', before: [1], after: [2] }], 5000, 1);
    history.push([{ page: 'objects', key: 'b', before: [7], after: [8] }], 9000, 1);
    // 다음 끌기는 바로 이어도 새 묶음이다
    history.push([{ page: 'objects', key: 'a', before: [2], after: [3] }], 9100, 2);
    expect(history.undo()).toEqual([{ page: 'objects', key: 'a', before: [2], after: [3] }]);
    expect(history.undo()).toEqual([
      { page: 'objects', key: 'a', before: [0], after: [2] },
      { page: 'objects', key: 'b', before: [7], after: [8] },
    ]);
    expect(history.canUndo).toBe(false);
  });
});
