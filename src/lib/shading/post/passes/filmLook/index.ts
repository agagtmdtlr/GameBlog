import { Vector2, Vector4 } from 'three';
import fragment from './filmLook.frag?raw';
import { createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import { filmLookUnit, type FilmLookValues } from './params';

export { FILM_LOOK_PARAMS, filmLookUnit, type FilmLookValues } from './params';

/** 필름 룩 모듈. 그레인·떨림·트래킹 띠는 `setClock`의 시각을 따라간다 (실제 시계면 일시 정지해도 움직인다). */
export interface FilmLookPass extends ScreenPass {
  setClock(seconds: number): void;
}

/** 필름 룩 모듈 (display): 바랜 색, 비네트, 주사선, 밝기 떨림, 트래킹 띠, 그레인을 캔버스 위에 덧입힌다. */
export function createFilmLook(values: FilmLookValues): FilmLookPass {
  const quad = new FullscreenQuad(
    createPassMaterial('display', fragment, {
      uClock: { value: 0 },
      uUnit: { value: 1 },
      uGrain: { value: new Vector2() },
      uScanline: { value: 0 },
      uVignette: { value: 0 },
      uWash: { value: new Vector4() },
      uFlicker: { value: 0 },
      uTracking: { value: new Vector2() },
    }),
  );
  let clock = 0;
  return {
    name: 'filmLook',
    kind: 'display',
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      clock = seconds;
    },
    render(ctx) {
      const u = quad.material.uniforms;
      (u.uResolution.value as Vector2).copy(ctx.size);
      u.uClock.value = clock;
      u.uUnit.value = filmLookUnit(ctx.size.x, ctx.size.y, values.scanlineHeight);
      (u.uGrain.value as Vector2).set(values.grain, values.grainPixels);
      u.uScanline.value = values.scanline;
      u.uVignette.value = values.vignette;
      (u.uWash.value as Vector4).set(...values.washColor, values.washAmount);
      u.uFlicker.value = values.flicker;
      (u.uTracking.value as Vector2).set(values.tracking, values.trackingSpeed);
      quad.draw(ctx.renderer, null);
    },
    dispose() {
      quad.dispose();
    },
  };
}
