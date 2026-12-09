/**
 * 미니 게임: 엔진(`engine/`)을 쓰지 않고 혼자 화면을 그리는 콘텐츠. 주소 `?game=<id>`로 연다.
 * 3D 씬(`content/`)과 달리 캐릭터 이동·일시 정지가 없는 놀이를 여기에 둔다.
 */
export interface GameDefinition {
  /** 주소의 `?game=` 값 */
  readonly id: string;
  /**
   * `root` 안에 게임 화면을 만들고 시작한다. 시작하다 던지면 `main.ts`가 `root`에 안내를 띄운다.
   * 3D 게임은 렌더러를 `lib/gameShell/graphics/renderer.ts`의 `createGameRenderer`로 만들고(WebGL2 검사),
   * 프레임 고리·크기 따라가기는 `lib/gameShell`을 쓴다. 정리 함수는 없다: 콘텐츠 틀이 iframe째 지운다.
   */
  start(root: HTMLElement): void;
}
