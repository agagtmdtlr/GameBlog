# 편집기와 튜닝

개발 서버에서 콘텐츠의 보이는 값(셰이더 uniform과 그 값을 만드는 색·세기·크기)과 정적인 오브젝트의 자리·재질을 실시간으로 바꾸고 파일에 저장하는 편집기(`src/editor/`), 값을 모은 튜닝(`src/lib/tuning/`), 저장 경로(`tools/tuning/`)를 다룬다.

- **기준:** main `88aea2a` (2026-12-12, 픽셀 고르기)
- **규칙:** [rules.md](../rules.md)의 "구조"(가져오기 규칙), "공용 셰이더"(조절 값은 튜닝으로)

| 나눈 문서 | 담은 절 |
|---|---|
| 이 문서 | "실행하기", "편집기 쓰는 법", "반영", "편의 기능", 구조·파일, 함정, "결정" |
| [editor/tuning.md](editor/tuning.md) | "튜닝"(값 종류, 페이지, 값 객체), 콘텐츠가 값을 읽는 방식, 콘텐츠별 페이지, 저장 경로, 옮기는 절차 |
| [editor/objects.md](editor/objects.md) | 오브젝트 모드, "카메라 바꾸기", 기준 자리·재질 바꾸기, 편집 대상 등록부(`lib/editable`), 붙이는 절차, 나눈 화면 |

배치와 메인 카메라는 배치 앱 [layoutApp.md](layoutApp.md), 배치 파일은 [sceneObjects.md](../lib/sceneObjects.md).

## 한눈에

- 콘텐츠 폴더의 `tuning.ts`(스키마)와 `tuning.json`(값, 커밋한다)을 `defineTuning`이 살아 있는 값 객체로 만든다. 콘텐츠는 그 값을 uniform·게터·`onChange`로 읽고, 편집기는 등록부에서 찾아 값을 쓰고 `POST /__tuning/save`로 파일에 저장한다.
- 편집기는 개발 서버에만 붙는다 (D2). `main.ts`의 `installEditor`가 `import.meta.env.DEV`일 때만 `import('./editor')`를 부르므로 배포 번들에 편집기 코드(입구·CSS·패널·lil-gui)가 들지 않고, 저장 경로도 `apply: 'serve'`다. 배포 사이트의 튜닝은 JSON 값 그대로다.
- 편집기는 콘텐츠를 모르고 등록부 둘만 본다: 튜닝(`findTuning`)과 편집 장면(`lib/editable`의 `findEditScene`). 콘텐츠 id는 주소의 `?content=`, 메인 페이지는 `home`이다.
- 튜닝하는 것은 보이는 모습을 정하는 값이다 (D1). 게임 규칙 수치와 시뮬레이션·규칙이 정하는 배치는 넣지 않고, 정적인 오브젝트의 기준 자리·회전·크기와 재질은 넣는다 (C2).

## 실행하기

값만 고칠 때는 원래 폴더(main) 서버(25173)에서 열어 저장하고 **main에 반영**한다 ([workflow.md](../dev/workflow.md) M22, 아래 "반영"). 코드도 같이 고칠 때만 작업 워크트리의 서버로 연다. 포트와 고르기 메뉴는 [environments.md](../dev/environments.md).

```powershell
npm run edit                                 # 번호 메뉴로 콘텐츠를 고른다. 원래 폴더면 원래 폴더 서버로
npm run edit -- meadow --topic meadow-grass  # 원래 폴더: feature/meadow-grass 워크트리를 만들거나 찾아 그 서버로 (코드도 고칠 때)
npm run edit -- meadow                       # 작업 워크트리 안: 미리 보기 자리(25180)를 받아 그 서버로
```

- `tools/dev/edit.mjs`. 콘텐츠 이름은 `contents.json`의 `open.content`와 `home`. 안 주면 터미널에서는 번호 메뉴(`menu.mjs`), 아니면 메인 페이지다.
- 서버가 이미 떠 있으면 주소만 연다. `--no-open`은 주소만 찍는다. 원래 폴더면 main을 origin/main으로 빨리 감고, 작업 워크트리면 최신 main을 받는다. 미리 보기 자리를 다른 브랜치가 쓰면 알리고 멈춘다. 이 명령이 띄운 서버는 Ctrl+C로 끄고 자리도 돌려준다.
- 손으로 열 때는 작업 워크트리에서 `npm run task:preview` 뒤 앱은 `preview_start {name: "preview"}`, 그 주소에 아래를 붙인다.

| 콘텐츠 | 주소 |
|---|---|
| 바람 부는 초원 / 구체 들판 / 홀로그램 들판 / Sponza | `/?content=meadow&edit`, `spheres`, `holo`, `sponza` |
| 메인 페이지 (게임기 보기) | `/?edit` |

- 콘텐츠 위쪽 가운데의 설정 버튼(⚙), `&edit`, `` ` `` 키(숫자 1 왼쪽)로 열고 닫는다 (D3). 메인 페이지의 ⚙는 게임기 보기가 떠 있을 때만, 튜닝이 없는 콘텐츠에서는 숨는다. ⚙는 그림만 있다 (글자를 줄이는 컨셉의 예외).
- 주소 상태 `&shader=<페이지 id>`, `&mode=objects`, `&object=<id>`는 저절로 붙어 다시 불러와도 그 자리로 열린다.
- 편집기 입구는 콘텐츠를 연 뒤, 패널(`panel.ts`와 lil-gui)은 처음 열 때 내려받는다.

## 편집기 쓰는 법

1. 왼쪽은 콘텐츠가 그대로 돌고 조작된다. 패널 맨 위 탭으로 **셰이더**와 **오브젝트**([editor/objects.md](editor/objects.md))를 오간다.
2. 셰이더 탭: ◀ ▶(패널에 포커스가 있으면 `[` `]`, `PageUp`·`PageDown`)로 넘기고 바로 가기 목록(▾)으로 건너뛴다. 쓰이지 않는 페이지는 `(꺼짐)`. 경계를 끌어 패널 폭을 바꾼다 (이 브라우저에 기억).
3. `live` 값은 끄는 동안, `rebuild`·`reload`는 손을 뗄 때 들어간다. 저장된 값과 다르면 `•`. 값마다 ↺(저장된 값)·⌂(기본값), 바닥에 **되돌리기**(모든 페이지)·**기본값**(이 페이지).
4. **저장**은 모든 페이지를 `tuning.json`에 쓰고, 따로 두는 페이지가 바뀌었으면 그 파일(`layout.json`)도 쓴다. 다시 불러오지 않는다 (편집기가 쓴 지 2초 안의 변경은 HMR을 건너뛴다). `reload` 값을 바꿨으면 **다시 불러오기**가 나온다. 바닥에 저장 폴더가 보인다. 저장 단추는 저장된 값과 다른 값이 있어야 켜진다. 배치 앱(자동 저장)에서는 숨고 마지막 저장 시각을 보인다 ([layoutApp.md](layoutApp.md)).
5. 보이는 모습이 바뀌었으면 미리 보기를 다시 찍는다 ([home.md](../content/home.md) "미리 보기 최신화"). `contents.json`의 `updated`는 원래 폴더에서 반영하면 저절로 고쳐지고, 작업 워크트리에서는 커밋할 때 고친다 (D6).

## 반영

원래 폴더(main) 서버에서 열면 바닥에 반영 줄이 생긴다 (`/__tuning/info`의 `publish`, M22).

- **반영 안 한 값 파일 N개**: 원래 폴더에서 커밋 안 한 `tuning.json`·`layout.json` (`GET /__tuning/pending`). 저장할 때마다 다시 읽는다. 이름에 마우스를 올리면 파일이 보인다.
- **main에 반영** (`POST /__tuning/publish`, `tools/tuning/publish.mjs`): 저장 안 한 값이 있으면 먼저 저장하고 반영한다 (저장이 실패하면 멈춘다). 단추는 반영 안 한 파일이나 저장 안 한 값이 있으면 켜진다. 랜딩 잠금을 잡고 origin/main을 받아, 그 파일만 갈아 끼운 커밋(`Update <콘텐츠> values from the editor`)을 push한다. 콘텐츠 값이면 `contents.json`의 그 항목 `updated`도 같은 커밋에 고친다 (메인 페이지는 목록에 없어 고치지 않는다). 원래 폴더 main은 그 커밋으로 옮겨지고 파일은 깨끗해진다.
- **실패:** 랜딩 에이전트가 반영 중이면(423) 조금 뒤 다시 누른다. 편집기를 연 뒤 같은 파일이 다른 곳에서 바뀌었으면(409) 덮지 않는다: 값을 적어 두고 되돌리기 → 다시 불러오기로 새 값을 받아 다시 고친다. JSON이 깨졌으면(400) 반영하지 않는다.
- 반영 안 한 값이 남은 채 창을 닫으면 브라우저가 한 번 묻는다. 남은 값 파일은 `task:status`에 "편집기 반영 대기"로 보이고, 세션은 건드리지 않는다.
- 테스트·빌드는 돌리지 않는다 (값 파일만 바뀐다). 배포 워크플로가 전체 테스트를 돌고, 실패하면 사이트는 그대로이고 `task:status`·`task:start`가 알린다. 그래서 테스트는 값 숫자를 박아 두지 않고 꼴·범위만 본다.

**후처리 순서 페이지:** 체인이 있는 콘텐츠(초원, 홀로그램 들판, 메인 페이지)의 `post` 페이지는 목록 값 `chain` 하나이고 패널이 목록을 그린다 (`addListRow`, `state.ts`의 `moveItem`·`insertWhereValid`). 이름을 누르면 그 모듈 페이지로, 칸은 그 모듈의 `enabled`다. ≡ 끌기·▲▼로 순서를, ✕로 빼고(값은 남음), **더하기**는 규칙에 맞는 가장 뒤 자리에 넣는다. 깊이를 읽는 모듈이 휘는 모듈 뒤, 덧입히기 모듈이 중간에 오는 순서는 받지 않고 까닭을 보인다 (`passChainParam`의 `check`, [screenPass.md](../lib/screenPass.md)).

**실행 취소 (C9):** `Ctrl+Z`(맥 `Cmd+Z`), `Ctrl+Shift+Z`·`Ctrl+Y`, 바닥 ↶ ↷. 글 입력칸에서는 브라우저에 맡긴다. 모든 페이지 값 바뀜을 기록한다. 같은 차례에 함께 바뀐 값(되돌리기·기본값·프리셋), 같은 값을 0.6초 안에 잇달아 바꾼 것, 자리 끌기 한 번이 각각 한 묶음이다 (`UndoHistory`, 200 묶음). A/B 비교·색 깜빡이기·고르기는 들지 않는다. 저장은 기록을 지우지 않고, 다른 콘텐츠로 붙으면 비운다.

## 편의 기능

| 기능 | 어디 | 하는 일 |
|---|---|---|
| 원문 파일 열기 | 머리줄 파일 이름 | Vite의 `/__open-in-editor`로 코드 편집기에서 연다 (튜닝 파일 폴더 기준 경로). GLSL은 패널에서 고치지 않는다 (D5) |
| 함께 쓰는 값 | 머리줄 링크 | `shared` 값을 누르면 그 페이지로 (D8) |
| 그리는 것 보기 | 머리줄 ◉ | 누르는 동안 이 페이지의 색 값(`reload` 아닌 것)을 자홍과 번갈아 넣고 놓으면 되돌린다 |
| A/B 비교 | 바닥 | 고친 값을 치워 두고 저장된 값을 보인다. B를 보는 동안 고치면 비교를 끝내고 치운 값을 버린다 |
| 프리셋 | 바닥 접이 | 지금 값 전부를 이 브라우저(`gameblog.tuningEditor.presets.<id>`, 브랜치 이름 공간)에 담고 불러오고 두 번 눌러 지운다. 불러온 값은 저장해야 파일에 쓰인다 |
| 화면 찍기 | 바닥 | 왼쪽 캔버스를 지금 미리 보기와 같은 이름·크기(없으면 900×600)의 JPEG(0.85)로 내려받는다. 비율이 다르면 가운데를 자른다 |
| 미리 보기 자리에 | 바닥 | 같이 찍어 로컬 시험 자리(`.assets/local/preview/<콘텐츠>.jpg`)에 넣는다. 리소스 목록에 그 미리 보기가 있어야 한다 |
| 배치 앱으로 | 바닥 (배치 앱에 올라간 콘텐츠만, 지금 메인 페이지) | 같은 창에서 `layout.html?content=<id>`로 넘어간다. 서버는 그대로다. 저장 안 한 값이 있으면 저장하고 넘어갈지 묻고, 취소하면 머문다 (`EditorHandle.leaveTo`, `panel.settleBeforeLeave`, 2026-12-12 사용자 요청). 배치 앱의 **셰이더 편집기로**가 반대 방향 |
| 리소스 | 바닥 접이 (`assetsSection.ts`) | 이 페이지가 쓴 리소스와 상태. 바꾸기·되돌리기는 로컬 시험 자리, 확정은 `POST /__assets/_promote/<이름>` (main에서는 꺼짐). [assets.md](assets.md) |

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/editor/index.ts` | 열고 닫기, ⚙, 패널 늦게 내려받기, 주소 상태, 폭, 입력 막기, 단축키, `setEditorOpen`. 선택지 `autoSave`·`onSaved`·`placement`(배치 앱). 돌려주는 `EditorHandle.leaveTo`(배치 앱 전환) |
| `src/editor/panel.ts` | 패널(`EditorPanel`): 모드 탭, 머리줄, 값 칸(lil-gui, D4), 목록 값, 저장 줄, 편의 기능, 실행 취소, 자동 저장 |
| `src/editor/objectsView.ts`, `freeCamera.ts` | 오브젝트 모드, 자유 카메라 조작 |
| `src/editor/undo.ts`, `state.ts`, `tools.ts` | 순수 도우미: 실행 취소 기록 / 주소 상태·넘기기·폭·색공간·목록 / 원문 경로·값 묶음·프리셋·찍기 자르기·이름 |
| `src/editor/editor.css` | 나눈 화면, 패널, ⚙ |
| `src/lib/tuning/` | `schema.ts`(값 종류·검사), `tuning.ts`(`Tuning`), `index.ts`(`defineTuning`·등록부), `apply.ts`(`applyValues`) |
| `src/lib/editable/` | 편집 장면 등록부, 고르기·자리·카메라 계산. `graphics/pixelPicker.ts`는 콘텐츠가 쓰는 픽셀 고르기(three.js) |
| `tools/tuning/save.mjs`, `vitePlugin.mjs` | 저장 경로와 검사, 개발 서버에 붙이기·HMR 건너뛰기 (`vite.config.ts`) |
| `tools/dev/edit.mjs`, `menu.mjs` | `npm run edit` 실행기, 번호 메뉴 (배치 앱도 쓴다) |

테스트(`shared`): `src/lib/tuning/*.test.ts`, `src/lib/editable/*.test.ts`, `src/editor/*.test.ts`, `tools/tuning/save.test.mjs`, `tools/dev/edit.test.mjs`·`menu.test.mjs`, 콘텐츠마다 `TUNING.problems`가 빈 배열, `src/layers.test.ts`(편집기는 `lib/`과 `lil-gui`만 가져오고, 편집기를 가져오는 곳은 `main.ts`와 `layout/main.ts`뿐).

## 함정·한계

| 증상 | 까닭과 할 일 |
|---|---|
| ⚙가 없고 `&edit`도 안 먹는다 | 배포 사이트나 `npm run preview`다. 개발 서버로 연다. `dist/`에 `te-launch`·`lil-gui`·`__tuning/save`가 없어야 맞다 |
| `` ` `` 키가 안 먹는다 | 글 입력칸에 포커스가 있다 |
| "페이지 없음" | 튜닝이 없는 콘텐츠이거나 주소 id가 틀렸다 |
| 반영하면 "다른 곳에서 같은 파일이 바뀌었습니다" | 편집기를 연 뒤 다른 세션·PR이 같은 값 파일을 바꿨다 (M22). 값을 적어 두고 되돌리기 → 다시 불러오기 뒤 다시 고쳐 반영한다. 다른 폴더 파일이 바뀌었으면 바닥의 저장 폴더를 본다 |
| 홀로그램 들판 저장이 400 | 저장 경로가 `src/content/spheres/holo/tuning.json`을 받지 않는다 ("남은 일") |
| 값을 바꿔도 화면이 그대로다 | `reload` 값(초원 너울 세기)이면 저장 뒤 **다시 불러오기**. 아니면 그 셰이더가 지금 안 쓰인다 (`(꺼짐)`) |
| 값을 끌 때 화면이 손보다 늦게 따라온다 | 편집기는 입력 이벤트마다 `tuning.set`을 부르고 콘텐츠의 `onChange`가 그 자리에서 돈다. 셰이더 칸은 이벤트당 1ms 아래이고 셰이더를 다시 컴파일하지 않는다 (초원·메인 페이지, 2026-12-12). 늦으면 `onChange`나 `follow`의 무거운 계산을 의심하고, 콘솔에서 `findTuning(id).set(...)` 앞뒤로 `performance.now()`를 재거나 `?profile`로 프레임 시간을 본다. 무거운 일은 `rebuild`(손을 뗄 때)로 돌리거나 빠르게 고친다 ([layoutApp.md](layoutApp.md) "함정·한계"). 셰이더 탭은 매 프레임 도는 일이 없고(바뀐 표시는 0.5초마다), 오브젝트 모드 그리기 고리는 프레임당 0.4ms 안팎이다. 후처리 순서를 바꾸면 체인 프로그램 하나를 다시 컴파일한다 (다음 프레임에 한 번 몇 ms) |
| 저장이나 저장 뒤 화면이 잠깐 멈춘다 | 저장 경로(`tools/tuning/save.mjs`)는 개발 서버 안에서 동기로 돈다. 브랜치는 반영 단추가 쓰는 `info`·`pending`·`publish`에서만 보고, `currentBranch`(`tools/assets/paths.mjs`)는 `HEAD` 파일을 바로 읽는다(`headBranch`). git을 띄우면 Windows에서 요청마다 0.1~0.2초 서버가 멈췄다 (저장 230ms → 8ms, 2026-12-12). 요청마다 git을 띄우는 경로를 더하지 않는다 |
| 메인 페이지에 자리 칸·메인 카메라 페이지가 없다 | 배치 앱에 올라간 콘텐츠라 재질만 바꾼다 (L8). `npm run layout` |

- 편집기가 열린 동안 콘텐츠는 마우스를 숨기거나 잡지 않는다. 엔진 걷기·날기 조작(`runtime/controls/walkFlyControls.ts`)이 `onEditorOpenChanged`로 열면 포인터 잠금만 풀고, 열린 동안 잠그지 않으며(시점은 왼쪽 끌기), 닫을 때 플레이 중이면 다시 잠근다. 커서를 숨기는 새 콘텐츠도 `isEditorOpen`을 따른다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| D1 | 보이는 모습을 정하는 값은 튜닝한다. 게임 규칙 수치는 뺀다. 배치는 C2만큼만 (2026-11-29) |
| D2 | 편집 환경(편집기·저장)은 개발 서버 전용. 배포 빌드에 편집기 코드가 들지 않는다 (2026-12-04 사용자 결정) |
| D3 | 주소 `&edit`, `` ` `` 키, 설정 버튼(⚙)으로 연다 (2026-11-29) |
| D4 | 패널 틀은 DOM, 값 칸은 `lil-gui` (2026-11-29) |
| D5 | GLSL 원문 편집은 넣지 않는다. 원문 파일은 코드 편집기로 연다 (2026-11-29) |
| D6 | 편집기는 커밋 때 할 일(`contents.json`의 `updated`, 미리 보기 그림)을 직접 고치지 않고 알리기만 한다. 화면 찍기도 `src/`에 쓰지 않고 내려받거나 로컬 시험 자리에 넣는다 (2026-11-29) |
| D7 | 콘텐츠마다 `tuning.json` 하나, 안은 페이지 id 키 (2026-11-29) |
| D8 | 여러 셰이더가 함께 읽는 값은 맨 앞 "환경" 페이지에 모으고, 다른 페이지는 `shared` 링크만 둔다 (2026-11-29) |
| D9 | 여러 쓰임이 쓰는 공용 스타일은 페이지 하나 안에 쓰임별 `group`으로 (2026-11-29) |
| C1 | 별도 에디터 대신 웹 편집기를 넓힌다. 모델은 Blender 등에서 만든다 (2026-12-02) |
| C2 | 배치는 정적인 오브젝트의 기준 자리·회전·크기만 튜닝한다. 시뮬레이션·규칙이 정하는 자리는 뺀다 (2026-12-02) |
| C3 | 오브젝트·후처리 값도 튜닝 페이지(`objects`·`materials`·`post`)에 둔다. 자리 값의 파일은 C8 (2026-12-02) |
| C4 | 오브젝트 모드와 후처리 순서 바꾸기도 개발 서버에서만 (D2에 들어감) |
| C5 | 고르기는 픽셀 고르기: 편집 대상마다 번호를 주고 누른 점 한 픽셀을 번호 그림으로 그려 읽는다 (2026-12-12 사용자 요청. 전에는 CPU 광선 + 경계 상자, 2026-12-02) |
| C6 | 재질 바꾸기는 같은 스타일 안에서 처음 재질이나 프리셋(색·거칠기·금속성·무늬 묶음)을 고르는 것까지 (2026-12-02) |
| C7 | 어느 콘텐츠에나 더할 수 있는 후처리 모듈은 튜닝 값만으로 도는 것(`standalone`)뿐. 장면이 값을 먹이는 모듈은 그 콘텐츠의 `options`에서만 (2026-12-02) |
| C8 | 값을 따로 두는 페이지(`store`)는 편집기가 그 파일에 저장한다. 지금은 배치 파일 `layout.json` (L2) (2026-12-04, 2026-12-09) |
| C9 | 실행 취소·다시 하기를 넣는다 (`Ctrl+Z`·`Ctrl+Shift+Z`, 모드 공용) (2026-12-02) |

배치 앱의 결정 L1~L8은 [layoutApp.md](layoutApp.md).

## 남은 일

- 저장 경로(`tools/tuning/save.mjs`의 `TUNING_FILE`·`LAYOUT_FILE`)가 `src/content/<이름>/`과 `src/content/home/<이름>/`만 받아 홀로그램 들판(`src/content/spheres/holo/tuning.json`) 저장이 400으로 실패한다. 경로 꼴을 넓히거나 콘텐츠를 옮긴다.
- 홀로그램 들판 테스트에 `HOLO_TUNING.problems` 검사가 없다.
