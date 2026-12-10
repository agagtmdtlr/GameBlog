import { describe, expect, it } from 'vitest';
import { OwnedList } from './owned';

describe('OwnedList', () => {
  it('넣은 것을 그대로 돌려주고, 반대 차례로 끊는다', () => {
    const list = new OwnedList();
    const order: string[] = [];
    const a = { dispose: () => order.push('a') };
    expect(list.own(a)).toBe(a);
    list.own(() => order.push('b'));
    list.own({ dispose: () => order.push('c') });
    list.disposeAll();
    expect(order).toEqual(['c', 'b', 'a']);
  });

  it('한 번 끊은 것은 다시 끊지 않는다', () => {
    const list = new OwnedList();
    let count = 0;
    list.own(() => count++);
    list.disposeAll();
    list.disposeAll();
    expect(count).toBe(1);
  });

  it('하나가 던져도 나머지를 끊고 첫 오류를 던진다', () => {
    const list = new OwnedList();
    const order: string[] = [];
    list.own(() => order.push('a'));
    list.own(() => {
      throw new Error('first');
    });
    list.own(() => {
      throw new Error('second');
    });
    expect(() => list.disposeAll()).toThrow('second');
    expect(order).toEqual(['a']);
  });
});
