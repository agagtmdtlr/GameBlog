import type { Environment } from '../../engine/frame';
import type { Graphics } from '../../engine/render/graphics';
import type { Controls, SceneDefinition, SceneInstance } from '../../engine/scene';
import { FlyCamera } from '../common/flyCamera';
import { SphereLayer } from './graphics/sphereLayer';
import { buildSphereField, type SphereFieldSpec } from './objects/sphereField';
import { SPHERES_TUNING, TUNED } from './tuning';

/**
 * 수십만 개의 구가 떠 있는 공간을 자유롭게 날아다니는 씬 (docs/analysis/spheres.md).
 * 구는 성운처럼 뭉친 무리와 흩어진 구로 놓이고, 카메라 시야 절두체 밖의 구는 격자 칸 단위로 걸러 그리지 않는다.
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
    palette: [f.paletteA, f.paletteB, f.paletteC, f.paletteD, f.paletteE],
    scatterColor: f.scatterColor,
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
  private readonly stopWatching: () => void;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(graphics: Graphics) {
    graphics.setSkybox(null);
    this.spheres = new SphereLayer(buildSphereField(fieldSpec()), graphics.canvas);
    graphics.addLayer(this.spheres);
    // 배치 값을 편집기에서 바꾸면 구를 새로 뿌린다.
    this.stopWatching = SPHERES_TUNING.onChange(() => this.spheres.setField(buildSphereField(fieldSpec())), 'field');
    this.debug = { camera: this.camera, spheres: this.spheres };
  }

  dispose(): void {
    this.stopWatching();
  }

  applyControls({ forward, strafe, lookX, lookY }: Controls): void {
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
  }

  update(): void {}

  frame(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    return {
      items: [],
      billboards: [],
      camera: view,
      environment: spheresEnvironment(),
      occluder: { center: view.position, radius: 0 },
    };
  }
}
