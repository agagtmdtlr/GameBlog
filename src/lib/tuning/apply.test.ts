import { describe, expect, it } from 'vitest';
import { applyValues } from './apply';
import { Tuning, type ShaderPages } from './index';

const PAGES = {
  environment: {
    label: '환경',
    params: {
      sun: { type: 'color', default: [1, 0.9, 0.8], space: 'linear' },
      fog: { type: 'number', default: 40, min: 0, max: 100 },
    },
  },
  grass: { label: '잔디', params: { rings: { type: 'int', default: 3, min: 1, max: 6, apply: 'reload' } } },
} as const satisfies ShaderPages;

const SHIPPED = { environment: { sun: [1, 0.9, 0.8], fog: 50 }, grass: { rings: 3 } };
const make = () => new Tuning('test', 'src/content/test/tuning.json', PAGES, SHIPPED);

describe('값 묶음 넣기', () => {
  it('넣은 값만 바꾸고 나머지는 그대로 둔다', () => {
    const t = make();
    expect(applyValues(t, { environment: { fog: 70 }, grass: { rings: 5 } })).toBe(0);
    expect(t.values.environment.fog).toBe(70);
    expect(t.values.grass.rings).toBe(5);
    expect(t.values.environment.sun).toEqual([1, 0.9, 0.8]);
  });

  it('`only`를 주면 그 페이지만 넣는다', () => {
    const t = make();
    applyValues(t, { environment: { fog: 70 }, grass: { rings: 5 } }, 'grass');
    expect(t.values.environment.fog).toBe(50);
    expect(t.values.grass.rings).toBe(5);
  });

  it('모르는 페이지·키와 맞지 않는 값은 건너뛰고 그 수를 돌려준다', () => {
    expect(applyValues(make(), null)).toBe(0);
    expect(applyValues(make(), [])).toBe(0);
    const t = make();
    expect(applyValues(t, { gone: { a: 1 }, environment: { fog: 'x', nope: 1 }, grass: 7 })).toBe(3);
    expect(t.values.environment.fog).toBe(50);
  });
});
