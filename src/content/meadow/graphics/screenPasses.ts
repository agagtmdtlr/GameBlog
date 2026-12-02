import {
  createFilmLook,
  createLensDistortion,
  createWetLens,
  type FilmLookPass,
  type ScreenPass,
  type WetLensPass,
} from '../../../lib/shading/post';
import { TUNED } from '../tuning';

/**
 * 초원 화면의 스크린 패스 (docs/plans/screenPass.md): 캠코더 렌즈 왜곡 → 젖은 렌즈(흐림, 빗방울) → 필름 룩(그레인·주사선·비네트·바랜 색).
 * 값은 튜닝 페이지 `lensDistortion`, `wetLens`, `filmLook`을 매 프레임 읽는다. HUD는 이 뒤에 `CamcorderLayer`(overlay)가 덮는다.
 * 모듈은 `Graphics.setScreenPasses`로 엔진에 맡기므로 엔진이 지운다.
 */
export class MeadowScreenPasses {
  private readonly wetLens: WetLensPass = createWetLens(TUNED.wetLens);
  private readonly filmLook: FilmLookPass = createFilmLook(TUNED.filmLook);
  readonly passes: readonly ScreenPass[] = [createLensDistortion(TUNED.lensDistortion), this.wetLens, this.filmLook];

  /** @param sceneTime 빗방울이 따라가는 씬 시간(초). 일시 정지하면 멈춘다. */
  set(sceneTime: number): void {
    this.wetLens.setTime(sceneTime);
    // 그레인과 떨림은 일시 정지해도 살아 움직이도록 실제 시계를 쓴다.
    this.filmLook.setClock((performance.now() / 1000) % 1000);
  }
}
