import { Vector3 } from 'three';
import fragment from './retro.frag?raw';
import { bindPassIO, createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import { filmLookUnit } from '../filmLook/params';
import type { RetroValues } from './params';

export { RETRO_PARAMS, bayer4, quantizeChannel, type RetroValues } from './params';

/** 레트로 열화 모듈. 줄 흔들림은 `setClock`의 시각을 따르고, `setStill(true)`(움직임 줄이기)면 멈춘다. */
export interface RetroPass extends ScreenPass {
  setClock(seconds: number): void;
  setStill(still: boolean): void;
}

/**
 * 레트로 열화 모듈 (linear): 줄 흔들림, 색 어긋남, 밝기 흐림, 색 번짐, 색 단계 줄이기와 바이어 디더링을 셰이더 한 장으로 한다.
 * 읽는 자리를 옆으로 옮기므로(`warps`) 깊이를 읽는 모듈보다 뒤에, 밝은 곳을 1로 자르므로 linear 맨 뒤에 둔다.
 */
export function createRetro(values: RetroValues): RetroPass {
  const quad = new FullscreenQuad(
    createPassMaterial('linear', fragment, {
      uClock: { value: 0 },
      uUnit: { value: 1 },
      uAberration: { value: 0 },
      uBleed: { value: 0 },
      uSoftness: { value: 0 },
      uJitter: { value: 0 },
      uDither: { value: new Vector3() },
    }),
  );
  let clock = 0;
  let still = false;
  return {
    name: 'retro',
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      clock = seconds;
    },
    setStill(value) {
      still = value;
    },
    render(ctx, io) {
      if (!io) return;
      const material = quad.material;
      bindPassIO(material, ctx, io);
      const u = material.uniforms;
      u.uClock.value = clock;
      u.uUnit.value = filmLookUnit(ctx.size.x, ctx.size.y, values.unitHeight);
      u.uAberration.value = values.aberration;
      u.uBleed.value = values.bleed;
      u.uSoftness.value = values.softness;
      u.uJitter.value = still ? 0 : values.jitter;
      (u.uDither.value as Vector3).set(values.levels, values.dither, values.ditherPixels);
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
