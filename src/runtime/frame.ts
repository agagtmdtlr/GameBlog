import type { Vec3 } from '../lib/math/math';

/**
 * 한 프레임을 그리는 데 필요한 값의 모양: 카메라와 빛. 콘텐츠의 `render`가 돌려주고, 실행 틀이 층(`RenderLayer.update`)에 넘긴다.
 * three.js에 의존하지 않으므로 월드 상태와 테스트가 GPU 없이 쓸 수 있다.
 * 엔진 툰 그리기 목록(`FrameData.items`·`DrawItem`)과 빌보드·오클루전은 단계 3에서 지웠다 (docs/analysis/architecture.md "지운 엔진 그리기 경로").
 */

export interface Environment {
  /** 표면에서 광원을 향하는 단위 벡터 */
  lightDirection: Vec3;
  lightColor: Vec3;
  skyColor: Vec3;
  groundColor: Vec3;
  /** 화면 출력값(sRGB) 기준 배경색. 렌더러가 이 색으로 지우고, 층은 안개 색으로 쓴다 */
  background: Vec3;
  /**
   * 거리 안개. 카메라에서 `near`부터 짙어져 `far`에서 배경색(`background`)과 같아진다. 없으면 안개가 없다.
   * 층의 셰이더가 `uFogColor`, `uFogRange`로 읽는다.
   */
  fog?: { near: number; far: number };
}

export interface CameraView {
  position: Vec3;
  target: Vec3;
  /** 화면의 위쪽이 되는 방향. 행성 위에서는 위치마다 다르다. */
  up: Vec3;
  /** 세로 시야각 (라디안) */
  fovY: number;
  near: number;
  far: number;
}

/** 이번 프레임의 카메라와 빛 */
export interface FrameView {
  camera: CameraView;
  environment: Environment;
}
