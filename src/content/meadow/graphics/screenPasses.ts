import { ScreenPassList } from '../../../lib/shading/post';
import { standaloneNodePassFactories, type NodeScreenPass } from '../../../lib/shading/post/node';
import { MEADOW_PASS_OPTIONS, MEADOW_TUNING, TUNED } from '../tuning';

/**
 * 초원 화면의 스크린 패스 (docs/lib/screenPass.md): 처음 순서는 캠코더 렌즈 왜곡 → 젖은 렌즈(흐림, 빗방울) → 필름 룩(그레인·주사선·비네트·바랜 색).
 * 순서와 들어가는 모듈은 튜닝 `post.chain`이 정하고(docs/tools/editor.md), 모듈 값은 페이지 `lensDistortion`, `wetLens`, `filmLook`을 매 프레임 읽는다.
 * HUD는 이 뒤에 `CamcorderLayer`(overlay)가 덮는다. 모듈은 `Graphics.setScreenPasses`로 엔진에 맡기므로 엔진이 지운다.
 */
export class MeadowScreenPasses {
  private readonly list = new ScreenPassList<NodeScreenPass>(standaloneNodePassFactories(TUNED), false);
  private stop: (() => void) | null = null;

  /** 지금 순서의 모듈. 체인에 없는 모듈의 튜닝 페이지는 꺼짐으로 둔다. */
  passes(): NodeScreenPass[] {
    const chain = TUNED.post.chain;
    for (const name of MEADOW_PASS_OPTIONS) MEADOW_TUNING.setActive(name, chain.includes(name));
    return this.list.update(chain);
  }

  /** 순서 값이 바뀔 때마다 새 모듈 배열로 부른다 (편집기). */
  watch(onChange: (passes: NodeScreenPass[]) => void): void {
    this.stop?.();
    this.stop = MEADOW_TUNING.onChange(() => onChange(this.passes()), 'post', 'chain');
  }

  /** @param sceneTime 빗방울이 따라가는 씬 시간(초). 일시 정지하면 멈춘다. */
  set(sceneTime: number): void {
    // 그레인과 떨림은 일시 정지해도 살아 움직이도록 실제 시계를 쓴다.
    this.list.tick({ clock: (performance.now() / 1000) % 1000, scene: sceneTime });
  }

  /** 순서 지켜보기를 끊는다. 모듈은 엔진이 지운다. */
  dispose(): void {
    this.stop?.();
    this.stop = null;
    this.list.dispose();
  }
}
