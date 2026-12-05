import type { CameraView } from '../../engine/frame';
import { add, clamp, cross, lerp, normalize, scale, type Vec3 } from '../../engine/math';

/** 날아다니는 카메라 값. 씬마다 `FlyCamera`의 두 번째 인자로 바꿀 수 있다. */
export const FLY = {
  /** 앞으로 날 때의 빠르기 (단위/초) */
  speed: 40,
  /** Shift를 누르면 빠르기에 곱한다 */
  boost: 3,
  /** 목표 빠르기를 따라가는 빠르기 (1/초). 출발·멈춤이 부드럽다. */
  acceleration: 4,
  /** 위아래로 볼 수 있는 가장 큰 각 (라디안) */
  maxPitch: 1.5,
  lookSensitivity: 0.0025,
  /** 가까운 면 (월드 단위) */
  near: 0.1,
};

export type FlySettings = typeof FLY;

/**
 * 중력 없이 자유롭게 나는 1인칭 카메라 (구체 들판, Sponza). 위쪽은 늘 +Y이고, 바라보는 방향(위아래 각 포함)으로 날아간다.
 * E·Q는 바라보는 방향과 상관없이 곧장 위(+Y)·아래로 날고, Shift는 `boost`배 빠르게 난다.
 * 고정 간격으로 움직이고 그리기 때는 지난 자리와 섞는다. GPU와 DOM에 의존하지 않는다.
 */
export class FlyCamera {
  /** 좌우 각. 0이면 -Z를 본다. +가 왼쪽으로 돈다. */
  yaw = 0;
  /** 위아래 각. 0이 수평, +가 위 */
  pitch = 0;
  position: Vec3;
  private previous: Vec3;
  private velocity: Vec3 = [0, 0, 0];
  private wish: Vec3 = [0, 0, 0];

  readonly settings: FlySettings;

  constructor(start: Vec3, settings: Partial<FlySettings> = {}) {
    this.position = start;
    this.previous = start;
    this.settings = { ...FLY, ...settings };
  }

  /** 바라보는 방향 (단위 벡터) */
  get look(): Vec3 {
    const c = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
  }

  /** 화면 오른쪽 (수평) */
  get right(): Vec3 {
    return [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
  }

  /** 마우스를 아래로 움직이면 아래를 본다. */
  applyLook(deltaX: number, deltaY: number): void {
    const { lookSensitivity, maxPitch } = this.settings;
    this.yaw -= deltaX * lookSensitivity;
    this.pitch = clamp(this.pitch - deltaY * lookSensitivity, -maxPitch, maxPitch);
  }

  /**
   * 이번 프레임에 날고 싶은 방향. `forward`, `strafe`, `rise`(곧장 위 +, 아래 -)는 -1~1 (합이 1을 넘으면 정규화한다).
   * `fast`면 `boost`배 빠르게 난다.
   */
  steer(forward: number, strafe: number, rise = 0, fast = false): void {
    const direction = add(add(scale(this.look, forward), scale(this.right, strafe)), [0, rise, 0]);
    const magnitude = Math.hypot(direction[0], direction[1], direction[2]);
    const unit = magnitude > 1 ? scale(direction, 1 / magnitude) : direction;
    this.wish = fast ? scale(unit, this.settings.boost) : unit;
  }

  fixedStep(dt: number): void {
    const k = 1 - Math.exp(-this.settings.acceleration * dt);
    this.velocity = lerp(this.velocity, scale(this.wish, this.settings.speed), k);
    this.previous = this.position;
    this.position = add(this.position, scale(this.velocity, dt));
  }

  /** 지난 고정 걸음과 이번 걸음 사이의 자리 */
  interpolated(alpha: number): Vec3 {
    return lerp(this.previous, this.position, alpha);
  }

  view(alpha: number, fovDegrees: number, far: number): CameraView {
    const eye = this.interpolated(alpha);
    const look = this.look;
    // 거의 바로 위·아래를 볼 때도 위쪽이 시선과 나란하지 않게, 오른쪽과 시선으로 위쪽을 만든다.
    const up = normalize(cross(this.right, look));
    return { position: eye, target: add(eye, look), up, fovY: (fovDegrees * Math.PI) / 180, near: this.settings.near, far };
  }
}
