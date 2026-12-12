import { ScreenCard } from './screenCard';

/**
 * 실행 틀의 실패 안내 (WebGL2 없음, 그래픽 초기화·불러오기 실패). 시작·멈춤 화면 모듈과 같은 카드에 단추 없이 띄운다.
 */
export function showNotice(title: string, message: string): void {
  new ScreenCard().showNotice(title, message);
}
