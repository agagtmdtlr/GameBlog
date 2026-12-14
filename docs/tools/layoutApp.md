# 배치 조정 앱

정적인 오브젝트의 배치(자리·돌림·크기)와 메인 카메라 자리를 콘텐츠 화면과 따로 된 앱 창에서 바꾸고, 콘텐츠의 배치 파일(`layout.json`)에 저절로 저장하는 개발 도구를 다룬다.

- **기준:** main `344cfeb` (2026-12-12, 카메라 개체)
- **규칙:** [rules.md](../rules.md)의 "구조"(가져오기 규칙)

배치 파일과 스폰 구조는 [sceneObjects.md](../lib/sceneObjects.md), 패널(오브젝트 모드)은 [editor/objects.md](editor/objects.md), 메인 페이지 카메라는 [home.md](../content/home.md)에 있다.

## 쓰는 법

```powershell
npm run edit -- --layout                        # 원래 폴더: 원래 폴더 서버(25173)로, 저장 뒤 패널의 main에 반영 / 작업 워크트리 안: 미리 보기 자리(25180)로
npm run edit -- home --layout --topic desk      # 원래 폴더: feature/desk 워크트리를 만들거나 찾아 그 서버로 (코드도 고칠 때)
```

- 셰이더 편집기와 같은 명령 `npm run edit`에 `--layout`을 붙이거나, 이름 없이 돌린 번호 메뉴에서 "배치 앱" 줄을 고른다 (2026-12-14 사용자 요청 "하나로 합쳐줘"로 `npm run layout`을 없앰). 콘텐츠 이름은 지금 `home`뿐이다. `--layout`에 다른 이름을 주면 열 수 있는 이름을 알리고 멈춘다 ([environments.md](../dev/environments.md) "고르기 메뉴"). `--no-open`은 주소만 알린다.
- 서버는 `tools/dev/edit.mjs`의 `editTask`가 띄우고 Ctrl+C로 끈다 ([editor.md](editor.md) "실행하기"). 이미 떠 있으면 그대로 쓰고, 띄우기 전에 최신 main을 받는다.
- 주소는 `layout.html?content=<이름>`. 주소창 없는 앱 창(Edge, 없으면 Chrome의 `--app`)으로 열고, 둘 다 없으면 기본 브라우저다. 앱 창은 저장소 밖 `~/.gameblog/layout-app` 프로필이라 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.

**화면**

- **작업 화면 (왼쪽 위):** 고르기·손잡이·자유 카메라가 여기서만 된다. 카메라는 편집기 자유 카메라 > 평면도 > 콘텐츠 카메라 차례다.
- **비율 띠 (왼쪽 아래, 높이 30%, 최소 150px):** PC 화면 비율 4:3(메인 페이지 틀)·16:9·16:10에서 콘텐츠 카메라가 보이는 모습을 같은 높이로 나란히 그린다 (`frames.ts`의 `RATIOS`·`stripCells`). 카메라 자리는 하나이고 비율만 다르다. 휴대폰 비율은 PC 전용으로 바꾸며 뺐다 (2026-12-12). 손에 든 카메라의 흔들림·확대는 넣지 않는다.
- **패널 (오른쪽):** 편집기 오브젝트 모드 그대로다 (목록, 화면에서 고르기, `W`·`E`·`R`, `Shift` 맞춤, 자유 카메라, `F`, 실행 취소). 카메라는 목록의 "카메라" 무리(아래 "카메라 개체")로 끌어 바꾸고, 숫자로는 셰이더 탭의 "메인 카메라" 페이지(시야각·자리·겨누는 곳)에서 바꾼다. 편집기 ⚙는 숨긴다.
- **단추 (작업 화면 왼쪽 위):** **평면도**(놓이는 판을 법선 쪽에서 내려다봄, 등록부의 `plan()`. 켤 때 카메라 개체까지 들어오게 물러나고 그때의 시야각으로 고정한다), **안내선**(삼분할 점선·짧은 변 5% 안전 여백·가운데 ✕, 작업 화면은 콘텐츠 카메라일 때만), **지금 시점을 카메라로**(자유 카메라 시점을 콘텐츠 카메라 값으로 넣음, 등록부의 `setCamera`. 겨누는 곳은 시선 위에서 모니터 화면 가운데에 가장 가까운 점. 자유 카메라가 아니면 단추 글로 알리고 넣지 않음), **실제 보기**(콘텐츠 화면을 옆 창으로 열고 저장할 때마다 다시 불러옴, 편집기 `onSaved`), **셰이더 편집기로**(같은 창에서 이 콘텐츠의 셰이더 편집기 `?edit`로 넘어감. 기다리던 자동 저장을 먼저 한다. 편집기 바닥의 **배치 앱으로**가 반대 방향, [editor.md](editor.md) "편의 기능").
- **자동 저장:** 값이 바뀌고 0.5초 더 바뀌지 않으면 저장한다 (`installEditor(id, { autoSave: 500, placement: true })`). A/B 비교 중에는 하지 않는다. 패널 바닥의 저장 단추는 숨기고 그 자리에 마지막 저장 시각(`09:51:03 저장됨`)을 보인다 (2026-12-12 사용자 요청, 늘 꺼져 보이는 단추가 헷갈려서). 저장이 실패하면 `저장 안 됨`과 **다시 저장** 단추가 나온다 (`panel.ts`의 `autoSaveNote`).
- **반영:** 원래 폴더(main) 서버면 다 놓은 뒤 패널 바닥의 **main에 반영**으로 `layout.json`만 main에 넣는다 ([editor.md](editor.md) "반영", [workflow.md](../dev/workflow.md) M22). 작업 워크트리 서버면 커밋 뒤 `task:enqueue`다.

## 카메라 개체

메인 카메라를 장면 안의 개체로 그려 소품처럼 고르고 끈다 (2026-12-12 사용자 요청: 카메라 구도가 셰이더 탭 숫자 칸에만 있어 배치 화면에서 조정이 안 된다고 느낌).

- **모습:** 콘텐츠 카메라 자리에 진회색 카메라 몸체(상자·렌즈·뷰파인더), 겨누는 곳까지 4:3 시야 절두체 선(먼 틀 위에 위쪽을 알리는 세모), 겨누는 곳의 빨간 팔면체 (`graphics/cameraRig.ts`). 작업 화면이 평면도나 자유 카메라일 때만 그린다. 콘텐츠 구도·비율 띠는 그 카메라로 보는 화면이라 그리지 않고, 실제 화면·배포본에는 없다.
- **고르기:** 목록의 "카메라" 무리에 **메인 카메라**(몸체)와 **겨누는 곳**이 있다. 화면에서 눌러도 골라진다 (픽셀 고르기 뿌리에 카메라 개체를 더함). 콘텐츠 구도에서 고르면 손잡이가 없고, 끌면 상태 줄이 평면도나 자유 카메라(`F`)로 보라고 알린다 (그 카메라로 보며 끌면 화면이 함께 움직여 엉킨다).
- **조작:** 편집기의 카메라 개체 손잡이 ([editor/objects.md](editor/objects.md) "카메라 개체 바꾸기"). 축은 책상 판의 x(빨강)·y(초록)·법선(파랑)이다. 몸체 `W`는 겨누는 곳과 함께 옮기고(방향 그대로), 겨누는 곳 `W`는 그것만 옮겨 카메라가 제자리에서 그곳을 본다. `E`는 몸체만, `R`은 시야각.
- **값:** 등록부 `setFrame`이 바뀐 값만 튜닝 `camera` 페이지에 넣는다 → 비율 띠와 작업 화면이 바로 따라가고 0.5초 뒤 `layout.json`의 `camera`에 저장된다. 실행 취소는 끌기 한 번이 한 묶음이다.

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `layout.html` | 개발 서버 전용 두 번째 입구. 빌드 입구는 `index.html`뿐이라 배포에 들지 않는다 |
| `src/layout/main.ts` | 등록부를 불러 장면을 만들고, 주소에 `edit`·`mode=objects`를 넣어 편집기를 연다. 단추 줄, 실제 보기 주소(`REAL_VIEWS`) |
| `src/layout/contents.ts` | 이름 → 등록부 `objects.ts` 불러오기 (`LAYOUT_CONTENTS`) |
| `src/layout/graphics/layoutView.ts` | 작업 화면·비율 띠 렌더러(`WebGPURenderer`, 광선 고르기 `RayPicker`), 안내선 겹판, 평면도, 편집 장면 올리기, 카메라 개체의 편집 대상(`RIG_IDS`) |
| `src/layout/graphics/cameraRig.ts` | 카메라 개체 모양 (몸체·절두체·겨누는 곳)과 경계 상자 |
| `src/layout/frames.ts` | 비율 틀 놓기, 안내선, 클립 → 틀 픽셀, 평면도 카메라 (three.js 없음) |
| `src/layout/layout.css` | 화면 배치 |
| `tools/dev/layout.mjs` | 앱 창 열기(`openAppWindow`): 브라우저 고르기(`appBrowser`), 인자(`appArgs`), 프로필(`appProfile`). 실행은 `edit.mjs`가 한다 |
| `src/content/home/handheld/graphics/objects.ts` | 메인 페이지 등록부: 가벼운 장면, 구도, 튜닝 따라가기. `ready()`가 재질을 TSL판으로 정한다 |
| `src/content/home/handheld/graphics/deskScene.ts` | 책상 장면 (게임기 보기와 앱이 함께 쓴다) |

**등록부 (`objects.ts`):** 콘텐츠마다 하나, 앱은 콘텐츠 중 이 파일만 가져온다 (L7). `LAYOUT_CONTENT`(튜닝·편집 장면 id), `LAYOUT_LABEL`(창 제목), `createLayoutScene()`(장면 `LayoutSceneView`: 뿌리, 편집 대상, 콘텐츠 카메라 `frame()`, 값 넣기 `setFrame`·`setCamera`, 숫자 페이지 `cameraPage`, 안내선 ✕ 자리 `focus()`, 평면도 `plan()`, `resize`, `follow`, `dispose`)을 낸다.

**가벼운 그리기:** 빛·그림자·후처리·텍스처 없이 `MeshToonMaterial` 단색과 공용 외곽선으로 그린다. 소품은 색을 서로 달리하고, 게임기·시계 같은 기준 모양은 회색, 책상은 옅은 베이지다. 재질 슬롯을 바꿔도 이 그림에는 보이지 않는다. `userData.layoutHidden`인 효과 메시(머그 김)는 칠하지 않고 숨긴다. 장면은 게임기 보기와 같은 함수(`createDeskScene`)라 자리·모양이 같다.

테스트: `src/layout/frames.test.ts`, `src/lib/editable/rig.test.ts`(카메라 개체 끌기 계산), `tools/dev/layout.test.mjs`·`menu.test.mjs`, `tools/tuning/save.test.mjs`(`publish`)·`publish.test.mjs`, `src/layers.test.ts`, `sceneObjects.test.ts`·`handheld.test.ts`(앱 콘텐츠 목록, `placement` 페이지).

## 새 콘텐츠를 붙이는 절차

1. 그 콘텐츠를 배치 파일 구조로 옮긴다 ([sceneObjects.md](../lib/sceneObjects.md) "새 콘텐츠를 붙이는 절차").
2. 장면 만들기를 보기 코드에서 떼어 보기와 등록부가 함께 쓰게 한다 (메인 페이지 `deskScene.ts`).
3. 콘텐츠의 `graphics/objects.ts`에 위 셋을 둔다.
4. `lib/sceneObjects`의 `LAYOUT_APP_CONTENTS`와 `src/layout/contents.ts`의 `LAYOUT_CONTENTS`에 id를(타입이 둘을 같게 묶는다), `src/layout/main.ts`의 `REAL_VIEWS`에 실제 보기 주소를 더한다. 그때부터 실제 화면 편집기에서는 그 콘텐츠의 배치가 꺼진다 (L8). `layers.test.ts`가 그 파일을 받는지 본다.

## 함정·한계

- 앱(`src/layout/`)은 `lib/`, 편집기, 콘텐츠 등록부(`…/objects.ts`)만 가져오고 아무도 앱을 가져오지 않는다. three.js는 `src/layout/graphics/`에서만.
- 저장 경로는 편집기와 같아 이미 있는 `layout.json`만 고쳐 쓴다.
- 끄는 동안 `pointermove`마다 튜닝 값이 바뀌고 등록부의 `follow`가 그 자리에서(동기로) 돈다. 메인 페이지는 잡지·게임기·디스크를 옮기면 디스크 무더기를 다시 쌓으므로(`discPile.ts`의 `dropPile`) 그 계산이 한 번에 몇 ms를 넘으면 소품이 손보다 늦게 따라온다. 지금은 이길 수 없는 기울기를 도중에 버려 이벤트당 2ms 안팎이다 (전에는 11ms, 2026-12-12). 무거운 계산을 `follow`에 더하면 같은 끌기로 이벤트당 시간을 잰다 ([editor.md](editor.md) "함정·한계").
- 실제 보기는 `window.open` 팝업이다. 팝업을 같은 탭으로 여는 브라우저에서는 옆 창이 따로 뜨지 않는다.

## 결정

2026-12-09 사용자가 확정했다. 까닭: 개발 서버 띄우기 → 고치기 → 확인 → 저장이 번거롭고, 배치 조정의 목적은 셰이딩이 아니라 레이아웃·구도 관리다.

| 번호 | 결정 (날짜) |
|---|---|
| L1 | 공용 모듈은 `src/lib/sceneObjects/` (엔진 코어가 아니라 `lib/`: 엔진 없는 메인 페이지도 쓴다) (2026-12-09) |
| L2 | 배치 파일은 콘텐츠 폴더의 `layout.json` (2026-12-09) |
| L3 | 앱은 같은 저장소의 두 번째 입구(`layout.html`) + Edge `--app` 창. 필요해지면 Electron으로 감싼다 (2026-12-09) |
| L4 | 재질 값은 튜닝(`tuning.json`)에 남긴다. 배치 파일은 재질 슬롯 이름만 가리킨다 (2026-12-09) |
| L5 | 메인 카메라는 소품과 따로 선 자리(`layout.json`의 `camera`: `fovY`·`position`·`target`). 모니터를 기준으로 비율마다 맞추던 구도 규칙(2026-12-09)을 버림: 소품을 옮기면 샷이 바뀌고 값을 읽기 어려웠으며, 늘 4:3 틀이라 비율 맞춤이 할 일이 없었다 (2026-12-11 사용자 결정) |
| L6 | 엔진은 배치 구조를 모르고, 씬이 스폰 결과를 그리기 목록에 넣는다 (2026-12-09) |
| L7 | 앱은 콘텐츠 중 등록부 `objects.ts`만 가져온다. `layers.test.ts`로 강제 (2026-12-09) |
| L8 | 앱에 올라간 콘텐츠는 실제 화면 편집기에서 재질만 바꾼다. 앱에 없는 콘텐츠는 올리기 전까지 편집기에서 배치한다 (2026-12-09 사용자 결정 "앱에 있는 콘텐츠만 끄기") |

같은 날 사용자 결정: 앱 그리기는 단색 툰, 화면은 큰 작업 화면 + 아래 비율 띠.

## 남은 일

- 앱에 올라간 콘텐츠는 메인 페이지뿐이다. 다른 콘텐츠에 정적인 오브젝트 배치가 생기면 위 절차로 붙인다.
