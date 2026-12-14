// 패키지에 `main`·`exports`가 없어 Vitest(Node)가 이름만으로는 찾지 못한다. 진입 파일을 바로 가리킨다 (docs/lib/rapier.md "함정").
import * as RAPIER from '@dimforge/rapier3d/rapier.js';
import { lerp, quatNlerp, type Quat, type Vec3 } from '../math/math';

/**
 * 물리 엔진 Rapier(WASM)의 유일한 입구 (docs/lib/rapier.md, docs/rules.md "컨셉"의 런타임 라이브러리 예외).
 * 이 모듈을 정적으로 가져온 콘텐츠는 등록부의 지연 로드가 WASM 준비까지 기다리므로 `create`에서 바로 쓴다.
 * GPU와 DOM에 의존하지 않는다.
 */
export { RAPIER };

/** 한 몸의 자리와 회전 */
export interface Pose {
  position: Vec3;
  rotation: Quat;
}

/** 몸 하나의 자세를 담는 수 (자리 3 + 사원수 4) */
const STRIDE = 7;

/**
 * Rapier `World`에 실행 틀의 고정 간격과 그리기 보간을 붙인 것.
 * 콘텐츠는 `fixedStep(dt)`에서 `step(dt)`를, `render(alpha)`에서 `pose(i, alpha)`를 부른다.
 * 보간할 몸은 `track`으로 등록한다. 땅처럼 움직이지 않는 것은 등록하지 않는다.
 * WASM 메모리는 GC가 풀지 않으므로 `ctx.own(physics)`로 맡겨 `dispose`가 `World.free()`를 부르게 한다.
 */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly bodies: RAPIER.RigidBody[] = [];
  private previous = new Float64Array(0);
  private current = new Float64Array(0);
  private freed = false;

  constructor(gravity: Vec3 = [0, -9.81, 0]) {
    this.world = new RAPIER.World({ x: gravity[0], y: gravity[1], z: gravity[2] });
  }

  /** 등록한 몸 수 */
  get count(): number {
    return this.bodies.length;
  }

  /** `RigidBodyDesc`로 몸을 만들고 콜라이더를 붙여 등록한다. 돌려준 번호로 `pose`·`body`를 부른다 */
  add(body: RAPIER.RigidBodyDesc, ...colliders: RAPIER.ColliderDesc[]): number {
    const created = this.world.createRigidBody(body);
    for (const collider of colliders) this.world.createCollider(collider, created);
    return this.track(created);
  }

  /** 이미 만든 몸을 보간할 몸으로 등록한다 */
  track(body: RAPIER.RigidBody): number {
    const index = this.bodies.length;
    this.bodies.push(body);
    this.previous = grow(this.previous, this.bodies.length * STRIDE);
    this.current = grow(this.current, this.bodies.length * STRIDE);
    this.snap(index);
    return index;
  }

  body(index: number): RAPIER.RigidBody {
    return this.bodies[index];
  }

  /**
   * 고정 간격 한 번. 간격이 바뀌면 `World.timestep`도 맞춘다.
   * 지난 자세를 남긴 뒤 진행하고 새 자세를 읽는다.
   */
  step(dt: number): void {
    if (this.world.timestep !== Math.fround(dt)) this.world.timestep = dt;
    this.previous.set(this.current);
    this.world.step();
    for (let i = 0; i < this.bodies.length; i++) read(this.bodies[i], this.current, i * STRIDE);
  }

  /** 몸을 순간 이동시킨 뒤 부른다: 지난 자세도 지금 자세로 맞춰 보간이 옛 자리에서 끌려오지 않게 한다 */
  snap(index: number): void {
    read(this.bodies[index], this.current, index * STRIDE);
    this.previous.set(this.current.subarray(index * STRIDE, (index + 1) * STRIDE), index * STRIDE);
  }

  /** 지난 고정 걸음과 이번 걸음 사이의 자세 (`alpha` 0~1) */
  pose(index: number, alpha: number): Pose {
    const o = index * STRIDE;
    const a = this.previous;
    const b = this.current;
    return {
      position: lerp([a[o], a[o + 1], a[o + 2]], [b[o], b[o + 1], b[o + 2]], alpha),
      rotation: quatNlerp([a[o + 3], a[o + 4], a[o + 5], a[o + 6]], [b[o + 3], b[o + 4], b[o + 5], b[o + 6]], alpha),
    };
  }

  /** WASM 메모리를 푼다. 두 번 불러도 된다 */
  dispose(): void {
    if (this.freed) return;
    this.freed = true;
    this.world.free();
  }
}

function grow(array: Float64Array<ArrayBuffer>, size: number): Float64Array<ArrayBuffer> {
  if (array.length >= size) return array;
  const next = new Float64Array(Math.max(size, array.length * 2));
  next.set(array);
  return next;
}

function read(body: RAPIER.RigidBody, out: Float64Array, offset: number): void {
  const t = body.translation();
  const r = body.rotation();
  out[offset] = t.x;
  out[offset + 1] = t.y;
  out[offset + 2] = t.z;
  out[offset + 3] = r.x;
  out[offset + 4] = r.y;
  out[offset + 5] = r.z;
  out[offset + 6] = r.w;
}
