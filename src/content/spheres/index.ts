import type { Environment } from '../../engine/frame';
import type { Graphics } from '../../engine/render/graphics';
import type { Controls, SceneDefinition, SceneInstance } from '../../engine/scene';
import { FlyCamera } from '../common/flyCamera';
import { DebugPanel } from './graphics/debugPanel';
import { ShapeLayer } from './graphics/shapeLayer';
import { SphereLayer } from './graphics/sphereLayer';
import { FIELD_MATERIALS } from './objects/materials';
import { buildSphereField, pickField, type SphereField, type SphereFieldSpec } from './objects/sphereField';
import { SPHERES_TUNING, TUNED } from './tuning';

/** 배치를 구(임포스터 층)와 메시 모양(인스턴싱 층)으로 나눈다. */
export function splitField(field: SphereField): { spheres: SphereField; shapes: SphereField } {
  return { spheres: pickField(field, (kind) => kind === 0), shapes: pickField(field, (kind) => kind !== 0) };
}

/**
 * 수십만 개의 구와 여러 모양이 떠 있는 공간을 자유롭게 날아다니는 씬 (docs/analysis/spheres.md).
 * 구·정육면체·토러스·원뿔·원기둥·팔면체·토러스 매듭이 성운처럼 뭉친 무리와 흩어진 것으로 놓이고, 도형은 제 축으로 천천히 돈다.
 * 카메라 시야 절두체 밖의 개체는 격자 칸 단위로 걸러 그리지 않는다.
 */
export const spheresScene: SceneDefinition = {
  id: 'spheres',
  create(graphics) {
    return new SpheresScene(graphics);
  },
};

/** 튜닝 `field` 페이지의 값을 배치 값으로 */
export function fieldSpec(): SphereFieldSpec {
  const f = TUNED.field;
  return {
    count: f.count,
    seed: f.seed,
    halfSize: f.halfSize,
    clusterCount: f.clusterCount,
    clusterShare: f.clusterShare,
    clusterSpread: f.clusterSpread,
    radius: f.radius,
    shapeShare: f.shapeShare,
    palette: [f.paletteA, f.paletteB, f.paletteC, f.paletteD, f.paletteE],
    scatterColor: f.scatterColor,
    materialWeights: FIELD_MATERIALS.map((material) => TUNED.materials[material.id]),
  };
}

/** 튜닝 `environment` 페이지의 값으로 만든 조명·안개 */
export function spheresEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.lightDirection,
    lightColor: e.lightColor,
    skyColor: e.skyColor,
    groundColor: e.groundColor,
    moonColor: [0, 0, 0],
    nightAmbient: e.skyColor,
    background: e.background,
    shadowRadius: 1,
    fog: { near: e.fogNear, far: e.fogFar },
  };
}

class SpheresScene implements SceneInstance {
  // 공간 한쪽 바깥에서 가운데를 보고 시작한다.
  private readonly camera = new FlyCamera([0, 0, TUNED.field.halfSize + 40]);
  private readonly spheres: SphereLayer;
  private readonly shapes: ShapeLayer;
  /** 플레이한 시간 (초). 도형이 도는 각을 정한다. */
  private time = 0;
  private readonly stopWatching: () => void;
  /** FPS·그린 인스턴스 수 패널 (배포 사이트에도 뜬다) */
  private readonly panel: DebugPanel;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(graphics: Graphics) {
    graphics.setSkybox(null);
    const { spheres, shapes } = splitField(buildSphereField(fieldSpec()));
    this.spheres = new SphereLayer(spheres, graphics.canvas);
    this.shapes = new ShapeLayer(shapes, graphics.canvas);
    graphics.addLayer(this.spheres);
    graphics.addLayer(this.shapes);
    // 배치 값을 편집기에서 바꾸면 새로 뿌린다. 도는 빠르기(spinMax)는 다시 뿌리지 않고 다음 프레임에 보인다.
    const scatter = () => {
      const next = splitField(buildSphereField(fieldSpec()));
      this.spheres.setField(next.spheres);
      this.shapes.setField(next.shapes);
    };
    const stops = [
      SPHERES_TUNING.onChange(({ key }) => key !== 'spinMax' && scatter(), 'field'),
      // 재질 비중을 바꾸면 재질만 다시 고른다 (자리·모양은 같은 난수라 그대로).
      SPHERES_TUNING.onChange(scatter, 'materials'),
    ];
    this.stopWatching = () => stops.forEach((stop) => stop());
    this.debug = { camera: this.camera, spheres: this.spheres, shapes: this.shapes };
    this.panel = new DebugPanel(
      document.body,
      () => ({ spheres: this.spheres.stats, shapes: this.shapes.stats, perShape: this.shapes.perShape(), culling: this.spheres.culling }),
      () => {
        const on = !this.spheres.culling;
        this.spheres.culling = on;
        this.shapes.culling = on;
      },
    );
  }

  dispose(): void {
    this.stopWatching();
    this.panel.dispose();
  }

  applyControls({ forward, strafe, rise, fast, lookX, lookY }: Controls): void {
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
    this.time += dt;
  }

  update(): void {
    this.panel.frame();
  }

  frame(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    this.shapes.set(this.time);
    return {
      items: [],
      billboards: [],
      camera: view,
      environment: spheresEnvironment(),
      occluder: { center: view.position, radius: 0 },
    };
  }
}
