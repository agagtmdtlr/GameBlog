/** 가운데 안내 카드 `#screen` (index.html). 실행 틀의 안내(`notice.ts`)와 시작·멈춤 화면 모듈(`playScreen.ts`)이 함께 쓴다 */

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`요소를 찾을 수 없습니다: #${id}`);
  return found as T;
}

export class ScreenCard {
  readonly screen = element('screen');
  readonly title = element('screen-title');
  readonly message = element('screen-message');
  readonly controls = element('screen-controls');
  readonly action = element<HTMLButtonElement>('screen-action');

  /** 제목·안내·조작 안내와 단추를 보인다 */
  show(title: string, message: string, action: string): void {
    this.title.textContent = title;
    this.message.textContent = message;
    this.action.textContent = action;
    this.controls.hidden = false;
    this.action.hidden = false;
    this.screen.hidden = false;
    this.action.focus({ preventScroll: true });
  }

  /** 단추 없이 안내만 보인다 */
  showNotice(title: string, message: string): void {
    this.title.textContent = title;
    this.message.textContent = message;
    this.controls.hidden = true;
    this.action.hidden = true;
    this.screen.hidden = false;
  }

  hide(): void {
    this.screen.hidden = true;
  }
}
