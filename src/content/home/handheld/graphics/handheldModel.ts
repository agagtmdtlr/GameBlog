import { MeshBasicMaterial } from 'three';
import { createHandheldModel as createModel, type HandheldControl as ModelControl, type HandheldModel as Model } from '../../../../lib/handheld/graphics/handheldModel';
import type { HandheldSkin } from '../../../../lib/handheld/graphics/skin';
import { canvasTexture } from './canvasTexture';
import { DUSK } from './duskRoom';
import { plastic } from './materials';

/** 누를 수 있는 곳. `play`는 오른쪽 모니터 화면 오른쪽 아래 플레이 버튼 (`../playButton.ts`) */
export type HandheldControl = ModelControl | 'play';

export interface HandheldModel extends Omit<Model, 'hold'> {
  /** 버튼을 누르고 있는지 정한다. 게임기에 없는 `play`는 무시한다 */
  hold(control: HandheldControl, held: boolean): void;
}

/** 노을 지는 방의 빛을 받는 게임기 재질 */
const SKIN: HandheldSkin = {
  plastic,
  picture(canvas, transparent) {
    const texture = canvasTexture(canvas, { anisotropy: 8 });
    const material = new MeshBasicMaterial({ map: texture, toneMapped: false, color: DUSK.unlitTint, ...(transparent ? { transparent: true, depthWrite: false } : {}) });
    return { material, texture };
  },
};

/** 책상 위 휴대용 게임기: 공용 모델(`lib/handheld`)에 이 방의 재질을 입힌다 */
export function createHandheldModel(lcdCanvas: HTMLCanvasElement, titleCanvas: HTMLCanvasElement): HandheldModel {
  const model = createModel(SKIN, { lcdCanvas, titleCanvas });
  return {
    ...model,
    hold(control, held) {
      if (control !== 'play') model.hold(control, held);
    },
  };
}
