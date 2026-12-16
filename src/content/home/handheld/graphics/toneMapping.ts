import { PBR_TONE, PBR_TONE_CONTRAST, TONE_MAPPINGS } from '../../../../lib/shading';
import { HOME_TUNING, TUNED } from '../tuning';

/**
 * 메인 페이지 PBR 재질의 톤 매핑을 튜닝 `toneMapping`에 맞춘다 (2026-12-13 사용자 선택: AgX).
 * 모든 PBR 재질이 공유 uniform `PBR_TONE`을 읽으므로 편집기에서 바꾸면 바로 보인다. 내장 재질(`MeshBasicMaterial`: 화면·그림)은
 * 빛을 받지 않는 그림이라 톤 매핑하지 않는다. 다시 그리기는 뷰의 튜닝 구독이 한다. 돌려주는 함수는 구독을 끊고 기본(ACES)으로 되돌린다.
 */
export function watchToneMapping(): () => void {
  const apply = () => {
    const { mapping, exposure, saturation, contrast } = TUNED.toneMapping;
    PBR_TONE.value.set(TONE_MAPPINGS[mapping as keyof typeof TONE_MAPPINGS] ?? TONE_MAPPINGS.aces, exposure, saturation);
    PBR_TONE_CONTRAST.value = contrast;
  };
  apply();
  const stop = HOME_TUNING.onChange(apply, 'toneMapping');
  return () => {
    stop();
    PBR_TONE.value.set(TONE_MAPPINGS.aces, 1, 1);
    PBR_TONE_CONTRAST.value = 1;
  };
}
