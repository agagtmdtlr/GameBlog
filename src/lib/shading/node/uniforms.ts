import { Vector2, Vector3, Vector4, type Material, type Texture } from 'three';
import { texture, uniform } from 'three/tsl';
import type { FloatInput, SharedUniform, Vec2Input, Vec3Input } from '../uniforms';

/**
 * GLSL 길의 uniform 입력(`Vec3Input` 등)을 TSL uniform 노드로 바꾼다 (docs/lib/shading.md "TSL 구현").
 * - 숫자·배열: 재질마다 따로 갖는 값.
 * - `Vector3`·`Vector2`: 그 객체를 함께 참조한다 (고치면 바로 따른다).
 * - 공유 uniform(튜닝 `uniform(페이지, 키)` 등): 그리기마다 값을 읽어 온다. 편집기에서 바꾼 값이 바로 보인다.
 */

const isShared = <T>(x: unknown): x is SharedUniform<T> => typeof x === 'object' && x !== null && 'value' in x;

const copyVec3 = (out: Vector3, v: Vector3 | readonly number[]) => (v instanceof Vector3 ? out.copy(v) : out.set(v[0], v[1], v[2]));
const copyVec2 = (out: Vector2, v: Vector2 | readonly number[]) => (v instanceof Vector2 ? out.copy(v) : out.set(v[0], v[1]));

export function floatNode(x: FloatInput) {
  if (typeof x === 'number') return uniform(x);
  const node = uniform(x.value);
  node.onRenderUpdate(() => x.value);
  return node;
}

export function vec3Node(x: Vec3Input) {
  if (isShared<Vector3 | readonly number[]>(x)) {
    const value = new Vector3();
    const node = uniform(value);
    node.onRenderUpdate(() => copyVec3(value, x.value));
    return node;
  }
  return uniform(x instanceof Vector3 ? x : new Vector3(x[0], x[1], x[2]));
}

export function vec2Node(x: Vec2Input) {
  if (isShared<Vector2 | readonly number[]>(x)) {
    const value = new Vector2();
    const node = uniform(value);
    node.onRenderUpdate(() => copyVec2(value, x.value));
    return node;
  }
  return uniform(x instanceof Vector2 ? x : new Vector2(x[0], x[1]));
}

const resolveVec3 = (x: Vec3Input): Vector3 | readonly number[] => (isShared<Vector3 | readonly number[]>(x) ? x.value : x);
const resolveFloat = (x: FloatInput): number => (typeof x === 'number' ? x : x.value);

/**
 * 그리는 물체의 재질에서 값을 읽는 uniform (노드 빌드 공유, docs/lib/shading.md "노드 빌드 공유").
 * 같은 구조의 재질들이 첫 재질의 노드 그래프를 함께 쓰므로, 재질마다 다른 값은 그리기 직전에 그 물체의 재질에서 읽어 넣는다.
 */
export function objectFloat(own: Material, read: (material: Material) => FloatInput) {
  const node = uniform(resolveFloat(read(own)));
  node.onObjectUpdate(({ material }: { material: Material | null }) => resolveFloat(read(material ?? own)));
  return node;
}

export function objectVec3(own: Material, read: (material: Material) => Vec3Input) {
  const value = new Vector3();
  copyVec3(value, resolveVec3(read(own)));
  const node = uniform(value);
  node.onObjectUpdate(({ material }: { material: Material | null }) => copyVec3(value, resolveVec3(read(material ?? own))));
  return node;
}

export function objectVec4(own: Material, read: (material: Material) => readonly number[]) {
  const value = new Vector4();
  const node = uniform(value);
  const copy = (m: Material) => {
    const v = read(m);
    return value.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 0);
  };
  copy(own);
  node.onObjectUpdate(({ material }: { material: Material | null }) => copy(material ?? own));
  return node;
}

/** 물체의 재질에서 텍스처를 읽는 텍스처 노드. 같은 모양(`textureShape`)의 텍스처만 한 빌드를 나눠 쓸 수 있다 */
export function objectTexture(own: Material, read: (material: Material) => Texture) {
  const node = texture(read(own));
  node.onObjectUpdate(({ material }: { material: Material | null }) => read(material ?? own));
  return node;
}
