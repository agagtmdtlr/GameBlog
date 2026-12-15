import { RepeatWrapping, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { pbrShareKey } from './pbrShareKey';
import { setPbrUber } from './uber';
import type { PbrOptions } from './pbrMaterial';

const base = { lightDir: [0, 1, 0] } as unknown as PbrOptions;

describe('PBR 노드 빌드 공유 키', () => {
  it('색·거칠기·금속성·발광만 다르면 같은 키', () => {
    const a = pbrShareKey({ ...base, baseColor: [1, 0, 0], roughness: 0.2, metallic: 0, emissive: [0, 0, 0] }, {});
    const b = pbrShareKey({ ...base, baseColor: [0, 1, 0], roughness: 0.9, metallic: 1 }, {});
    expect(a).toBe(b);
  });

  it('다른 옵션 값이나 틀이 다르면 다른 키', () => {
    expect(pbrShareKey({ ...base, opacity: 0.5 }, {})).not.toBe(pbrShareKey(base, {}));
    expect(pbrShareKey(base, { bakedLocal: true })).not.toBe(pbrShareKey(base, {}));
  });

  it('객체는 같은 객체일 때만 같다', () => {
    const v = new Vector3(0, 1, 0);
    expect(pbrShareKey({ ...base, up: v }, {})).toBe(pbrShareKey({ ...base, up: v }, {}));
    expect(pbrShareKey({ ...base, up: v }, {})).not.toBe(pbrShareKey({ ...base, up: new Vector3(0, 1, 0) }, {}));
  });

  it('없는 옵션과 null, 되풀이 방식만 다른 그림은 같은 키', () => {
    const a = new Texture();
    const b = new Texture();
    b.wrapS = b.wrapT = RepeatWrapping;
    expect(pbrShareKey({ ...base, normalMap: null }, {})).toBe(pbrShareKey(base, {}));
    expect(pbrShareKey({ ...base, map: a }, {})).toBe(pbrShareKey({ ...base, map: b }, {}));
    expect(pbrShareKey({ ...base, exposure: 2 }, {})).toBe(pbrShareKey(base, {}));
  });

  it('우버: 표면 무늬 유무와 슬롯 여부는 키를 가르지 않는다', () => {
    setPbrUber(true);
    expect(pbrShareKey({ ...base, surface: 3 }, {})).toBe(pbrShareKey(base, {}));
    expect(pbrShareKey(base, { switchableSurface: true })).toBe(pbrShareKey(base, {}));
    // 구운 좌표 쌍둥이는 정점 틀이 달라 그대로 가른다
    expect(pbrShareKey(base, { bakedLocal: true })).not.toBe(pbrShareKey(base, {}));
    setPbrUber(null);
  });

  it('우버가 꺼지면 무늬 유무가 구조를 가른다', () => {
    setPbrUber(false);
    expect(pbrShareKey({ ...base, surface: 3 }, {})).not.toBe(pbrShareKey(base, {}));
    setPbrUber(null);
  });
});
