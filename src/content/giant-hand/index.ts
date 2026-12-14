import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { BlockoutLayer } from './graphics/blockoutLayer';
import { CAMERA, FRAME, at } from './objects/view';
import { TUNED } from './tuning';

/**
 * 거인의 손이 물을 받쳐 든 산비탈: 원화 구도를 큐브와 지형으로 잡아 보는 씬 (docs/content/giantHand.md).
 * 카메라는 고정이고, 원화 비율(736:1308) 밖의 양옆은 어둡게 가린다 (F로 걷는다).
 */
export const giantHandContent: ContentDefinition = {
  id: 'giant-hand',
  // 공용 툰 TSL판으로 그린다 (docs/plans/webgpu.md 단계 4)
  graphics: { backend: 'webgpu' },
  create(ctx) {
    return new GiantHandContent(ctx);
  },
};

/** 원화 비율의 바깥 양옆을 덮는 가림막. 끊는 함수를 돌려준다. */
function frameMask(): () => void {
  const side = `max(0px, calc((100vw - 100vh * ${FRAME.width} / ${FRAME.height}) / 2))`;
  const shades = ['left', 'right'].map((edge) => {
    const shade = document.createElement('div');
    shade.style.cssText = `position:fixed;top:0;bottom:0;${edge}:0;width:${side};background:rgba(0,0,0,0.82);pointer-events:none`;
    document.body.append(shade);
    return shade;
  });
  const onKey = (event: KeyboardEvent) => {
    if (event.code === 'KeyF' && !event.repeat) for (const shade of shades) shade.hidden = !shade.hidden;
  };
  window.addEventListener('keydown', onKey);
  return () => {
    window.removeEventListener('keydown', onKey);
    for (const shade of shades) shade.remove();
  };
}

class GiantHandContent implements ContentInstance {
  constructor(ctx: RuntimeContext) {
    // Esc로 멈추면 "메인으로"가 있는 카드가 뜬다. 처음에는 구도를 바로 보이게 시작한다.
    ctx.own(new PlayScreen(ctx.session));
    ctx.own(frameMask());
    ctx.graphics.addLayer(new BlockoutLayer());
    ctx.session.play();
  }

  update(): void {}

  render(): FrameView {
    return {
      camera: {
        position: CAMERA.position,
        target: at(FRAME.width / 2, FRAME.height / 2, 10),
        up: [0, 1, 0],
        fovY: (CAMERA.fovDegrees * Math.PI) / 180,
        near: 0.1,
        far: 200,
      },
      environment: {
        lightDirection: TUNED.blockout.lightDirection,
        lightColor: [1, 1, 1],
        skyColor: TUNED.blockout.sky,
        groundColor: TUNED.blockout.grass,
        background: TUNED.blockout.sky,
      },
    };
  }
}
