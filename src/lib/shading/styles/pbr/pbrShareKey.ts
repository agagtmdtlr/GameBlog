import type { Texture } from 'three';
import { pbrUber } from './uber';
import { PBR_DEFAULTS, type PbrOptions } from './pbrMaterial';

/**
 * 같은 구조의 PBR 재질이 노드 빌드(TSL → WGSL 변환)를 나눠 쓰게 하는 캐시 키 (docs/lib/shading.md "노드 빌드 공유").
 * three는 재질마다 노드 id로 키를 만들어 빌드를 한 번씩 다시 하는데, 색·거칠기·금속성·발광만 다른 재질이 수십 개라 휴대폰에서 로딩 시간 대부분이 된다.
 * 그 네 값은 그리기마다 재질에서 읽는 uniform으로 두고(`SHARED_PARAMS`), 나머지 옵션은 모두 키에 넣는다:
 * 숫자·문자·불리언은 값으로, 배열·일반 객체는 안을 돌며, 그 밖의 객체(텍스처·Vector3·공유 uniform·행렬)는 객체 자체(번호)로 가른다.
 */
export const SHARED_PARAMS = ['baseColor', 'metallic', 'roughness', 'emissive', 'envIntensity', 'lightColor', 'surface', 'mapBump', 'opacity', 'exposure'] as const;
const TEXTURE_PARAMS = ['map', 'metalRoughMap', 'normalMap'] as const;
const WEAR_PARAMS = ['weights', 'edge', 'strength', 'tile'] as const;

const ids = new WeakMap<object, number>();
let nextId = 1;

function identity(x: object): number {
  let id = ids.get(x);
  if (id === undefined) ids.set(x, (id = nextId++));
  return id;
}

function encode(x: unknown, depth: number): string {
  if (x === null || x === undefined) return String(x);
  switch (typeof x) {
    case 'number':
    case 'boolean':
      return String(x);
    case 'string':
      return JSON.stringify(x);
    case 'function':
    case 'symbol':
      return `#${identity(x as object)}`;
  }
  const object = x as object;
  if (Array.isArray(object)) {
    if (depth > 6) return `#${identity(object)}`;
    return `[${object.map((item) => encode(item, depth + 1)).join(',')}]`;
  }
  const proto = Object.getPrototypeOf(object);
  // 공유 uniform(`{ value }`)은 나중에 값이 달라질 수 있어 객체로 가른다.
  if ((proto === Object.prototype || proto === null) && !('value' in object) && depth <= 6) {
    const entries = Object.entries(object as Record<string, unknown>)
      .filter(([, value]) => value !== undefined && value !== null)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, value]) => `${key}:${encode(value, depth + 1)}`);
    return `{${entries.join(',')}}`;
  }
  return `#${identity(object)}`;
}

/**
 * 텍스처는 그리기마다 바꿔 끼우므로 셰이더 틀을 가르는 모양만 키에 넣는다 (자료 종류·형식·색 공간·필터·좌표 채널). 되풀이 방식은 샘플러 값이라 셰이더가 같다.
 * 그림 크기·내용은 틀에 영향이 없다.
 */
export function textureShape(t: Texture): string {
  return [t.type, t.format, t.colorSpace, t.minFilter, t.magFilter, t.mapping, t.channel, t.generateMipmaps].join('/');
}

/** 재질 키: 공유하는 값 넷을 뺀 옵션과 만든 틀(`build`)을 합친 문자열 */
export function pbrShareKey(options: PbrOptions, build: { readonly bakedLocal?: boolean; readonly switchableSurface?: boolean }): string {
  const rest: Record<string, unknown> = { ...options };
  for (const name of SHARED_PARAMS) delete rest[name];
  for (const name of TEXTURE_PARAMS) {
    const t = rest[name] as Texture | undefined;
    if (t) rest[name] = `tex:${textureShape(t)}`;
  }
  if (rest.wear) {
    const wear: Record<string, unknown> = { ...(rest.wear as object) };
    for (const name of WEAR_PARAMS) delete wear[name];
    rest.wear = wear;
  }
  // 값을 읽어 넣는 옵션도 구조를 가르는 것은 키에 넣는다: 무늬가 있는지, 요철을 쓰는지, 반투명인지
  // 우버면 무늬 코드가 늘 있으므로 무늬 유무와 슬롯 여부는 구조를 가르지 않는다.
  const uber = pbrUber();
  const flags = `${uber ? 'u' : (options.surface ?? PBR_DEFAULTS.surface) >= 0}|${(options.mapBump ?? PBR_DEFAULTS.mapBump) > 0}|${(options.opacity ?? PBR_DEFAULTS.opacity) < 1}`;
  return `pbr|${encode(rest, 0)}|${flags}|${build.bakedLocal === true}|${uber ? 'u' : build.switchableSurface === true}`;
}
