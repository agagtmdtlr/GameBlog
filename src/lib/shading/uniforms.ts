import { Vector2, Vector3, type IUniform } from 'three';

/** 색이나 방향 (세 성분) */
export type Rgb = readonly [number, number, number];

/** 여러 재질이 함께 참조하는 uniform. 값을 한 번 고치면 그 uniform을 쓰는 모든 재질에 반영된다. */
export interface SharedUniform<T> {
  value: T;
}

/**
 * 세 성분 값: 배열(복사), `Vector3`(그 객체를 함께 참조), 공유 uniform(그대로 참조).
 * 공유 uniform의 값은 `Vector3`나 숫자 배열이다. three.js는 배열도 vec3로 올리므로,
 * 튜닝의 `uniform(페이지, 키)`(값이 늘 같은 배열)를 그대로 넘기면 편집기에서 바꾼 색이 바로 보인다.
 */
export type Vec3Input = Rgb | Vector3 | SharedUniform<Vector3> | SharedUniform<readonly number[]>;
/** 두 성분 값: 배열(복사), `Vector2`(그 객체를 함께 참조), 공유 uniform(그대로 참조, 값은 `Vector2`나 숫자 배열) */
export type Vec2Input = readonly [number, number] | Vector2 | SharedUniform<Vector2> | SharedUniform<readonly number[]>;
/** 숫자 값: 숫자(재질마다 따로), 공유 uniform(그대로 참조) */
export type FloatInput = number | SharedUniform<number>;

const isShared = <T>(x: unknown): x is SharedUniform<T> => typeof x === 'object' && x !== null && 'value' in x;

export function vec3Uniform(x: Vec3Input): IUniform<Vector3 | readonly number[]> {
  if (isShared<Vector3 | readonly number[]>(x)) return x;
  return { value: x instanceof Vector3 ? x : new Vector3(x[0], x[1], x[2]) };
}

export function vec2Uniform(x: Vec2Input): IUniform<Vector2 | readonly number[]> {
  if (isShared<Vector2 | readonly number[]>(x)) return x;
  return { value: x instanceof Vector2 ? x : new Vector2(x[0], x[1]) };
}

export function floatUniform(x: FloatInput): IUniform<number> {
  return typeof x === 'number' ? { value: x } : x;
}
