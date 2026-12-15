import { BufferAttribute, BufferGeometry, REVISION } from 'three';
import type { ResourceCache, ResourceSpec } from '../resourceCache';

/**
 * 코드로 만드는 지오메트리의 정점·인덱스를 저장본에서 읽는다 (docs/lib/resourceCache.md "메시").
 * `position`·`normal`·`uv`와 인덱스만 저장한다 (다른 속성이 있는 지오메트리에는 쓰지 않는다).
 * 돌려주는 지오메트리는 저장본과 따로 복사된 배열이라 마음대로 변형(translate 등)해도 된다.
 */
export function cachedGeometry(cache: ResourceCache, spec: ResourceSpec, build: () => BufferGeometry): BufferGeometry {
  // three를 올리면 같은 인자라도 생성기 결과가 달라질 수 있어 키에 판을 넣는다
  const arrays = cache.arrays({ id: spec.id, key: `${spec.key}.r${REVISION}` }, () => {
    const geometry = build();
    const index = geometry.getIndex();
    const out: Record<string, Float32Array | Uint16Array | Uint32Array> = {
      position: Float32Array.from(geometry.getAttribute('position').array),
      normal: Float32Array.from(geometry.getAttribute('normal').array),
      uv: Float32Array.from(geometry.getAttribute('uv').array),
    };
    if (index) out.index = index.array instanceof Uint16Array ? Uint16Array.from(index.array) : Uint32Array.from(index.array);
    geometry.dispose();
    return out;
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(arrays.position as Float32Array, 3));
  geometry.setAttribute('normal', new BufferAttribute(arrays.normal as Float32Array, 3));
  geometry.setAttribute('uv', new BufferAttribute(arrays.uv as Float32Array, 2));
  if (arrays.index) geometry.setIndex(new BufferAttribute(arrays.index as Uint16Array | Uint32Array, 1));
  return geometry;
}
