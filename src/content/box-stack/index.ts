import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { add, scale } from '../../lib/math/math';
import { BoxStackLayer } from './graphics/boxStackLayer';
import { TUNED } from './tuning';
import { BoxStackWorld } from './world';

/** 물리 걸음 간격. 120Hz 기본보다 가볍게 60Hz로 돌린다 (docs/lib/rapier.md "쓰는 법") */
const PHYSICS_STEP_SECONDS = 1 / 60;
/** 공을 카메라 앞 이만큼에서 내보낸다 */
const THROW_AHEAD = 1;

const SCREEN_TEXT: PlayScreenText = {
  ready: ['쌓인 상자', 'Space로 공을 던지고, R로 다시 쌓습니다.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 플레이합니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};

/**
 * 쌓인 상자를 공으로 무너뜨리는 씬 (docs/content/boxStack.md). 물리 엔진 Rapier(`lib/rapier`)의 첫 시험 콘텐츠다.
 * 나는 카메라로 둘러보며 Space로 바라보는 쪽에 공을 던지고, R로 처음 모양으로 다시 쌓는다.
 */
export const boxStackContent: ContentDefinition = {
  id: 'box-stack',
  // 공용 툰 TSL판으로 그린다 (docs/plans/webgpu.md 단계 4)
  graphics: { backend: 'webgpu' },
  create(ctx) {
    return new BoxStackContent(ctx);
  },
};

/** 누른 순간만 `true`인 키 (누르고 있어도 한 번) */
class KeyPress {
  private wasDown = false;

  constructor(
    private readonly input: Input,
    private readonly codes: string[],
  ) {}

  pressed(): boolean {
    const down = this.input.isDown(...this.codes);
    const pressed = down && !this.wasDown;
    this.wasDown = down;
    return pressed;
  }
}

class BoxStackContent implements ContentInstance {
  private readonly controls: WalkFlyControls;
  private readonly camera = new FlyCamera([0, 5, 22]);
  private world: BoxStackWorld;
  private readonly layer: BoxStackLayer;
  private readonly throwKey: KeyPress;
  private readonly resetKey: KeyPress;
  private wantThrow = false;
  private wantReset = false;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    ctx.clock.setFixedStep(PHYSICS_STEP_SECONDS);
    this.throwKey = new KeyPress(ctx.input, ['Space']);
    this.resetKey = new KeyPress(ctx.input, ['KeyR']);
    // 피라미드 쪽을 조금 내려다보며 시작한다.
    this.camera.pitch = -0.12;
    this.world = new BoxStackWorld(TUNED.stack);
    ctx.own(() => this.world.dispose());
    ctx.graphics.setSkybox(null);
    this.layer = new BoxStackLayer(this.world);
    ctx.graphics.addLayer(this.layer);
    this.debug = { camera: this.camera, world: () => this.world };
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
    if (this.throwKey.pressed()) this.wantThrow = true;
    if (this.resetKey.pressed()) this.wantReset = true;
  }

  fixedStep(dt: number): void {
    if (this.wantReset) {
      this.wantReset = false;
      this.world.dispose();
      this.world = new BoxStackWorld(TUNED.stack);
      this.layer.setWorld(this.world);
    }
    this.camera.fixedStep(dt);
    if (this.wantThrow) {
      this.wantThrow = false;
      const look = this.camera.look;
      this.world.throwBall(add(this.camera.position, scale(look, THROW_AHEAD)), look);
    }
    this.world.step(dt);
  }

  update(): void {}

  render(alpha: number): FrameView {
    const e = TUNED.environment;
    this.layer.sync(this.world, alpha);
    return {
      camera: this.camera.view(alpha, e.fovDegrees, 400),
      environment: {
        lightDirection: e.sunDirection,
        lightColor: [1, 1, 1],
        skyColor: e.sky,
        groundColor: TUNED.look.ground,
        background: e.sky,
      },
    };
  }
}
