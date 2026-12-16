import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import { ScreenCard } from '../../runtime/ui/screenCard';
import { ScreenPassList } from '../../lib/shading/post';
import { standaloneNodePassFactories, type NodeScreenPass } from '../../lib/shading/post/node';
import { MaterialsLayer } from './graphics/materialsLayer';
import { cameraView } from './styles';
import { MATERIALS_PASS_OPTIONS, MATERIALS_TUNING, TUNED } from './tuning';

/**
 * 재질 격자 (docs/content/materials.md, docs/plans/materialStyles.md): 한 캐릭터 모양에 입힌 스타일 재질 아홉 가지를
 * 3 × 3으로 나란히 보는 고정 카메라 씬. 조작은 없다. 밝은 곳은 블룸으로 번진다.
 */
export const materialsContent: ContentDefinition = {
  id: 'materials',
  create(ctx) {
    return new MaterialsContent(ctx);
  },
};

class MaterialsContent implements ContentInstance {
  private readonly canvas: HTMLCanvasElement;
  private readonly passes = new ScreenPassList<NodeScreenPass>(standaloneNodePassFactories(TUNED), false);
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    this.canvas = ctx.canvas;
    // 조작이 없는 고정 구도라 시작 화면 없이 바로 보인다 (index.html의 "불러오는 중" 카드를 걷는다).
    new ScreenCard().hide();
    ctx.own(this.passes);
    ctx.graphics.setSkybox(null);
    const layer = new MaterialsLayer(ctx.canvas);
    ctx.graphics.addLayer(layer);
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of MATERIALS_PASS_OPTIONS) MATERIALS_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    ctx.graphics.setScreenPasses(chain());
    ctx.own(MATERIALS_TUNING.onChange(() => ctx.graphics.setScreenPasses(chain()), 'post', 'chain'));
    this.debug = { layer };
  }

  update(): void {}

  render(): FrameView {
    const e = TUNED.environment;
    return {
      camera: cameraView(this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)),
      environment: { lightDirection: e.lightDirection, lightColor: [1, 1, 1], skyColor: [0.3, 0.3, 0.3], groundColor: [0.05, 0.05, 0.05], background: e.background },
    };
  }
}
