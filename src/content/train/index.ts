import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import { ScreenCard } from '../../runtime/ui/screenCard';
import { TrainLayer } from './graphics/trainLayer';
import { TUNED } from './tuning';
import { cameraView } from './world';

/** 초원에 멈춰 선 기차를 고정 카메라로 내려다보는 씬 (docs/content/train.md). 지금은 배치만 한 상태다 */
export const trainContent: ContentDefinition = {
  id: 'train',
  // 공용 툰 TSL판으로 그린다 (docs/plans/webgpu.md 단계 4)
  graphics: { backend: 'webgpu' },
  create(ctx) {
    return new TrainContent(ctx);
  },
};

class TrainContent implements ContentInstance {
  private readonly canvas: HTMLCanvasElement;

  constructor(ctx: RuntimeContext) {
    this.canvas = ctx.canvas;
    // 조작이 없는 고정 구도라 시작 화면 없이 바로 보인다 (index.html의 "불러오는 중" 카드를 걷는다).
    new ScreenCard().hide();
    ctx.graphics.addLayer(new TrainLayer());
  }

  update(): void {}

  render(): FrameView {
    const e = TUNED.environment;
    return {
      camera: cameraView(this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)),
      environment: {
        lightDirection: e.sunDirection,
        lightColor: [1, 1, 1],
        skyColor: e.sky,
        groundColor: e.sky,
        background: e.sky,
      },
    };
  }
}
