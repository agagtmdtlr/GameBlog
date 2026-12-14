import type { FloatInput, Vec2Input, Vec3Input } from '../../uniforms';

export interface OutlineOptions {
  /** 테두리 두께 (화면 픽셀, 그리기 버퍼 기준) */
  thickness: FloatInput;
  /** 그리기 버퍼 크기 (픽셀). 화면 크기가 바뀌면 같은 `Vector2`를 고쳐 준다. */
  resolution: Vec2Input;
  /** 잉크색 (sRGB) */
  ink: Vec3Input;
}
