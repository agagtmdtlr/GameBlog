import type { CameraView } from '../../runtime/frame';
import {
  add,
  clamp,
  cross,
  dot,
  normalize,
  quatFromAxisAngle,
  quatRotateVec3,
  scale,
  sub,
  type Vec3,
} from '../../lib/math/math';

/**
 * 1인칭 카메라 값 (2026-11-29 사용자 요청, 3인칭 궤도 카메라와 캐릭터 모델을 대체).
 * 눈은 땅에서 사람 눈 높이만큼 떠 있어 풀숲 꼭대기 바로 위에서 내다본다. 큰 풀은 눈높이를 스친다.
 */
export const FIRST_PERSON = {
  /** 땅에서 눈까지의 높이 */
  eyeHeight: 1.7,
  /** 세로 시야각 (도) */
  fovDegrees: 70,
  /** 위아래로 볼 수 있는 가장 큰 각 (라디안) */
  maxPitch: 1.45,
  lookSensitivity: 0.0025,
  /** 눈 높이가 땅 너울·몸 튕김을 따라가는 빠르기 (1/초). 몸이 튀어도 시선이 덜컹이지 않는다. */
  heightRate: 10,
};

/**
 * 구 위에서 쓰는 1인칭 카메라. 몸(충돌 구)의 중심에서 위쪽으로 띄운 자리가 눈이다.
 * 좌우 각도 대신 표면에 접하는 진행 방향을 들고 다니므로 땅이 휘어도 특이점이 없다. GPU와 DOM에 의존하지 않는다.
 */
export class FirstPersonCamera {
  /** 위아래로 보는 각. 0이 수평, +가 위 */
  pitch = 0;
  /** 눈의 자리 */
  private eye: Vec3;
  /** 땅 중심에서 눈까지의 거리 (부드럽게 따라간다) */
  private eyeRadius: number;
  /** 지금 자리의 위쪽 (땅 중심에서 바깥으로) */
  private up: Vec3;
  /** 바라보는 수평 방향. 항상 `up`에 수직이다. */
  private heading: Vec3;

  /**
   * @param body 몸의 중심 (충돌 구의 중심)
   * @param center 땅(큰 구)의 중심
   * @param bodyLift 몸의 중심이 땅에서 떠 있는 높이 (충돌 구의 반지름)
   */
  constructor(
    body: Vec3,
    private readonly center: Vec3,
    private readonly bodyLift: number,
  ) {
    this.up = normalize(sub(body, center));
    this.eyeRadius = this.targetRadius(body);
    this.eye = add(center, scale(this.up, this.eyeRadius));
    this.heading = this.tangent([0, 0, -1]);
  }

  get forward(): Vec3 {
    return this.heading;
  }

  get right(): Vec3 {
    return cross(this.heading, this.up);
  }

  get position(): Vec3 {
    return this.eye;
  }

  /** 바라보는 방향 (위아래 각 포함) */
  get look(): Vec3 {
    return add(scale(this.heading, Math.cos(this.pitch)), scale(this.up, Math.sin(this.pitch)));
  }

  /** 마우스를 아래로 움직이면 아래를 본다. */
  applyLook(deltaX: number, deltaY: number): void {
    const { lookSensitivity, maxPitch } = FIRST_PERSON;
    const turn = quatFromAxisAngle(this.up, -deltaX * lookSensitivity);
    this.heading = this.tangent(quatRotateVec3(turn, this.heading));
    this.pitch = clamp(this.pitch - deltaY * lookSensitivity, -maxPitch, maxPitch);
  }

  /** 몸을 따라간다. 수평 자리는 바로, 높이는 프레임 시간에 무관한 지수 감쇠로 따라간다. */
  follow(body: Vec3, frameSeconds: number): void {
    this.up = normalize(sub(body, this.center));
    this.heading = this.tangent(this.heading);
    const k = 1 - Math.exp(-FIRST_PERSON.heightRate * frameSeconds);
    this.eyeRadius += (this.targetRadius(body) - this.eyeRadius) * k;
    this.eye = add(this.center, scale(this.up, this.eyeRadius));
  }

  /** 몸 중심에서 눈까지 올린 거리 */
  private targetRadius(body: Vec3): number {
    const fromCenter = sub(body, this.center);
    return Math.hypot(fromCenter[0], fromCenter[1], fromCenter[2]) - this.bodyLift + FIRST_PERSON.eyeHeight;
  }

  /** 벡터에서 `up` 성분을 빼고 정규화한다. */
  private tangent(v: Vec3): Vec3 {
    return normalize(sub(v, scale(this.up, dot(v, this.up))));
  }

  /** 렌더러가 카메라를 놓는 데 쓰는 값 */
  get view(): CameraView {
    return {
      position: this.eye,
      target: add(this.eye, this.look),
      up: this.up,
      fovY: (FIRST_PERSON.fovDegrees * Math.PI) / 180,
      near: 0.05,
      far: 400,
    };
  }
}
