import { Vector2, Vector3 } from 'three';
import { uniform } from 'three/tsl';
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
