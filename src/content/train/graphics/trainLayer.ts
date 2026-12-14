import { BoxGeometry, Group, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createToonNodeMaterial } from '../../../lib/shading/node';
import { TRAIN_TUNING, TUNED } from '../tuning';
import { terrainHeight, trainCars } from '../world';

/** 지형 판의 한 변, 가운데의 Z, 한 변의 칸 수 */
const GROUND_SIZE = 1200;
const GROUND_CENTER_Z = -400;
const GROUND_SEGMENTS = 240;

function groundGeometry(): PlaneGeometry {
  const geometry = new PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGMENTS, GROUND_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, GROUND_CENTER_Z);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, terrainHeight(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  return geometry;
}

/** 지형과 큐브 기차를 공용 툰 재질로 그리는 층 */
export class TrainLayer implements RenderLayer {
  readonly object = new Group();
  private readonly sun = new Vector3();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly trainMaterial = createToonNodeMaterial({
    color: TRAIN_TUNING.uniform('train', 'color'),
    lightDir: this.sun,
    shadeEdges: [0.6, 0.3],
    shadeLevels: [1, 0.74, 0.52],
    rim: 0,
  });
  // 먼 언덕의 완만한 비탈이 단계로 갈리도록 경계를 평지의 N·L 가까이에 둔다.
  private readonly groundMaterial = createToonNodeMaterial({
    color: TRAIN_TUNING.uniform('terrain', 'color'),
    lightDir: this.sun,
    shadeEdges: [0.725, 0.64],
    shadeLevels: [1, 0.92, 0.85],
    rim: 0,
  });
  private readonly ground = new Mesh(groundGeometry(), this.groundMaterial);
  private readonly cars = trainCars().map(() => new Mesh(this.box, this.trainMaterial));
  private readonly unsubscribe = TRAIN_TUNING.onChange(() => {
    this.ground.geometry.dispose();
    this.ground.geometry = groundGeometry();
  }, 'terrain');

  constructor() {
    this.object.add(this.ground, ...this.cars);
  }

  update(): void {
    this.sun.fromArray(TUNED.environment.sunDirection).normalize();
    trainCars().forEach((car, i) => {
      const mesh = this.cars[i];
      mesh.position.fromArray(car.center);
      mesh.rotation.y = car.rotationY;
      mesh.scale.fromArray(car.size);
    });
  }

  dispose(): void {
    this.unsubscribe();
    this.box.dispose();
    this.ground.geometry.dispose();
    this.trainMaterial.dispose();
    this.groundMaterial.dispose();
  }
}
