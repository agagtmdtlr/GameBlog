import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { normalize } from '../../lib/math/math';
import { ScreenPassList } from '../../lib/shading/post';
import { standaloneNodePassFactories, type NodeScreenPass } from '../../lib/shading/post/node';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { OvergrownLayer } from './graphics/overgrownLayer';
import { OVERGROWN_PASS_OPTIONS, OVERGROWN_TUNING, TUNED } from './tuning';

const SCREEN_TEXT: PlayScreenText = {
  ready: ['이끼 낀 게임기', '풀밭에 묻힌 게임기를 돌려 보세요.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 봅니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['끌기', '바퀴'], '돌려 보기, 다가가기'],
  [['Esc'], '일시 정지'],
];

const NEAR = 1;
const FAR = 30;

/** 돌·통나무·식물과 한 몸이 된 게임기의 작은 풀밭 섬 (docs/content/overgrown.md). 지금은 구도 시안이다 */
export const overgrownContent: ContentDefinition = {
  id: 'overgrown',
  create(ctx) {
    return new OvergrownContent(ctx);
  },
};

class OvergrownContent implements ContentInstance {
  private readonly pointer: PointerControls;
  private readonly camera = new OrbitCamera({
    target: [0, 0.66, 0], distance: 7.9, minDistance: 3, maxDistance: 11, yaw: -0.68, pitch: 0.46, minPitch: 0.06, maxPitch: 1.3,
  });
  private readonly passes = new ScreenPassList<NodeScreenPass>(standaloneNodePassFactories(TUNED), false);
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    ctx.own(this.passes);
    ctx.graphics.setSkybox(null);
    const layer = new OvergrownLayer(ctx.graphics);
    ctx.graphics.addLayer(layer);
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of OVERGROWN_PASS_OPTIONS) OVERGROWN_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    ctx.graphics.setScreenPasses(chain());
    ctx.own(OVERGROWN_TUNING.onChange(() => ctx.graphics.setScreenPasses(chain()), 'post', 'chain'));
    this.debug = { camera: this.camera, layer };
  }

  beforeStep(): void {
    const { dragX, dragY, wheel } = this.pointer.read();
    this.camera.drag(dragX, dragY);
    this.camera.zoom(wheel);
  }

  update(seconds: number): void {
    this.camera.update(seconds);
  }

  render(): FrameView {
    const l = TUNED.light;
    return {
      camera: this.camera.view(TUNED.camera.fovDegrees, NEAR, FAR),
      environment: {
        lightDirection: normalize(l.sunDirection),
        lightColor: l.sunColor,
        skyColor: l.sky,
        groundColor: l.ground,
        background: l.background,
      },
    };
  }
}
