# 배치 조정 앱 분석

> 기준 커밋: `main` `3db11d6` 위의 `feature/layout-app-views` (2026-12-09)

정적인 오브젝트의 배치(자리·돌림·크기)와 메인 카메라 구도를 콘텐츠 화면과 따로 된 앱 창에서 바꾸는 개발 도구다. 값은 콘텐츠의 배치 파일(`layout.json`)에 저절로 저장된다.

- **계획:** [plans/objectLayout.md](../plans/objectLayout.md) 5장 (결정 L3·L7·L8, 남은 단계 7)
- **함께 쓰는 곳:** 배치 데이터·스폰 구조 [sceneObjects.md](sceneObjects.md), 편집기 오브젝트 모드 [tuningEditor/objects.md](tuningEditor/objects.md), 메인 페이지 [home.md](home.md)
- **규칙:** [rules/world.md](../rules/world.md)의 "구조" (가져오기 규칙)

## 쓰는 법

```powershell
npm run layout -- --topic desk-props   # 원래 폴더: feature/desk-props 워크트리를 만들거나 찾아 그 서버로 (저장됨)
npm run layout                         # 작업 워크트리 안: 미리 보기 자리(25180)로 / 원래 폴더: 보기 전용(25173)
```

- 콘텐츠 이름을 앞에 줄 수 있다 (`npm run layout -- home`, 지금은 `home`만). `--no-open`이면 주소만 알린다.
- 주소창 없는 앱 창(Edge, 없으면 Chrome의 `--app`)으로 연다. 둘 다 없으면 기본 브라우저. 앱 창은 저장소 밖 `~/.gameblog/layout-app` 프로필이라 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.
- 서버는 `npm run edit`과 같은 실행기(`tools/dev/edit.mjs`의 `editTask`)가 띄우고 Ctrl+C로 끈다. 서버가 이미 떠 있으면 그대로 쓴다.
- 왼쪽 위는 작업 화면, 왼쪽 아래는 비율 띠, 오른쪽은 편집기 오브젝트 모드 패널 그대로다 (목록, 화면에서 고르기, `W`·`E`·`R` 손잡이, `Shift` 맞춤, 자유 카메라, `F`, 실행 취소). 셰이더 탭의 "카메라 구도" 페이지로 메인 카메라 값도 바꾼다.
- **화면 배치 (2026-12-09 사용자 결정 "큰 작업 화면 + 아래 띠"):**
  - 작업 화면: 고르기·손잡이·자유 카메라가 여기서만 된다. 카메라는 편집기 자유 카메라 > 평면도 > 콘텐츠 구도 차례다. 자유 카메라는 지금 보는 자리에서 시작한다.
  - 비율 띠(높이 30%, 최소 150px): 16:9 가로·폰 9:19.5·태블릿 4:3의 콘텐츠 카메라 구도를 같은 높이로 나란히 그린다 (`frames.ts`의 `RATIOS`·`stripCells`). 같은 구도 규칙을 비율마다 다시 맞추므로 카메라 구도 값을 바꾸면 셋이 함께 바뀐다. 손에 든 카메라의 흔들림·확대(overscan)는 넣지 않는다.
  - 왼쪽 위 단추: **평면도**(놓이는 판을 법선 쪽에서 내려다봄, 등록부의 `plan()`), **안내선**(삼분할 점선·짧은 변 5% 안전 여백·가운데 ✕, 작업 화면은 콘텐츠 구도일 때만), **실제 보기**(콘텐츠 화면을 옆 창으로 열고 저장할 때마다 다시 불러옴, 편집기 `onSaved`). 앱에서는 편집기 설정 단추(⚙)를 숨긴다.
- **자동 저장:** 값이 바뀌고 0.5초 더 바뀌지 않으면 저장 단추와 같이 저장한다 (`installEditor(id, { autoSave: 500 })`, 패널의 `scheduleAutoSave`). A/B 비교 중에는 하지 않는다. 저장된 배치는 콘텐츠 화면을 다시 열면 보인다.
- **보기 전용:** 원래 폴더(main) 서버면 `/__tuning/info`의 `readOnly`가 참이고, 화면 위에 붉은 표시를 띄운다 (저장은 서버가 M9로 거절).

## 한눈에

| 조각 | 하는 일 | 파일 |
|---|---|---|
| 입구 | 개발 서버 전용 두 번째 페이지. 빌드 입구는 `index.html`뿐이라 배포에 들지 않는다 | `layout.html` |
| 시작 | 콘텐츠 등록부를 불러 장면을 만들고, 주소에 `edit`·`mode=objects`를 넣어 편집기를 연다 | `src/layout/main.ts` |
| 콘텐츠 목록 | 이름 → 등록부 `objects.ts` 불러오기 | `src/layout/contents.ts` |
| 그리기 | 작업 화면·비율 띠 렌더러, 안내선 겹판, 평면도, 편집 장면 올리기 (`defineEditScene`) | `src/layout/graphics/layoutView.ts` |
| 틀 계산 | 비율 틀 놓기, 안내선, 클립 → 틀 픽셀, 평면도 카메라 (three.js 없음) | `src/layout/frames.ts` (+ `frames.test.ts`) |
| 실행기 | 서버 띄우기·앱 창 열기 (`appBrowser`, `appArgs`, `appProfile`) | `tools/dev/layout.mjs` (+ `layout.test.mjs`) |
| 등록부 (메인 페이지) | 가벼운 장면: 같은 책상 장면을 단색 툰·외곽선으로 칠함, 구도, 튜닝 따라가기 | `src/home/handheld/graphics/objects.ts` |
| 책상 장면 | 게임기·나무 책상·소품·시계와 편집 대상, 구도용 윤곽. 게임기 보기와 앱이 함께 쓴다 | `src/home/handheld/graphics/deskScene.ts` |

## 등록부 (`objects.ts`)

콘텐츠마다 하나. 앱은 콘텐츠 중 이 파일만 가져온다 (결정 L7, `src/layers.test.ts`). 내는 것:

| 이름 | 할 일 |
|---|---|
| `LAYOUT_CONTENT` | 튜닝·편집 장면 id (메인 페이지 `home`). 등록부가 튜닝 파일을 가져오면 튜닝이 등록된다 |
| `LAYOUT_LABEL` | 창 제목·표시에 쓸 이름 |
| `createLayoutScene()` | `LayoutSceneView`: `root`(장면에 넣을 것), `editables`, `frame(aspect)`(콘텐츠 카메라 자리·겨누는 곳·세로 시야각°), `focus()`(안내선 가운데 ✕ 자리, 메인 페이지는 액정 가운데), `plan()`(평면도: 판 가운데·법선·위쪽·반지름), `resize(w, h)`(그리기 버퍼 크기), `follow(redraw, reframe)`(튜닝 바뀜에 옮기기), `dispose()` |

- **가벼운 그리기 (2026-12-09 사용자 결정 "단색 툰"):** 빛·그림자·후처리·텍스처 없이 `MeshToonMaterial` 단색과 공용 외곽선(`createOutlineMaterial`, 뒷면 껍데기)으로 그린다. 소품은 색이 서로 다르고(잡지 주황, 키보드 파랑, 디스크 초록, 이어폰 보라) 게임기·시계는 회색, 책상은 옅은 베이지다. 재질 슬롯을 바꿔도 이 그림에는 보이지 않는다. 디스크 무더기를 다시 쌓거나 이어폰 모델이 늦게 오면 새 메시를 다시 칠한다.
- 장면 만들기는 게임기 보기와 같은 함수(`createDeskScene`)라 자리·모양이 같다. 액정·제목 그림은 빈 캔버스다.

## 지킬 것

- 앱(`src/layout/`)은 `lib/`, 편집기, 콘텐츠 등록부(`…/objects.ts`)만 가져오고, 아무도 앱을 가져오지 않는다. 편집기를 가져오는 곳은 `main.ts`와 `layout/main.ts`뿐이다. three.js는 `src/layout/graphics/`에서만.
- 배치 앱은 개발 서버 전용이다. 저장 경로(`tools/tuning/save.mjs`)는 편집기와 같다.
- 편집기 오브젝트 탭과 기능이 겹친다: 단계 7(결정 L8)에서 편집기 쪽 배치 기능을 지운다.

## 새 콘텐츠를 붙이는 절차

1. 그 콘텐츠가 배치 파일·공용 구조로 옮겨져 있어야 한다 ([sceneObjects.md](sceneObjects.md)의 "새 콘텐츠를 붙이는 절차").
2. 장면 만들기를 보기 코드에서 떼어 보기와 등록부가 함께 쓰게 한다 (메인 페이지 `deskScene.ts`).
3. 콘텐츠의 `graphics/objects.ts`에 위 표의 셋을 둔다.
4. `src/layout/contents.ts`의 `LAYOUT_CONTENTS`에 이름을, `main.ts`의 `REAL_VIEWS`에 실제 보기 주소를 더한다. `layers.test.ts`의 규칙이 그 파일을 받는지 본다 (미니 게임은 `main.ts`만 가져오는 규칙도 고친다).

## 테스트

- `src/layout/frames.test.ts`: 비율 틀 놓기(같은 높이·가운데·넘치지 않음), 안내선, 클립 → 픽셀, 평면도 거리.
- `tools/dev/layout.test.mjs`: 주소, Edge → Chrome 고르기, 앱 창 인자·프로필.
- `tools/tuning/save.test.mjs`: info의 `readOnly`.
- `src/layers.test.ts`: 앱 가져오기 규칙.
- 브라우저 확인 (2026-12-09): `layout.html?content=home`이 단색 툰으로 열리고, 잡지 x를 바꾸면 0.5초 뒤 `layout.json`에만 저장되며 메인 페이지에 같은 자리로 보였다. 단계 6 뒤 같은 날: 비율 띠 셋이 함께 그려지고, 평면도에서 잡지를 옮기면 띠·저장이 따라왔다. 앱 창(Edge `--app`)과 실제 보기 팝업 창은 확인하지 않았다 (미리 보기 브라우저는 팝업을 같은 탭으로 연다).
