# 입력과 조작 분석

키보드·마우스·터치 입력, 걷기·나는 조작 모듈, 시작·일시 정지의 구조다.

- **규칙:** 없음
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** 커밋 `cc0d160` (2026-11-21, 전체 문서 재검토). 원시 입력과 조작 모듈 나누기는 2026-12-10 (`bad8369` 위, [plans/contentRuntime.md](../plans/contentRuntime.md) 단계 2)

## 구조

| 파일 | 역할 |
|---|---|
| [`src/runtime/input.ts`](../../src/runtime/input.ts) | 원시 입력 `Input`: 누른 키(`isDown`), 포인터 이동·터치를 받는 모듈에 나눠 주기(`listen`), 지우기(`clear`). 조작 방식은 모른다. DOM 없이 만들 수 있고, 브라우저 이벤트는 `createDomInput(canvas)`가 잇는다 (방향키 스크롤 막기, 창 포커스를 잃으면 지우기, 터치 `preventDefault`) |
| [`src/runtime/controls/walkFly.ts`](../../src/runtime/controls/walkFly.ts) | 걷기·나는 조작의 읽기(`WalkFlyReader`, DOM 없음): 키·조이스틱·시점을 `Controls`로. 조이스틱 상수 |
| [`src/runtime/controls/walkFlyControls.ts`](../../src/runtime/controls/walkFlyControls.ts) | 걷기·나는 조작 모듈(`WalkFlyControls`): 읽기 + 포인터 잠금 + 조이스틱 그리기(`#joystick`). 콘텐츠가 `create`에서 만든다 |
| [`src/runtime/ui/playScreen.ts`](../../src/runtime/ui/playScreen.ts) | 시작·멈춤 화면 모듈(`PlayScreen`): 카드 글과 단추, 일시 정지 버튼, Esc |
| [`src/runtime/app.ts`](../../src/runtime/app.ts), [`src/runtime/session.ts`](../../src/runtime/session.ts) | 실행 틀: 놀이 상태(`ready`·`playing`·`paused`·`over`), 시작·멈춤 때 입력 지우기, 탭이 가려지면 멈춤 |
| [`src/content/meadow/index.ts`](../../src/content/meadow/index.ts) (씬마다) | `beforeStep`에서 `controls.read()`로 시점을 돌리고 카메라 기준 이동 방향을 정한다 |
| [`index.html`](../../index.html), [`src/style.css`](../../src/style.css) | 조작 안내, 버튼과 조이스틱 요소, 터치 관련 CSS |

## 입력별 동작

| 입력 | 처리 |
|---|---|
| WASD, 방향키 | `Input.isDown`. 앞뒤와 좌우가 각각 -1~1. 방향키는 페이지 스크롤을 막으려고 기본 동작을 취소한다 |
| E·Q, Shift | `Controls.rise`(E +1, Q -1)와 `Controls.fast`(Shift). 나는 카메라(`lib/camera/flyCamera.ts`, 구체 들판·Sponza)만 쓰고 다른 씬은 무시한다 (2026-12-05). 터치에는 아직 없다 |
| 마우스 | 포인터 잠금 중이거나 왼쪽 버튼을 누른 채 움직이면 `lookX/Y`에 쌓는다 |
| 터치, 캔버스 왼쪽 절반 (개발 편집기를 열면 캔버스가 화면 왼쪽 칸만 차지하므로 화면이 아니라 캔버스 기준, 2026-11-29) | 누른 자리가 원점인 가상 조이스틱. 반지름 `JOYSTICK_RADIUS`(56px), 데드존 12%. `moveAxis`가 길이 1 이하의 아날로그 값을 준다 |
| 터치, 화면 오른쪽 절반 | 드래그 이동량에 `TOUCH_LOOK_SCALE`(2)를 곱해 `lookX/Y`에 쌓는다 |
| Esc, 포인터 잠금 해제, 탭 전환 | 일시 정지. Esc는 화면 모듈, 잠금 해제는 조작 모듈, 탭 전환은 실행 틀이 맡는다 |
| 일시 정지 버튼 | 일시 정지 (화면 모듈). `(pointer: coarse)`일 때만 보인다 |

- 터치는 캔버스의 Touch Events(`touchstart`·`touchmove`·`touchend`·`touchcancel`, `passive: false`)로 받는다. `touchstart`와 `touchmove`에서 `preventDefault`해 스크롤, 확대, 호환용 마우스 이벤트를 막는다. 터치 대상은 처음 누른 요소로 고정되므로 포인터 캡처가 필요 없다.
- 처음에는 Pointer Events와 `setPointerCapture`를 썼지만, 실제 휴대폰 세로 화면에서 조이스틱이 나타나기만 하고 움직이지 않아 2026-11-17에 바꿨다. 원인은 기기에서 확인하지 못했다.
- 조이스틱과 시점 드래그는 각각 손가락 하나씩 `Touch.identifier`로 추적하므로 동시에 쓸 수 있다.
- `WalkFlyReader.read`(옮기기 전 `App.readControls`)가 키 입력과 `moveAxis`를 더하고, 씬의 `beforeStep`(옮기기 전 `applyControls`)이 카메라 기준 방향으로 바꾼 뒤 길이가 1을 넘으면 정규화한다. 플레이어는 길이 1 이하의 방향을 그대로 가속에 쓴다.
- 포인터 잠금은 주 입력이 정밀한 포인터(`(pointer: fine)`)일 때만 요청한다. 휴대폰에서 잠금이 걸리면 터치 좌표가 고정되어 조이스틱이 움직이지 않을 수 있기 때문이다.
- 편집기가 열린 동안(`lib/editable`의 `isEditorOpen`)은 잠그지 않는다. 열 때 잠겨 있으면 멈추지 않고 잠금만 풀고(`WalkFlyControls.releasePointer`), 닫을 때 플레이 중이면 다시 잠근다. 그동안 시점은 왼쪽 버튼 끌기로 돌린다 (2026-12-04 사용자 요청, [tuningEditor/objects.md](tuningEditor/objects.md)의 "나눈 화면").
- `Input.clear()`는 키를 지우고 듣는 모듈에 알려 시점 누적·터치 추적도 지운다. 실행 틀이 시작·일시 정지 때, `createDomInput`이 창 포커스를 잃을 때 부른다.
- 조이스틱은 조작 모듈이 플레이 중 프레임마다 `read()`에서 그리고, 플레이가 아니면 숨긴다. CSS의 원 크기는 `JOYSTICK_RADIUS`와 맞춰 둔다.

## 화면과 CSS

- 조작 안내는 `.controls-pointer`와 `.controls-touch` 두 묶음이 있고, `(pointer: coarse)` 미디어 쿼리로 하나만 보인다.
- 캔버스는 `touch-action: none`이라 드래그가 스크롤·확대로 처리되지 않는다. `body`는 `overscroll-behavior: none`이다.
- 일시 정지 버튼은 `env(safe-area-inset-*)`만큼 안쪽에 둔다. 뷰포트 메타에 `viewport-fit=cover`가 있다.

## 확인 방법

- 단위 테스트(DOM 없음): `src/runtime/controls/walkFly.test.ts`. 옮기기 전 `Input`·`App.readControls`를 옮겨 적은 것과 새 모듈에 같은 난수 입력을 넣어 `Controls`·조이스틱이 같은지 견주고, 왼쪽·오른쪽 터치와 지우기를 본다.
- 브라우저: 개발 서버에서 모바일 뷰포트로 열고 터치를 보낸다 (Playwright는 CDP `Input.dispatchTouchEvent`, 손으로는 캔버스에 `new Touch(...)`로 만든 `TouchEvent`). `window.__content.camera`·`world.player.position` 변화와 `#joystick`의 `transform`을 본다. 브라우저 창이 가려져 있으면 프레임이 돌지 않고, 창이 다시 보일 때 일시 정지된다.

## 확인하지 않은 것

- 실제 휴대폰에서의 조작감과 성능. Touch Events로 바꾼 뒤의 동작도 기기에서는 아직 확인하지 않았다. 렌더러 설정(그림자 2048px, devicePixelRatio 최대 2)은 모바일용으로 따로 낮추지 않았다
- iOS Safari의 주소창, 노치 영역, 가로 화면
