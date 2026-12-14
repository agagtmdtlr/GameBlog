import { normalize, scale, type Vec3 } from '../../lib/math/math';
import { PhysicsWorld, RAPIER, type Pose } from '../../lib/rapier';

/** 쌓는 모양 (튜닝 `stack` 페이지) */
export interface StackSpec {
  boxSize: number;
  pyramidLevels: number;
  towerHeight: number;
  towerOffset: number;
}

/** 던질 수 있는 공 수. 다 쓰면 가장 오래된 공을 다시 던진다 */
export const BALL_COUNT = 16;
/** 공 반지름 (상자 한 변에 대한 비) */
export const BALL_RADIUS_RATIO = 0.35;
/** 던지는 빠르기 (m/s) */
export const THROW_SPEED = 24;
/** 공 밀도. 상자(1)보다 훨씬 무거워 더미를 잘 무너뜨린다 (공 하나가 상자 두 개쯤) */
const BALL_DENSITY = 12;
const FRICTION = 0.7;
/** 바닥 판의 반 크기 */
export const GROUND_HALF_SIZE = 40;
/** 쓰지 않는 공을 두는 자리 (땅 아래, 꺼 둔 채) */
const PARKED: Vec3 = [0, -50, 0];

/**
 * 피라미드: 맨 아래 층은 `levels`×`levels` 상자, 한 층 오를 때마다 한 줄씩 준다. 가운데가 원점 위에 온다.
 * 상자는 붙여 놓는다 (Rapier가 맞닿은 면을 안정하게 푼다).
 */
export function pyramidLayout(levels: number, size: number): Vec3[] {
  const centers: Vec3[] = [];
  for (let level = 0; level < levels; level++) {
    const side = levels - level;
    const start = (-(side - 1) * size) / 2;
    for (let i = 0; i < side; i++) {
      for (let j = 0; j < side; j++) centers.push([start + i * size, size / 2 + level * size, start + j * size]);
    }
  }
  return centers;
}

/** 상자 하나 너비의 기둥 두 개를 피라미드 양옆(±X)에 세운다 */
export function towerLayout(height: number, size: number, offset: number): Vec3[] {
  const centers: Vec3[] = [];
  for (const x of [-offset, offset]) {
    for (let k = 0; k < height; k++) centers.push([x, size / 2 + k * size, 0]);
  }
  return centers;
}

export function stackLayout(spec: StackSpec): Vec3[] {
  const size = spec.boxSize;
  // 탑이 피라미드에 닿지 않게 최소 거리를 둔다.
  const offset = Math.max(spec.towerOffset, ((spec.pyramidLevels + 1) * size) / 2 + size);
  return [...pyramidLayout(Math.round(spec.pyramidLevels), size), ...towerLayout(Math.round(spec.towerHeight), size, offset)];
}

/**
 * 상자 더미와 공을 Rapier로 굴리는 놀이 상태 (docs/content/boxStack.md). GPU와 DOM에 의존하지 않는다.
 * 몸 번호는 상자 `0..boxCount-1`, 그다음 공 `BALL_COUNT`개다. 공은 처음에 꺼 둔 채 땅 아래에 둔다.
 */
export class BoxStackWorld {
  readonly physics = new PhysicsWorld();
  readonly boxSize: number;
  readonly boxCount: number;
  readonly ballRadius: number;
  /** 공마다 던졌는지 */
  readonly ballActive: boolean[] = new Array(BALL_COUNT).fill(false);
  /** 지금까지 던진 공 수 */
  thrown = 0;

  constructor(spec: StackSpec) {
    this.boxSize = spec.boxSize;
    this.ballRadius = spec.boxSize * BALL_RADIUS_RATIO;
    const world = this.physics.world;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(GROUND_HALF_SIZE, 0.5, GROUND_HALF_SIZE).setTranslation(0, -0.5, 0).setFriction(FRICTION),
    );
    const half = spec.boxSize / 2;
    const boxes = stackLayout(spec);
    for (const [x, y, z] of boxes) {
      this.physics.add(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z),
        RAPIER.ColliderDesc.cuboid(half, half, half).setFriction(FRICTION),
      );
    }
    this.boxCount = boxes.length;
    for (let i = 0; i < BALL_COUNT; i++) {
      this.physics.add(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(...PARKED).setEnabled(false).setCcdEnabled(true),
        RAPIER.ColliderDesc.ball(this.ballRadius).setDensity(BALL_DENSITY).setFriction(FRICTION),
      );
    }
  }

  /** `origin`에서 `direction` 쪽으로 공을 던진다. 다 썼으면 가장 오래된 공을 다시 쓴다 */
  throwBall(origin: Vec3, direction: Vec3): number {
    const slot = this.thrown % BALL_COUNT;
    const index = this.boxCount + slot;
    const body = this.physics.body(index);
    const velocity = scale(normalize(direction), THROW_SPEED);
    body.setEnabled(true);
    body.setTranslation({ x: origin[0], y: origin[1], z: origin[2] }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: velocity[0], y: velocity[1], z: velocity[2] }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.physics.snap(index);
    this.ballActive[slot] = true;
    this.thrown++;
    return slot;
  }

  step(dt: number): void {
    this.physics.step(dt);
  }

  boxPose(i: number, alpha: number): Pose {
    return this.physics.pose(i, alpha);
  }

  ballPose(slot: number, alpha: number): Pose {
    return this.physics.pose(this.boxCount + slot, alpha);
  }

  /** 땅에 붙은 채 잠든 상자 수가 아니라, 처음 자리에서 `distance`보다 멀어진 상자 수 (테스트·디버그) */
  movedBoxes(start: readonly Vec3[], distance: number): number {
    let moved = 0;
    for (let i = 0; i < this.boxCount; i++) {
      const p = this.physics.pose(i, 1).position;
      if (Math.hypot(p[0] - start[i][0], p[1] - start[i][1], p[2] - start[i][2]) > distance) moved++;
    }
    return moved;
  }

  dispose(): void {
    this.physics.dispose();
  }
}
