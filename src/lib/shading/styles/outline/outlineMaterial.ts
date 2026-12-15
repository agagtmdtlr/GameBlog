import type { FloatInput, Vec2Input, Vec3Input } from '../../uniforms';

export interface OutlineOptions {
  /** 테두리 두께 (화면 픽셀, 그리기 버퍼 기준) */
  thickness: FloatInput;
  /** 그리기 버퍼 크기 (픽셀). 화면 크기가 바뀌면 같은 `Vector2`를 고쳐 준다. */
  resolution: Vec2Input;
  /** 잉크색 (sRGB) */
  ink: Vec3Input;
  /**
   * 매끈하고 굴곡진 물체(스킨 메시)용. 주면 카메라를 보는 면일수록 덜 밀고, 껍데기를 이만큼(미터) 카메라 뒤로 물린다.
   * 완만하거나 오목한 곳에서 껍데기가 접혀 표면 위로 잉크 조각이 비치는 것을 막는다. 없으면 모든 정점을 같은 굵기로 민다.
   */
  recede?: FloatInput;
}
