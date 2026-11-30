import { describe, expect, it } from 'vitest';
import { applyValues, changedValues, clearLocal, localKey, readLocal, writeLocal, type KeyValueStore } from './local';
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

const memory = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

describe('브라우저에 기억하는 튜닝 값', () => {
  it('올린 값과 다른 값만 기억하고, 다시 읽어 넣으면 같은 값이 된다', () => {
    const store = memory();
    const t = make();
    t.set('environment', 'fog', 70);
    t.set('grass', 'rings', 5);
    expect(changedValues(t)).toEqual({ environment: { fog: 70 }, grass: { rings: 5 } });
    expect(writeLocal(store, t)).toBe(true);
    expect(JSON.parse(store.data.get(localKey('test')) ?? '')).toEqual({ environment: { fog: 70 }, grass: { rings: 5 } });

    const next = make();
    expect(applyValues(next, readLocal(store, 'test'))).toBe(0);
    expect(next.values.environment.fog).toBe(70);
    expect(next.values.grass.rings).toBe(5);
    expect(next.values.environment.sun).toEqual([1, 0.9, 0.8]);
  });

  it('올린 값으로 돌아가면 기억을 지운다', () => {
    const store = memory();
    const t = make();
    t.set('environment', 'fog', 70);
    writeLocal(store, t);
    t.resetToSaved();
    writeLocal(store, t);
    expect(store.data.size).toBe(0);
  });

  it('깨졌거나 맞지 않는 기억은 건너뛴다', () => {
    const store = memory();
    store.setItem(localKey('test'), '{oops');
    expect(readLocal(store, 'test')).toBeNull();
    expect(applyValues(make(), null)).toBe(0);
    const t = make();
    expect(applyValues(t, { gone: { a: 1 }, environment: { fog: 'x', nope: 1 }, grass: 7 })).toBe(3);
    expect(t.values.environment.fog).toBe(50);
    store.setItem(localKey('test'), '[]');
    expect(readLocal(store, 'test')).toBeNull();
    clearLocal(store, 'test');
    expect(store.data.size).toBe(0);
  });

  it('저장소가 없으면 기억하지 못했다고 알린다', () => {
    expect(writeLocal(null, make())).toBe(false);
    expect(readLocal(null, 'test')).toBeNull();
  });
});
