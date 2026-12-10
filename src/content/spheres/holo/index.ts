import type { Environment } from '../../../engine/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../../engine/content';
import { WalkFlyControls } from '../../../engine/controls/walkFlyControls';
import { PlayScreen } from '../../../engine/ui/playScreen';
import { ScreenPassList, standalonePassFactories } from '../../../lib/shading/post';
import { FlyCamera } from '../../common/flyCamera';
import { ShapeLayer } from '../graphics/shapeLayer';
import { SphereLayer } from '../graphics/sphereLayer';
import { fieldSpec, splitField } from '../field';
import { buildSphereField } from '../objects/sphereField';
import { HoloLook } from './graphics/holoLook';
import { HOLO_PASS_OPTIONS, HOLO_TUNING, TUNED } from './tuning';
import { TUNED as FIELD_TUNED } from '../tuning';

/**
 * 홀로그램 들판 (docs/analysis/spheres.md "홀로그램 들판"): 구체 들판의 배치(수십만 개 구·도형, 컬링)를 그대로 쓰고,
 * 모든 개체를 녹은 호일 같은 무지개빛 크롬으로 바꾼 씬. 검은 우주에 떠 있고, 반짝이는 점마다 렌즈 플레어(스크린 패스)가 붙는다.
 */
export const holoContent: ContentDefinition = {
  id: 'holo',
  create(ctx) {
    return new HoloContent(ctx);
  },
};

/** 튜닝 `environment` 페이지의 값으로 만든 빛·안개. 앰비언트는 재질이 쓰지 않는다 (반사가 대신한다). */
export function holoEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.lightDirection,
    lightColor: e.lightColor,
    skyColor: [0, 0, 0],
    groundColor: [0, 0, 0],
    moonColor: [0, 0, 0],
    nightAmbient: [0, 0, 0],
    background: e.background,
    shadowRadius: 1,
    fog: { near: e.fogNear, far: e.fogFar },
  };
}

class HoloContent implements ContentInstance {
  private readonly playScreen: PlayScreen;
  private readonly controls: WalkFlyControls;
  private readonly camera = new FlyCamera([0, 0, FIELD_TUNED.field.halfSize + 40]);
  private readonly look = new HoloLook();
  private readonly spheres: SphereLayer;
  private readonly shapes: ShapeLayer;
  private readonly passes = new ScreenPassList(standalonePassFactories(TUNED), false);
  private readonly stopWatching: () => void;
  private time = 0;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    this.playScreen = new PlayScreen(ctx.session);
    this.controls = new WalkFlyControls(ctx);
    graphics.setSkybox(null);
    const { spheres, shapes } = splitField(buildSphereField(fieldSpec()));
    this.spheres = new SphereLayer(spheres, graphics.canvas, this.look);
    this.shapes = new ShapeLayer(shapes, graphics.canvas, this.look);
    graphics.addLayer(this.spheres);
    graphics.addLayer(this.shapes);
    // 렌즈 플레어는 스크린 패스다. 순서는 튜닝 `post.chain`이고, 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of HOLO_PASS_OPTIONS) HOLO_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    graphics.setScreenPasses(chain());
    this.stopWatching = HOLO_TUNING.onChange(() => graphics.setScreenPasses(chain()), 'post', 'chain');
    this.debug = { camera: this.camera, spheres: this.spheres, shapes: this.shapes };
  }

  dispose(): void {
    this.stopWatching();
    this.passes.dispose();
    this.controls.dispose();
    this.playScreen.dispose();
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
    this.time += dt;
  }

  update(): void {
    // 필름 룩의 그레인은 일시 정지해도 움직이게 실제 시계를 쓴다.
    this.passes.tick({ clock: (performance.now() / 1000) % 1000, scene: this.time });
  }

  render(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    this.shapes.set(this.time);
    this.look.time = this.time;
    return {
      items: [],
      billboards: [],
      camera: view,
      environment: holoEnvironment(),
      occluder: { center: view.position, radius: 0 },
    };
  }
}
