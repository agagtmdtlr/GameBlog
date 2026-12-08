# 셰이더 편집기와 튜닝 분석

콘텐츠(씬·미니 게임)의 보이는 값(셰이더 uniform과 그 값을 만드는 색·세기·크기·거리)을 셰이더 페이지별로 모은 튜닝(`src/lib/tuning/`), 개발 서버에서 그 값을 실시간으로 바꾸고 콘텐츠 폴더의 `tuning.json`에 저장하는 편집기(`src/editor/`)와 저장 경로(`tools/tuning/`)의 구조, 쓰는 법, 새 값을 옮기는 절차를 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조"(튜닝으로 옮기는 값, 가져오기 규칙), [rules/shading.md](../rules/shading.md)의 "조절 값은 튜닝으로"
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `main` 커밋 `ec7c51d` (2026-11-29), 편집 환경의 개발 서버 전용은 `feature/dev-only-editor` (2026-12-04), 목록 값과 후처리 순서 페이지는 `feature/post-chain-editor` (2026-12-03), 오브젝트 모드·편집 대상 등록부·실행 취소는 `feature/object-picking` (2026-12-03), 기준 자리 값(`transform`)·끌기 손잡이는 `feature/object-transform` (2026-12-03), 재질 값·재질 슬롯은 `feature/object-materials` (2026-12-03), 구 표면 자리·장면 파일 저장·엔진 씬 편집 창구는 `feature/surface-placement` (2026-12-04), 장면 파일을 배치 파일(`layout.json`, `lib/sceneObjects`)로 바꾼 것은 `feature/scene-objects` (2026-12-09), 색칠 놀이 방 안 가구는 `feature/coloring-furniture` (2026-12-04). 결정 D1~D9(셰이더 편집기, 2026-11-29)와 C1~C9(오브젝트·후처리 모드, 2026-12-02)는 맨 아래 "결정"에 있다.

## 나눈 문서

절 이름으로 이 문서를 가리키는 곳(코드 주석, 다른 문서)은 아래 표에서 그 절이 든 문서를 찾는다. 작업에 맞는 문서만 읽는다.

| 문서 | 담은 절 |
|---|---|
| [tuningEditor/run.md](tuningEditor/run.md) | "실행하기", "설정 버튼과 배포 사이트 (2026-12-04)", "한 줄로 열기 (`npm run edit`)", "1. 개발 서버 띄우기", "2. 편집기 열기", "3. 바꾸고 저장하기", "안 될 때" |
| [tuningEditor/tuning.md](tuningEditor/tuning.md) | "튜닝 (`lib/tuning/`)", "콘텐츠가 값을 읽는 방식", "콘텐츠별 페이지 (2026-11-29)", "저장 경로 (`tools/tuning/`)", "새 값·새 콘텐츠를 튜닝으로 옮기는 절차" |
| [tuningEditor/editor.md](tuningEditor/editor.md) | "편집기 쓰는 법", "후처리 순서 페이지 (2026-12-03)", "오브젝트 모드 (2026-12-03)", "카메라 바꾸기 (2026-12-04)", "기준 자리 바꾸기 (2026-12-03)", "재질 바꾸기 (2026-12-03)", "실행 취소 (2026-12-03)" |
| [tuningEditor/objects.md](tuningEditor/objects.md) | "편집 대상 등록부 (`lib/editable/`)", "콘텐츠 오브젝트를 편집기에 붙이는 절차 (2026-12-04)", "편의 기능", "나눈 화면" |

## 한눈에

```
src/<content|games>/<이름>/tuning.ts ── 스키마 (셰이더 페이지, 값 종류·범위·기본값·적용 방식)
src/<content|games>/<이름>/tuning.json ─ 값 (저장 대상, 커밋한다)
        │ import
        ▼
src/lib/tuning/ ── defineTuning(): 페이지마다 살아 있는 값 객체 + 바뀜 알림 + 등록부
        ▲                                 ▲
        │ 값 읽기 (uniform, 게터, applyTuning) │ 등록부 읽기, 값 쓰기
콘텐츠 graphics/                     src/editor/ (설정 패널)
                                          │ POST /__tuning/save
                                          ▼
                            tools/tuning/ (Vite 개발 서버 플러그인, 파일 쓰기)
```

- 배포 빌드에서 튜닝은 JSON을 읽은 값 그대로다. 편집기는 개발 서버에만 붙고(`main.ts`의 `import.meta.env.DEV` 갈래), 파일 저장 경로(`tools/tuning/`)도 개발 서버에만 붙는다(`apply: 'serve'`).
- 게임 규칙 수치(빠르기, 체력, 점수)와 모양(크기, 개수, 카메라)은 튜닝하지 않는다. 다룬 것은 보이는 모습을 정하는 값이다 (계획서 D1).
- 배치는 **정적인 오브젝트의 기준 자리·회전·크기와 재질만** 튜닝한다 (`objects` 페이지, 2026-12-02 결정 C2가 D1의 "배치는 튜닝하지 않는다"를 바꿈). 걸어 다니거나 절차로 생기는 것처럼 시뮬레이션이 정하는 자리, 게임 판·칸처럼 규칙이 정하는 배치는 넣지 않는다.

## 수정할 파일

| 하고 싶은 것 | 파일 |
|---|---|
| 값 종류·적용 방식·페이지 꼴, 저장 값 맞추기(범위 자르기, 종류 검사) | `src/lib/tuning/schema.ts` |
| 값 객체, 바꾸기·알림·되돌리기·바뀐 값·저장 파일 내용, 쓰이는 셰이더 표시 | `src/lib/tuning/tuning.ts` (`Tuning`) |
| 만들기와 등록부 (`defineTuning`, `findTuning`, `listTunings`, `onTuningsChanged`) | `src/lib/tuning/index.ts` |
| 값 묶음 넣기(`applyValues`, 프리셋 불러오기·A/B 비교) | `src/lib/tuning/apply.ts` |
| 편집기를 붙이는 곳(개발 서버에서만) | `src/main.ts` (`installEditor`) |
| 저장 경로 검사, JSON 쓰기 꼴, 로컬 요청 검사, `/__tuning/save`·`/__tuning/info` | `tools/tuning/save.mjs` |
| 개발 서버에 붙이기, 편집기가 쓴 `tuning.json`의 HMR 건너뛰기 | `tools/tuning/vitePlugin.mjs` (`vite.config.ts`에 등록) |
| 편집기 열고 닫기, 설정 버튼(⚙), 패널 늦게 내려받기, 주소 상태, 패널 폭, 입력 막기, 실행 취소·`Esc`·카메라 키(누르기·떼기) 단축키, 편집 장면 붙이기 | `src/editor/index.ts` |
| 패널 화면(모드 탭, 머리줄, 원문 파일, 값 칸, 저장 줄, 편의 기능, 실행 취소 기록) | `src/editor/panel.ts` (`EditorPanel`) |
| 오브젝트 모드(카메라 줄, 목록, 고른 것 정보, 겹 캔버스의 고르기·상자 그리기·카메라 끌기) | `src/editor/objectsView.ts` (`ObjectsView`) |
| 편집기 자유 카메라 조작(콘텐츠·자유 모드, 오른쪽 버튼 둘러보기, 날기 키, 밀기, 휠, F 고른 것 보기, 장면에 넣고 놓기) | `src/editor/freeCamera.ts` (`FreeCamera`) |
| 실행 취소·다시 하기 기록 (순수) | `src/editor/undo.ts` (`UndoHistory`) |
| 편집 대상 등록부(`defineEditScene`, `findEditScene`, `onEditScenesChanged`), 편집기 열림 신호(`setEditorOpen`, `isEditorOpen`, `onEditorOpenChanged`)와 고르기 계산(광선, 상자, 투영) | `src/lib/editable/index.ts`, `src/lib/editable/pick.ts` |
| 기준 자리 끌기 계산(판에 닿는 점, 옮기기·돌리기·크기, 격자 맞춤, 자리 좌표계, 구 표면 위도·경도·방향) | `src/lib/editable/place.ts` |
| 자유 카메라 자리 계산(요·피치, 보는 방향, 날기·밀기, 고른 것 보기 물러서기, 날기 빠르기)과 콘텐츠 카메라 창구 `EditCamera` | `src/lib/editable/camera.ts`, `src/lib/editable/index.ts` |
| 행성 표면 객체의 편집 대상(텔레비전·로켓, 충돌 상자가 경계, 구 표면 자리)과 영상 화면 따라 옮기기 | `src/content/planet/index.ts`, 종류·놓이는 곳 `objects/surfaceLayout.ts`, 배치 파일 ↔ 자리 값·편집 대상은 공용 `lib/sceneObjects` ([sceneObjects.md](sceneObjects.md)), 자리 바뀜 받기 `objects/surfaceScene.ts` |
| 색칠 놀이 방 안 가구의 편집 대상(바닥 판 자리, 가구 조각 묶기)과 메시·스탠드 등 옮기기 | `src/games/coloring/graphics/houseView.ts` (`attachEditor`), 가구 종류·바닥 판 `src/games/coloring/furnitureLayout.ts` (`FLOOR_FRAME`), 자리 계산 `house.ts` (`furniturePose`) |
| 메인 페이지의 편집 대상(소품 목록, 상자 재기, 놓이는 판, 재질 슬롯, 자리·재질 바뀜 받기) | `src/home/handheld/graphics/handheldView.ts`, 소품 종류 `deskObjects.ts`·`deskLayout.ts`, 소품 놓기 `deskPlacement.ts`, 재질 슬롯 `deskMaterials.ts` |
| 재질 프리셋 목록(스타일별 이름·색·거칠기·금속성·무늬, 처음 재질) | `src/lib/shading/materialPresets.ts` |
| PBR 재질 슬롯(프리셋 uniform 끼우기·처음 것 되돌리기) | `src/lib/shading/styles/pbr/pbrMaterial.ts`의 `pbrLookSlot` |
| 주소 상태·페이지 넘기기·패널 폭·색공간·슬라이더 한 칸 (순수) | `src/editor/state.ts` |
| 원문 파일 경로, 값 묶음, 깜빡일 색, 프리셋 저장소, 화면 찍기 자르기·이름 (순수) | `src/editor/tools.ts` |
| 나눈 화면(좁은 화면은 아래쪽 판), 패널, 설정 버튼 모양 | `src/editor/editor.css` |
| 콘텐츠의 값 목록과 값 | 콘텐츠 폴더의 `tuning.ts`, `tuning.json` ([tuningEditor/tuning.md](tuningEditor/tuning.md)의 "콘텐츠별 페이지") |

테스트: `src/lib/tuning/tuning.test.ts`, `src/lib/tuning/apply.test.ts`, `tools/tuning/save.test.mjs`, `src/editor/state.test.ts`, `src/editor/tools.test.ts`, `src/editor/undo.test.ts`, `src/editor/freeCamera.test.ts`, `src/lib/editable/editable.test.ts`, `src/lib/editable/camera.test.ts`(모두 `shared`), 콘텐츠마다 "튜닝 문제 없음"(`problems`가 빈 배열) 검사, `src/layers.test.ts`(가져오기 규칙).

## 결정

계획서(셰이더 편집기 `plans/shaderEditor.md`, 콘텐츠 세부 조정 `plans/contentEditor.md`)는 끝나서 지웠다 (2026-12-04). 코드 주석이 부르는 번호만 남긴다. 배경과 단계별 기록은 git 기록에 있다.

| 번호 | 정한 것 |
|---|---|
| D1 | 보이는 모습을 정하는 값은 모두 튜닝한다. 게임 규칙 수치는 뺀다 |
| D2 | 편집 환경은 개발 서버 전용 (처음 결정. 2026-11-30~12-04에는 배포 사이트에도 ⚙로 열고 값을 보는 사람의 브라우저에 남겼다가, 2026-12-04 사용자 결정으로 되돌림) |
| D3 | 주소 `&edit`와 `` ` `` 키로 연다 |
| D4 | 패널 틀은 DOM으로, 값 칸은 `lil-gui`로 |
| D5 | GLSL 원문 편집은 넣지 않는다 |
| D6 | 저장 때 `contents.json`의 `updated`는 알림만, 커밋할 때 고친다 |
| D7 | 콘텐츠마다 `tuning.json` 하나, 안은 셰이더 페이지별 키 |
| D8 | 여러 셰이더가 함께 읽는 값은 맨 앞 "환경" 페이지에 모은다 |
| D9 | 여러 쓰임이 쓰는 공용 스타일은 셰이더 페이지 하나 안에 쓰임별 무리로 |
| C1 | 별도 에디터가 아니라 웹 튜닝 편집기를 넓힌다. 모델은 Blender 등에서 만든다 |
| C2 | 배치는 정적인 오브젝트의 기준 자리·회전·크기만 튜닝한다 (D1의 "배치는 튜닝하지 않는다"를 바꿈) |
| C3 | 오브젝트·후처리 값도 `tuning.json`의 `objects`·`post` 페이지에 둔다 |
| C4 | 오브젝트 모드와 후처리 순서 바꾸기는 개발 서버에서만 (2026-12-04부터 편집기 전체가 개발 서버 전용, D2) |
| C5 | 고르기는 CPU 광선 + 경계 상자 |
| C6 | 재질 바꾸기는 같은 스타일 안의 프리셋·무늬·색·거칠기까지 |
| C7 | 후처리 "더하기" 목록에는 혼자 도는 모듈만 |
| C8 | 장면 파일이 있는 콘텐츠는 편집기가 그 파일에 저장한다. 2026-12-09부터 장면 파일은 배치 파일 `src/<content\|games\|home>/<이름>/layout.json`이다 (결정 L2, [sceneObjects.md](sceneObjects.md)) |
| C9 | 실행 취소·다시 하기를 넣는다 (`Ctrl+Z`·`Ctrl+Shift+Z`, 세 모드 공용) |
