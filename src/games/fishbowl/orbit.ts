import type { Vec3 } from './bowl';

/** 바라보는 곳: 어항 가운데보다 조금 아래 (물 쪽) */
export const ORBIT_TARGET: Vec3 = [0, -0.12, 0];
/** 세로 시야 (도) */
export const FOV = 40;

const PITCH_MIN = -0.22;
const PITCH_MAX = 1.25;
const DISTANCE_MIN = 1.9;
const DISTANCE_MAX = 6;
/** 끌기 1px에 도는 각 (라디안) */
const TURN_PER_PIXEL = 0.006;
/** 손을 놓고 이 시간(초)이 지나면 천천히 저절로 돈다. */
const IDLE_SECONDS = 3;
/** 저절로 도는 빠르기 (라디안/초) */
const IDLE_SPEED = 0.07;
/** 손을 놓은 뒤 돌던 힘이 줄어드는 빠르기 (1/초) */
const DAMPING = 4;

/**
 * 어항 둘레를 도는 관찰 카메라. 끌어서 돌리고, 휠·두 손가락으로 다가가거나 물러난다.
 * 가만두면 천천히 저절로 돈다.
 */
export class OrbitCamera {
  yaw = 0.35;
  pitch = 0.32;
  distance = 3.4;
  /** 놓은 뒤 이어서 도는 빠르기 (라디안/초) */
  private spinYaw = 0;
  private spinPitch = 0;
  private idle = IDLE_SECONDS;

  /** 끌기 (CSS px). `seconds`는 지난 움직임부터의 시간으로, 놓은 뒤의 관성을 정한다. */
  drag(dx: number, dy: number, seconds: number): void {
    const yaw = -dx * TURN_PER_PIXEL;
    const pitch = dy * TURN_PER_PIXEL;
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, PITCH_MIN, PITCH_MAX);
    const dt = Math.max(seconds, 1 / 120);
    this.spinYaw = yaw / dt;
    this.spinPitch = pitch / dt;
    this.idle = 0;
  }

  /** 누르고 있는 동안은 관성을 멈춘다. */
  hold(): void {
    this.spinYaw = 0;
    this.spinPitch = 0;
    this.idle = 0;
  }

  /** `factor`가 1보다 크면 물러난다. */
  zoom(factor: number): void {
    this.distance = clamp(this.distance * factor, DISTANCE_MIN, DISTANCE_MAX);
    this.idle = 0;
  }

  update(seconds: number, holding: boolean): void {
    if (holding) return;
    this.idle += seconds;
    const keep = Math.exp(-DAMPING * seconds);
    this.yaw += this.spinYaw * seconds;
    this.pitch = clamp(this.pitch + this.spinPitch * seconds, PITCH_MIN, PITCH_MAX);
    this.spinYaw *= keep;
    this.spinPitch *= keep;
    if (this.idle > IDLE_SECONDS) this.yaw += IDLE_SPEED * seconds * Math.min(1, this.idle - IDLE_SECONDS);
  }

  position(): Vec3 {
    const c = Math.cos(this.pitch);
    return [
      ORBIT_TARGET[0] + this.distance * c * Math.sin(this.yaw),
      ORBIT_TARGET[1] + this.distance * Math.sin(this.pitch),
      ORBIT_TARGET[2] + this.distance * c * Math.cos(this.yaw),
    ];
  }

  /** 카메라 축: 오른쪽, 위, 앞 (단위 벡터) */
  basis(): { right: Vec3; up: Vec3; forward: Vec3 } {
    const p = this.position();
    const forward = normalize([ORBIT_TARGET[0] - p[0], ORBIT_TARGET[1] - p[1], ORBIT_TARGET[2] - p[2]]);
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    return { right, up, forward };
  }

  /**
   * 화면 자리(NDC, -1~1, y 위)를 지나는 광선 방향. 셰이더의 카메라 광선과 같다.
   */
  ray(ndcX: number, ndcY: number, aspect: number): Vec3 {
    const { right, up, forward } = this.basis();
    const tan = Math.tan((FOV * Math.PI) / 360);
    const x = ndcX * tan * aspect;
    const y = ndcY * tan;
    return normalize([forward[0] + right[0] * x + up[0] * y, forward[1] + right[1] * x + up[1] * y, forward[2] + right[2] * x + up[2] * y]);
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
