import { ScreenCard } from './screenCard';

/**
 * 실행 틀의 실패 안내 (WebGL2 없음, 그래픽 초기화·불러오기 실패). 시작·멈춤 화면 모듈과 같은 카드에 단추 없이 띄우고,
 * 플레이 중 보이던 일시 정지 버튼·조이스틱도 숨긴다.
 */
export function showNotice(title: string, message: string): void {
  new ScreenCard().showNotice(title, message);
  for (const id of ['pause-button', 'joystick']) {
    const found = document.getElementById(id);
    if (found) found.hidden = true;
  }
}
