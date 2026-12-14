import { BoxGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createToonNodeMaterial } from '../../../lib/shading/node';
import { BOX_STACK_TUNING, TUNED } from '../tuning';
import { BALL_COUNT, GROUND_HALF_SIZE, type BoxStackWorld } from '../world';

const BOX_COLORS = ['boxA', 'boxB', 'boxC'] as const;

/**
 * 상자와 공을 인스턴싱으로, 바닥을 판 하나로 공용 툰 재질에 그리는 층.
 * 자세는 콘텐츠가 `render(alpha)`에서 `sync`로 넘긴다. 세계를 새로 만들면(다시 쌓기) `setWorld`로 바꾼다.
 */
export class BoxStackLayer implements RenderLayer {
  readonly object = new Group();
  private readonly sun = new Vector3();
  private readonly cube = new BoxGeometry(1, 1, 1);
  private readonly sphere = new SphereGeometry(1, 24, 16);
  private readonly material = createToonNodeMaterial({ lightDir: this.sun, shadeEdges: [0.55, 0.15], shadeLevels: [1, 0.8, 0.62], rim: 0.2 });
  private readonly groundMaterial = createToonNodeMaterial({
    color: BOX_STACK_TUNING.uniform('look', 'ground'),
    lightDir: this.sun,
    rim: 0,
  });
  private readonly ground = new Mesh(new PlaneGeometry(GROUND_HALF_SIZE * 2, GROUND_HALF_SIZE * 2), this.groundMaterial);
  private boxes: InstancedMesh;
  private readonly balls: InstancedMesh;
  private boxSize = 1;
  private ballRadius = 1;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);
  private readonly unsubscribe = BOX_STACK_TUNING.onChange(() => this.paint(), 'look');

  constructor(world: BoxStackWorld) {
    this.ground.geometry.rotateX(-Math.PI / 2);
    this.boxes = this.instanced(this.cube, world.boxCount);
    this.balls = this.instanced(this.sphere, BALL_COUNT);
    this.object.add(this.ground, this.boxes, this.balls);
    this.setWorld(world);
  }

  /** 다시 쌓은 세계로 바꾼다. 상자 수가 달라지면 인스턴스 메시를 새로 만든다 */
  setWorld(world: BoxStackWorld): void {
    this.boxSize = world.boxSize;
    this.ballRadius = world.ballRadius;
    if (this.boxes.count !== world.boxCount) {
      this.object.remove(this.boxes);
      this.boxes.dispose();
      this.boxes = this.instanced(this.cube, world.boxCount);
      this.object.add(this.boxes);
    }
    this.paint();
    this.sync(world, 1);
  }

  /** 지난 고정 걸음과 이번 걸음 사이(`alpha`)의 자세를 인스턴스 행렬에 쓴다 */
  sync(world: BoxStackWorld, alpha: number): void {
    this.size.setScalar(this.boxSize);
    for (let i = 0; i < world.boxCount; i++) this.write(this.boxes, i, world.boxPose(i, alpha));
    this.size.setScalar(this.ballRadius);
    for (let i = 0; i < BALL_COUNT; i++) {
      if (world.ballActive[i]) this.write(this.balls, i, world.ballPose(i, alpha));
      else this.balls.setMatrixAt(i, this.hidden);
    }
    this.boxes.instanceMatrix.needsUpdate = true;
    this.balls.instanceMatrix.needsUpdate = true;
  }

  update(): void {
    this.sun.fromArray(TUNED.environment.sunDirection).normalize();
  }

  dispose(): void {
    this.unsubscribe();
    this.boxes.dispose();
    this.balls.dispose();
    this.cube.dispose();
    this.sphere.dispose();
    this.ground.geometry.dispose();
    this.material.dispose();
    this.groundMaterial.dispose();
  }

  private instanced(geometry: BoxGeometry | SphereGeometry, count: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, this.material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // 인스턴스가 판 전체에 흩어지므로 메시 단위로 거르지 않는다.
    mesh.frustumCulled = false;
    return mesh;
  }

  /** 상자는 세 색을 번갈아, 공은 한 색으로 칠한다 (`instanceColor`, sRGB) */
  private paint(): void {
    const color = new Color();
    for (let i = 0; i < this.boxes.count; i++) this.boxes.setColorAt(i, color.fromArray(TUNED.look[BOX_COLORS[(i * 7) % 3]]));
    for (let i = 0; i < this.balls.count; i++) this.balls.setColorAt(i, color.fromArray(TUNED.look.ball));
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
    if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
  }

  private write(mesh: InstancedMesh, index: number, pose: { position: readonly number[]; rotation: readonly number[] }): void {
    this.position.fromArray(pose.position);
    this.rotation.fromArray(pose.rotation);
    mesh.setMatrixAt(index, this.matrix.compose(this.position, this.rotation, this.size));
  }
}
