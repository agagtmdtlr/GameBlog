import { describe, expect, it } from 'vitest';
import { defineTuning } from '../tuning';
import {
  editableObjects,
  followTuning,
  layoutPage,
  placedInLayoutApp,
  planeSpace,
  readLayout,
  sphereSpace,
  spawnLayout,
  writeLayout,
  type KindDef,
  type LayoutData,
  type Spot,
} from '.';

/** 시험용 종류: 자리를 그대로 들고 있는 상자 */
interface Thing {
  id: string;
  color: string;
  spot: Spot;
  placed: number;
}
const thing: KindDef<{ color: string }, Thing> = {
  label: '물건',
  params: (raw, where) => {
    if (typeof raw.color !== 'string') throw new Error(`${where}.color: 글자여야 한다`);
    return { color: raw.color };
  },
  build: ({ id, params }, spot) => ({ id, color: params.color, spot, placed: 0 }),
  place: (instance, spot) => {
    instance.spot = spot;
    instance.placed++;
  },
  bounds: (instance) => ({ min: [-1, -1, -1], max: [1, 1, 1], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, instance.spot[0], instance.spot[1], 0, 1] }),
};
const marker: KindDef<Record<string, never>, string> = { params: () => ({}), build: ({ id }) => id, place: () => {} };
/** 축·도움말·재질 슬롯을 밝힌 종류 */
const stack: KindDef<Record<string, never>, Thing> = {
  ...thing,
  label: '더미',
  help: '더미 도움말',
  axes: ['x', 'y'],
  materials: [{ key: 'stackTop', label: '윗면' }],
  params: () => ({}),
  build: ({ id }, spot) => ({ id, color: '', spot, placed: 0 }),
};

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
let anchor = { latitude: 30, longitude: 40 };
const kinds = { thing, marker, stack };
const spaces = {
  desk: planeSpace({ frame: () => IDENTITY, extent: 2, axes: ['x', 'y', 'turn'] }),
  globe: sphereSpace({ sphere: () => ({ center: [0, 0, 0], radius: 5 }), anchors: { star: () => anchor } }),
};
const registry = { kinds, spaces };

const DATA: LayoutData = {
  version: 1,
  objects: [
    { id: 'cup', kind: 'thing', space: 'desk', transform: [0.5, -0.25, 0, 1], params: { color: 'red' } },
    { id: 'flag', label: '깃발', kind: 'thing', space: 'globe', transform: { under: 'star' }, params: { color: 'blue' } },
    { id: 'pin', kind: 'marker', space: 'globe', transform: { latitude: 10, longitude: 20, heading: 90 } },
    { id: 'pile', kind: 'stack', space: 'desk', transform: [1, 1, 0, 1] },
  ],
};

describe('배치 파일 읽기', () => {
  it('판 위 자리는 높이를 다섯째 값으로 읽고, 높이 0은 적지 않는다', () => {
    const space = planeSpace({ frame: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], extent: 2 });
    expect(space.read([1, 2, 0, 1], 'x')).toEqual([1, 2, 0, 1, 0]);
    expect(space.read([1, 2, 0, 1, 0.3], 'x')).toEqual([1, 2, 0, 1, 0.3]);
    expect(space.write([1, 2, 0, 1, 0], undefined)).toEqual([1, 2, 0, 1]);
    expect(space.write([1, 2, 0, 1, 0.3], undefined)).toEqual([1, 2, 0, 1, 0.3]);
  });

  it('놓이는 곳마다 기준 자리 값으로 읽고, 종류가 모양 값을 검사한다', () => {
    const layout = readLayout(DATA, registry);
    expect(layout.objects.map((o) => [o.id, o.spot])).toEqual([
      ['cup', [0.5, -0.25, 0, 1, 0]],
      ['flag', [30, 40, 0, 1, 0]],
      ['pin', [10, 20, Math.PI / 2, 1, 0]],
      ['pile', [1, 1, 0, 1, 0]],
    ]);
    expect(layout.objects[0].params).toEqual({ color: 'red' });
    expect(layout.objects.map((o) => o.label)).toEqual([undefined, '깃발', undefined, undefined]);
  });

  it('잘못된 값은 어느 오브젝트의 어느 값인지 적어 거부한다', () => {
    const one = (o: object) => ({ version: 1, objects: [{ id: 'a', kind: 'thing', space: 'desk', transform: [0, 0, 0, 1], params: { color: 'red' }, ...o }] });
    expect(() => readLayout({ objects: [] }, registry)).toThrow('version');
    expect(() => readLayout({ version: 1 }, registry)).toThrow('objects');
    expect(() => readLayout({ version: 1, objects: [DATA.objects[0], DATA.objects[0]] }, registry)).toThrow('겹친다');
    expect(() => readLayout(one({ id: '1a' }), registry)).toThrow('objects[0].id');
    expect(() => readLayout(one({ kind: 'lamp' }), registry)).toThrow('(a).kind: "thing", "marker", "stack"');
    expect(() => readLayout(one({ space: 'wall' }), registry)).toThrow('(a).space');
    expect(() => readLayout(one({ label: ' ' }), registry)).toThrow('(a).label');
    expect(() => readLayout(one({ label: 3 }), registry)).toThrow('(a).label');
    expect(() => readLayout(one({ params: { color: 3 } }), registry)).toThrow('(a).params.color');
    expect(() => readLayout(one({ transform: [0, 0, 0] }), registry)).toThrow('(a).transform');
    expect(() => readLayout(one({ transform: [0, 0, 0, 0] }), registry)).toThrow('크기');
    expect(() => readLayout(one({ space: 'globe', transform: { under: 'moon' } }), registry)).toThrow('(a).transform.under: "star"');
    expect(() => readLayout(one({ space: 'globe', transform: { latitude: 91, longitude: 0 } }), registry)).toThrow('(a).transform');
  });
});

describe('배치 파일 쓰기', () => {
  const layout = readLayout(DATA, registry);
  const saved = Object.fromEntries(layout.objects.map((o) => [o.id, o.spot]));

  it('자리를 그대로 두면 파일이 그대로 나온다', () => {
    expect(writeLayout(DATA, saved, registry)).toEqual(DATA);
  });

  it('자리만 바꾸고 다른 값과 키 차례는 그대로 둔다', () => {
    const out = writeLayout(DATA, { cup: [1, 1, 0.5, 2], pin: [10, 20, 0, 1] }, registry);
    expect(out.objects[0]).toEqual({ ...DATA.objects[0], transform: [1, 1, 0.5, 2] });
    expect(Object.keys(out.objects[0])).toEqual(Object.keys(DATA.objects[0]));
    expect(out.objects[2].transform).toEqual({ latitude: 10, longitude: 20 });
  });

  it('기준 아래 자리는 옮기지 않으면 남고, 옮기면 위도·경도로 적는다', () => {
    expect(writeLayout(DATA, { flag: [30, 40, Math.PI, 1] }, registry).objects[1].transform).toEqual({ under: 'star', heading: 180 });
    expect(writeLayout(DATA, { flag: [31, 40, 0, 1] }, registry).objects[1].transform).toEqual({ latitude: 31, longitude: 40 });
  });

  it('꼴이 틀린 값은 건너뛰고, 결과가 틀리면 거부한다', () => {
    expect(writeLayout(DATA, { cup: [1, 2] }, registry)).toEqual(DATA);
    expect(() => writeLayout(DATA, { pin: [95, 0, 0, 1] }, registry)).toThrow('(pin).transform');
  });
});

describe('배치 앱에 올라간 콘텐츠', () => {
  it('메인 페이지만 앱에서 배치하고, 행성·색칠 놀이는 실제 화면 편집기에서 배치한다 (결정 L8)', () => {
    expect(placedInLayoutApp('home')).toBe(true);
    expect(placedInLayoutApp('planet')).toBe(false);
    expect(placedInLayoutApp('coloring')).toBe(false);
    expect(placedInLayoutApp(null)).toBe(false);
  });
});

describe('튜닝 배치 페이지', () => {
  const layout = readLayout(DATA, registry);
  const page = layoutPage({ file: 'src/content/t/layout.json', layout, ...registry, label: '배치', help: '도움말' });

  it('오브젝트마다 놓이는 곳 꼴의 transform 값이고 저장은 배치 파일에 한다', () => {
    expect(page.kind).toBe('objects');
    expect(page.placement).toBe(true);
    expect(page.params.cup).toEqual({ type: 'transform', space: 'plane', default: [0.5, -0.25, 0, 1, 0], extent: 2, axes: ['x', 'y', 'turn'], label: '물건', help: '도움말' });
    expect(page.params.flag).toMatchObject({ label: '깃발', space: 'sphere', axes: ['x', 'y', 'turn'], default: [30, 40, 0, 1, 0] });
    expect(page.params.pin).toMatchObject({ label: 'pin', help: '도움말' });
    expect(page.params.pile).toMatchObject({ label: '더미', help: '더미 도움말', axes: ['x', 'y'], extent: 2 });
    expect(page.store?.file).toBe('src/content/t/layout.json');
    expect(page.store?.saved).toEqual({ cup: [0.5, -0.25, 0, 1, 0], flag: [30, 40, 0, 1, 0], pin: [10, 20, Math.PI / 2, 1, 0], pile: [1, 1, 0, 1, 0] });
    expect(page.store?.write({ cup: [0, 0, 0, 1] })).toEqual(writeLayout(DATA, { cup: [0, 0, 0, 1] }, registry));
  });

  it('튜닝에 올리면 값이 바뀔 때 만든 오브젝트가 따라 옮겨진다', () => {
    const tuning = defineTuning('scene-objects-test', 'src/content/t/tuning.json', { objects: page }, {});
    expect(tuning.problems).toEqual([]);
    const objects = spawnLayout<Thing | string>(layout, kinds, tuning.values.objects);
    const moved: string[] = [];
    const stop = followTuning(tuning, 'objects', objects, kinds, (o) => moved.push(o.id));
    tuning.set('objects', 'cup', [1, 0, 0, 1]);
    const cup = objects[0].instance as Thing;
    expect(cup.spot).toEqual([1, 0, 0, 1, 0]);
    expect(cup.placed).toBe(1);
    expect(objects[0].spot).toEqual([1, 0, 0, 1, 0]);
    expect(moved).toEqual(['cup']);
    stop();
    tuning.set('objects', 'cup', [0, 0, 0, 1]);
    expect(cup.placed).toBe(1);
  });
});

describe('만들기와 편집 대상', () => {
  const layout = readLayout(DATA, registry);

  it('파일 자리로 만들고, 주어진 자리 값이 있으면 그것을 쓴다', () => {
    const objects = spawnLayout<Thing | string>(layout, kinds, { cup: [1, 1, 0, 1], flag: 'bad' });
    expect((objects[0].instance as Thing).spot).toEqual([1, 1, 0, 1, 0]);
    expect((objects[1].instance as Thing).spot).toEqual([30, 40, 0, 1, 0]);
    expect(objects[2].instance).toBe('pin');
  });

  it('고르기 상자가 있는 종류만 편집 대상이 되고, 자리는 놓이는 곳 꼴로 튜닝 값을 가리킨다', () => {
    const objects = spawnLayout(layout, kinds);
    const editables = editableObjects(objects, { ...registry, page: 'objects', group: '소품', materialsPage: 'looks' });
    expect(editables.map((o) => o.id)).toEqual(['cup', 'flag', 'pile']);
    expect(editables[2].materials).toEqual([{ page: 'looks', key: 'stackTop', label: '윗면' }]);
    expect(editables[0].materials).toBeUndefined();
    expect(editableObjects(objects, { ...registry, page: 'objects' })[2].materials).toBeUndefined();
    expect(editables[0]).toMatchObject({ label: '물건', group: '소품', placement: { page: 'objects', key: 'cup' } });
    expect(editables[0].placement?.frame?.()).toEqual(IDENTITY);
    expect(editables[1].label).toBe('깃발');
    expect(editables[1].placement?.sphere?.()).toEqual({ center: [0, 0, 0], radius: 5 });
    expect(editables[0].bounds()?.matrix?.slice(12, 14)).toEqual([0.5, -0.25]);
  });

  it('기준이 움직이면 기준 아래 자리도 따라 읽힌다', () => {
    anchor = { latitude: -10, longitude: 5 };
    try {
      expect(readLayout(DATA, registry).objects[1].spot).toEqual([-10, 5, 0, 1, 0]);
    } finally {
      anchor = { latitude: 30, longitude: 40 };
    }
  });
});
