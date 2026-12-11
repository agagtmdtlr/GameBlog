# 입력과 조작

키보드·마우스·터치를 받는 원시 입력, 걷기·나는 조작 모듈, 시작·일시 정지 화면과 그 HTML·CSS.

- **기준:** main `e391414` (2026-12-11)

## 한눈에

원시 입력(`Input`)은 조작 방식을 모르고 키·포인터·터치를 모으기만 한다. 걷기·나는 조작 모듈(`WalkFlyControls`)이 그것을 한 프레임의 `Controls`로 읽고, 콘텐츠가 `beforeStep`에서 시점과 이동 방향으로 바꾼다. 시작·멈춤 화면은 따로 고르는 모듈(`PlayScreen`)이다 ([architecture.md](architecture.md) "콘텐츠가 고르는 모듈").

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| [`src/runtime/input.ts`](../../src/runtime/input.ts) | `Input`: 누른 키(`isDown`), 포인터 이동·터치를 듣는 모듈에 나눠 주기(`listen`), 지우기(`clear`). DOM 없이 만들 수 있다. `createDomInput(canvas)`가 브라우저 이벤트를 잇는다 |
| [`src/runtime/controls/walkFly.ts`](../../src/runtime/controls/walkFly.ts) | `WalkFlyReader`(DOM 없음): 키·조이스틱·시점을 `Controls { forward, strafe, rise, fast, lookX, lookY }`로. 조이스틱 상수 |
| [`src/runtime/controls/walkFlyControls.ts`](../../src/runtime/controls/walkFlyControls.ts) | `WalkFlyControls`: 읽기 + 포인터 잠금 + `#joystick` 그리기. 콘텐츠가 `create`에서 만든다 |
| [`src/runtime/ui/playScreen.ts`](../../src/runtime/ui/playScreen.ts), `ui/screenCard.ts` | `PlayScreen`: 놀이 상태마다 `#screen` 카드 글과 단추, 일시 정지 버튼, Esc 멈춤 |
| [`src/runtime/app.ts`](../../src/runtime/app.ts) | 시작·멈춤 때 입력 지우기, 캔버스 포커스, 탭이 가려지면 멈춤 |
| 콘텐츠 `index.ts` (`beforeStep`) | `controls.read()`로 시점을 돌리고 카메라 기준 이동 방향을 정한다 |
| [`index.html`](../../index.html), [`src/style.css`](../../src/style.css) | 조작 안내, 일시 정지 버튼, 조이스틱 요소, 터치 CSS |

## 입력별 동작

| 입력 | 처리 |
|---|---|
| WASD, 방향키 | 앞뒤(`forward`)와 옆(`strafe`), 각 -1~1. 방향키는 페이지 스크롤을 막으려고 `preventDefault` |
| E·Q, Shift | `rise`(E +1, Q -1)와 `fast`. 나는 카메라(`FlyCamera`: 구체 들판·홀로그램·Sponza)만 쓰고 초원은 무시한다. 터치에는 없다 |
| 마우스 | 포인터 잠금 중이거나 왼쪽 단추를 누른 채 움직이면 `lookX/Y`에 쌓는다 (`movementX/Y`) |
| 터치, 캔버스 왼쪽 절반 | 누른 자리가 원점인 가상 조이스틱. 반지름 `JOYSTICK_RADIUS` 56px, 데드존 12%. `moveAxis`는 길이 1 이하 |
| 터치, 캔버스 오른쪽 절반 | 끈 거리에 `TOUCH_LOOK_SCALE`(2)를 곱해 `lookX/Y`에 쌓는다 |
| Esc | 일시 정지 (화면 모듈). 포인터 잠금 중에는 브라우저가 잠금을 풀고, 조작 모듈이 잠금 풀림으로 멈춘다 |
| 일시 정지 버튼 `#pause-button` | 일시 정지 (화면 모듈). `(pointer: coarse)`에서만 보인다 |
| 탭 가림 | 일시 정지 (실행 틀) |

- 왼쪽·오른쪽은 화면이 아니라 캔버스의 가운데로 나눈다 (개발 편집기를 열면 캔버스가 화면 왼쪽 칸만 차지한다).
- 조이스틱과 시점 끌기는 `Touch.identifier`로 손가락을 하나씩 따로 쫓아 동시에 쓸 수 있다.
- `read()`가 키와 `moveAxis`를 더하므로 `forward`·`strafe`는 1을 넘을 수 있다. 콘텐츠가 카메라 기준 방향으로 바꾼 뒤 길이가 1을 넘으면 정규화한다 (`FlyCamera.steer`, 초원 `beforeStep`).
- 쌓인 시점 회전은 `read()`가 읽으면서 비운다. 그래서 플레이 중 프레임마다 한 번만 부른다 (조이스틱도 그때 그린다).

## 포인터 잠금과 지우기

- 플레이를 시작하면(`playing`) 잠그고, 잠갔던 것이 풀리면 멈춘다. 주 입력이 정밀한 포인터(`(pointer: fine)`)일 때만 잠근다: 휴대폰에서 잠기면 터치 좌표가 고정되어 조이스틱이 움직이지 않을 수 있다. 잠금이 거부되어도(Esc 직후 등) 왼쪽 단추 끌기로 계속 돌릴 수 있다.
- 편집기가 열린 동안(`lib/editable`의 `isEditorOpen`)은 잠그지 않는다. 열 때 잠겨 있으면 멈추지 않고 잠금만 풀고, 닫을 때 플레이 중이면 다시 잠근다. 그동안 시점은 왼쪽 단추 끌기로 돌린다 ([tools/editor.md](../tools/editor.md)).
- `Input.clear()`는 키를 지우고 듣는 모듈에 알려 시점 누적·터치 추적도 지운다. 실행 틀이 `playing`·`paused`로 갈 때, `createDomInput`이 창 포커스를 잃을 때(`blur`) 부른다.
- 플레이가 아니면 조이스틱을 숨기고 잠금을 푼다. 실패 안내(`ui/notice.ts`)도 일시 정지 버튼과 조이스틱을 숨긴다.

## 화면과 CSS

- 조작 안내(`#screen-controls`)는 `.controls-pointer`(WASD·마우스·Esc)와 `.controls-touch`(왼쪽·오른쪽 끌기·Ⅱ) 두 묶음이고 `(pointer: coarse)`로 하나만 보인다. E·Q·Shift는 안내에 없다.
- 시작·멈춤 글은 `WALK_SCREEN_TEXT` (`ready`: "걸어 보세요"/"시작하기", `paused`: "일시 정지"/"계속하기", `over`: "다시 하기"). 다른 글을 쓰려면 `new PlayScreen(session, text)`.
- 캔버스 `#game`은 `touch-action: none`, `body`는 `overscroll-behavior: none`. 일시 정지 버튼은 `env(safe-area-inset-*)`만큼 안쪽에 둔다 (뷰포트 메타 `viewport-fit=cover`).
- 조이스틱 원 지름(CSS 112px)은 `JOYSTICK_RADIUS`의 두 배와 맞춰 둔다.
- 메인 페이지(`.is-home`)에서는 `#game`, `#screen`, `#pause-button`을 숨긴다.

## 절차: 다른 조작을 더할 때

1. 읽기(입력 → 한 프레임 값)를 DOM 없는 클래스로 만들고 `input.listen`으로 포인터·터치를 받는다 (`walkFly.ts`처럼). `layers.test.ts`의 상태 파일 목록에 더할지 본다.
2. DOM이 필요한 부분(잠금, 그리기)은 모듈 클래스로 감싸고 `dispose`를 둔다. 콘텐츠가 `ctx.own(new …(ctx))`로 만든다.
3. 놀이 상태 바뀜은 `ctx.session.subscribe`로 받는다. 입력 지우기는 실행 틀이 먼저 한다.

## 함정·한계

- 터치는 Pointer Events가 아니라 Touch Events(`passive: false`, `touchstart`·`touchmove`에서 `preventDefault`)로 받는다. Pointer Events와 `setPointerCapture`로는 실제 휴대폰 세로 화면에서 조이스틱이 나타나기만 하고 움직이지 않았다 (원인 미확인). 터치 대상은 처음 누른 요소로 고정되어 캡처가 필요 없다.
- 키는 `window`에서 받으므로 캔버스에 보낸 `KeyboardEvent`도 버블링으로 들어온다 (`{ bubbles: true }`). 시험할 때 쓴다.
- 브라우저 창이 가려져 있으면 프레임이 돌지 않고, 다시 보일 때 일시 정지되어 있다.
- 실제 휴대폰에서의 조작감, iOS Safari의 주소창·노치·가로 화면은 확인하지 않았다. 렌더러 설정(devicePixelRatio 최대 2)은 모바일용으로 따로 낮추지 않았다.

## 확인

- 단위 테스트(DOM 없음): `src/runtime/controls/walkFly.test.ts`(키·마우스·터치를 섞은 난수 입력의 `Controls`·조이스틱, 왼쪽·오른쪽 터치, 지우기), `loop.test.ts`, `session.test.ts`.
- 브라우저: 모바일 뷰포트로 열고 터치를 보낸다 (Playwright는 CDP `Input.dispatchTouchEvent`, 손으로는 `new Touch(...)`로 만든 `TouchEvent`). `window.__content.camera`와 `#joystick`의 `transform` 변화를 본다. 방법은 [rendering.md](rendering.md) "브라우저로 확인하는 방법".
