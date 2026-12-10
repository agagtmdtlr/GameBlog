# 메인 페이지 분석

사이트 첫 화면(`src/home/`)의 구조다. 메인 페이지는 실행 틀에서 도는 진입 콘텐츠 `home`이고(2026-12-10, [contentRuntime.md](contentRuntime.md) 단계 6), 보기는 책상 위 3D 장면 하나다(2026-12-10부터 주인공은 CRT 모니터 [home/crtMonitor.md](home/crtMonitor.md), 게임기는 소품). 콘텐츠 목록(`contents.json`)과 미리 보기 절차는 모든 콘텐츠 작업이 함께 쓴다. 세부 수치는 코드 상수와 튜닝이 기준이고, 바꿔 온 과정은 git 기록에 있다.

- **규칙:** [rules/world.md](../rules/world.md)의 "컨셉"(첫 화면·게임기)과 "구조"(가져오기·콘텐츠 틀), "완료 조건"(미리 보기 최신화)
- **분석 기준:** `feature/comic-home` (2026-11-24, 커밋 `e03a7f7` 위)부터 `feature/handheld-*`(2026-11-29~12-04)까지, 2026-12-04 줄임. 옛 CSS 게임기는 커밋 `5ed2b05`, 손 그림 카드 목록은 `1c79c48`에 있다

## 흐름

```
/ (?content= 없음) ── main.ts: 노이즈 덮개를 먼저 띄운다 (bootCover.ts)
   └─ 실행 틀(runtime/app.ts)이 등록부에서 콘텐츠 home(home/index.ts)만 받아 연다 (씬 코드는 받지 않는다)
        └─ handheldPage.ts 휴대용 게임기 (3D 모델 코드는 따로 받고, 실행 틀의 렌더러로 그린다)
   ├─ open.content  → ?content=<id>  lib/contentFrame/overlay.ts: 페이지를 옮기지 않고 위에 덮는 iframe(콘텐츠 틀)에서 연다.
   │                             틀 안에서 main.ts가 그 콘텐츠를 불러온다
   ├─ open.youtube / open.url → 새 탭
틀 안 "메인으로" 링크 ── 부모에 알림 → 틀을 닫고 메모리에 남은 메인 페이지를 다시 보인다
주소로 바로 연 ?content= ── 틀 없이 단독으로 열리고 "메인으로"는 ./로 새로 연다
```

- 메인 페이지와 다른 콘텐츠는 주소로만 이어진다. `src/layers.test.ts`가 메인 페이지도 콘텐츠 하나로 보고 다른 콘텐츠를 가져오지 않는지, 등록부 말고는 메인 페이지를 가져오지 않는지 검사한다.
- **실행 틀에서 (`home/index.ts`):** 층 대신 `draw`로 게임기 장면을 실행 틀이 만든 렌더러(`graphics.webgl`, `antialias: false`)에 직접 그린다. 움직인 것이 없으면 그리지 않는다(마지막 그림이 남는다). 놀이 상태는 시작 화면 없이 바로 `playing`, 콘텐츠 틀이 덮은 동안 `paused`. WebGL2가 없어도 열고(`graphics.optional`) 액정 그림만 평면으로 보인다.
- 코믹 프레임·카드 목록 보기는 2026-12-10에 지웠다 (결정 R7, [removedContents.md](removedContents.md) "지운 메인 페이지 보기").

## 파일

| 파일 | 내용 |
|---|---|
| `index.ts` | 콘텐츠 `home` 정의: 게임기 보기·저작권 표시·콘텐츠 틀을 잇고, 덮임·탭 가림에 놀이 상태를 맞춘다 |
| `contents.json`, `lib/linkMap/` | 콘텐츠 목록과 읽기·검사(`loadContents`), 놓는 순서(`newestFirst`), 갈 주소(`targetLink`) (길잡이 모듈 "링크 지도") |
| `previewMedia.ts` | 미리 보기 리소스 주소 |
| `lib/contentFrame/` | 콘텐츠 주소, 콘텐츠 틀(`overlay.ts`): 씬을 메인 페이지 위 iframe에 띄우고 돌아오기 (아래 "콘텐츠 틀") |
| `credits.ts` | 외부 저작물 목록 `CREDITS`, 오른쪽 아래 © 버튼과 `Credits` 패널. 외부 리소스를 더하거나 빼면 고친다 |
| `bootCover.ts`, `staticScreen.ts` | 로딩 덮개 (아래 "로딩 화면") |
| `handheldPage.ts`, `lcdDither.ts` | 게임기 보기: 콘텐츠 순서, 미리 보기를 액정용으로 바꾸기, 로딩 진행, 입력, 접근성 링크 |
| `handheld/layout.ts`, `lcdPaint.ts`, `clockFace.ts` | 파츠 자리·눕힌 각·카메라 거리 계산, 액정 텍스처, 시계 표시 (three.js·DOM 없음) |
| `handheld/graphics/parts/` | 게임기 파츠 하나에 파일 하나 (케이스, 테두리, 액정, 표시등, 제목, 십자, A·B, SELECT·START, 스피커, 렌즈) |
| `handheld/graphics/handheldModel.ts`, `handheldView.ts` | 파츠 합치기·누른 곳 찾기 / 카메라·빛·책상·소품·스크린 패스·편집 대상, 프레임마다 `draw` |
| `handheld/graphics/deskScene.ts`, `objects.ts` | 책상 장면 만들기(게임기 보기와 배치 앱이 함께 씀) / 배치 앱 등록부 (단색 툰, [layoutApp.md](layoutApp.md)) |
| `handheld/graphics/deskMonitor.ts` | CRT 모니터 ([home/crtMonitor.md](home/crtMonitor.md)) |
| `handheld/graphics/desk*.ts`, `woodDesk.ts`, `discPile.ts` | 책상 소품(잡지, 키보드, 디스크 무더기, 탁상 시계, 물컵, 이어폰)과 나무 책상 |
| `handheld/graphics/duskRoom.ts`, `windowLight.ts`, `sunShadow.ts`, `dustMotes.ts`, `screenPasses.ts` | 해 질 녘 조명·환경 맵, 창 틈새 빛 무늬, 햇빛 그림자 깊이 그림, 먼지, 스크린 패스 체인 |
| `handheld/cameraLayout.ts` | 카메라 구도 규칙 값 읽기·튜닝 페이지·화면 비율 맞춤 (`layout.json`의 `camera`, GPU 없음) |
| `handheld/layout.json`, `handheld/deskLayout.ts`, `handheld/graphics/deskObjects.ts` | 책상 소품 배치 파일과 종류 명세·놓이는 곳(GPU 없음), 종류 만들기·옮기기 (공용 구조 [sceneObjects.md](sceneObjects.md)) |
| `handheld/graphics/deskPlacement.ts`, `deskMaterials.ts`, `handheld/tuning.ts` | 소품을 책상 판에 놓기·재질 슬롯과 메인 페이지 튜닝(콘텐츠 id `home`) |
| `*.test.ts` | `contents.json`·액정 처리·파츠 배치·시계·무더기 검사 (`shared` 프로젝트) |

## 콘텐츠 목록 (`contents.json`)

```json
{ "title": "바람 부는 초원", "added": "2026-11-25", "updated": "2026-12-02T19:15",
  "preview": { "image": "preview/meadow" }, "open": { "content": "meadow" } }
```

| 키 | 값 |
|---|---|
| `title` | 스크린 리더 이름. 화면에 글로 쓰지 않고 마우스 툴팁도 띄우지 않는다 |
| `added` | 더한 날 `YYYY-MM-DD` |
| `updated` | 마지막으로 최신화한 때 `YYYY-MM-DDTHH:mm`(한국 시각). **놓이는 순서를 정한다**: 최근 것이 맨 앞(게임기 첫 화면), 같으면 `added`가 늦은 것, 그것도 같으면 목록 뒤의 것. 최신화는 보이는 모습이나 놀이가 바뀐 것이고, 화면이 그대로인 내부 정리는 넣지 않는다 |
| `preview` | 하나만: `image`(리소스 `preview/<콘텐츠>`), `video`(리소스, 소리 없이 반복), `youtube`(영상 id → 썸네일). 리소스는 R2에 있다 ([assets.md](assets.md)) |
| `open` | 하나만: `content`(등록부 `CONTENT_IDS`의 id), `youtube`, `url`(`https://`). 미니 게임의 `game`은 계층을 걷으며 뺐다 (2026-12-10, [architecture.md](architecture.md)) |
| `hidden` | 선택. `true`면 메인 페이지에 놓지 않는다 (주소로는 열린다). 지금 숨긴 콘텐츠는 없다 (숨겨 두었던 여섯 콘텐츠는 2026-12-09 사용자 요청으로 코드째 지웠다, [removedContents.md](removedContents.md)) |

테스트가 `content` id, 미리 보기 리소스가 목록에 알맞은 종류로 있는지, 순서를 검사한다.

### 콘텐츠를 넣는 절차

1. 미리 보기 그림(900px 안팎 JPEG)을 작업 브랜치에서 `npm run assets:draft -- preview/<콘텐츠> <파일>`로 넣고 `preview`에 적는다. 메인 페이지에서 확인한 뒤 병합 전에 `npm run assets:promote -- preview/<콘텐츠>`로 확정한다.
2. `contents` 목록 끝에 오늘 날짜(`added`)와 지금 시각(`updated`)으로 항목을 더한다.
3. `npm run test:only shared`로 검사한다.

콘텐츠를 최신화하면 같은 작업에서 그 항목의 `updated`만 지금 시각으로 고친다.

### 미리 보기 최신화

콘텐츠(씬)의 보이는 모습(장면, 색, 모양, 화면 구성, 카메라)이 바뀌면 같은 작업에서 그 콘텐츠의 미리 보기를 다시 찍는다 (2026-11-29 사용자 요청, [rules/world.md](../rules/world.md)의 "완료 조건"). 수치·내부 구조만 바뀌어 화면이 그대로면 찍지 않는다.

1. 작업 워크트리의 개발 서버(미리 보기 자리)에서 그 콘텐츠를 열고 특징이 잘 보이는 장면을 만든다. HUD는 숨기거나 잘라 낸다. 판을 놓는 개발용 함수가 있는 콘텐츠는 그 분석 문서에 적는다.
2. 튜닝 편집기의 **"미리 보기 자리에"** 버튼으로 지금 화면을 찍어 `preview/<콘텐츠>` 로컬 시험 자리에 넣는다 ([tuningEditor.md](tuningEditor.md)). 손으로 찍을 때는 three.js 캔버스를 그린 직후(`render` 바로 뒤)에 `toDataURL('image/jpeg', 0.85)`로 읽는다.
3. 그림은 게임기 액정에 10:9로(160 × 144로 줄여 디더링) 가운데가 잘려 들어간다. 주인공을 가운데에 둔다.
4. 메인 페이지에서 확인하고 작업 브랜치에서 `npm run assets:promote -- preview/<콘텐츠>`(편집기 리소스 칸의 "확정"과 같다)로 확정한다. `assets/manifest.json`을 커밋하고 `contents.json`의 `updated`를 고친다.
5. 찍은 구도(화면 크기, 카메라, 장면)가 다음에 필요하면 그 콘텐츠 분석 문서에 한 줄로 적는다.

## 휴대용 게임기 보기

- **모델:** 파츠 자리를 정면 그림 좌표(몸체 100 × 164)로 `layout.ts`에 적고 `toModel`로 옮겨 따로 만든 파츠가 그대로 합쳐진다. 모델은 0.01배(몸체 너비 1, 실제 9cm로 보고 결 크기를 맞춤 `METERS_PER_UNIT`). 회사 이름·상표·글은 넣지 않는다.
- **버튼·스피커 구멍 (2026-12-06, `handheld/sockets.ts`, `parts/sockets.ts`):** 버튼은 앞면에 뚫린 진짜 구멍에서 나온다. 구멍 하나는 테두리 → 비스듬한 입술 → 얕은 접시 바닥 → 버튼과 좁은 틈(`SOCKET.gap` 0.5)을 둔 구멍 벽 → 짙은 밑바닥(깊이 8) 순서다. 십자는 둥근 접시(`DPAD.well`) 속 십자 구멍, A·B는 원, SELECT·START는 알약, 스피커는 접시 없는 긴 구멍이다. 윤곽은 three.js 없는 점 목록이라 테스트가 겹침·틈·깊이를 본다. **함정:** 케이스 밀기의 둥근 깎기(`bevel` 3)는 `Shape.holes`에도 걸려 구멍이 가운데서 좁아지므로, 케이스는 밀어 낸 몸체에서 앞 뚜껑만 빼고 같은 윤곽(같은 `curveSegments`)에 구멍을 뚫은 면을 끼운다(`caseShell.ts`). 버튼 자리·크기를 바꾸면 테스트가 구멍 겹침과 눌린 버튼 밑 깊이를 다시 본다.
- **재질과 빛:** 모두 공용 PBR([shading.md](shading.md)). 저녁 방(`DUSK`, 2026-12-10, [home/crtMonitor.md](home/crtMonitor.md) "저녁 방"; 아래는 전 값): 왼쪽 창에서 낮게 드는 주황 직사광 + `createDuskRoom`으로 그린 푸른 저녁 방 환경 맵(해 진 하늘빛 창, 짙은 남색 벽, 2026-12-06 사용자 요청: 햇빛 줄무늬 밖은 진한 푸른빛). 줄무늬 밖 색은 `duskRoom.ts`의 `ROOM`(벽·천장·바닥)과 `DUSK.skyColor`·`groundColor`, 액정·제목 그림은 `unlitTint`로 정한다. 햇빛은 창 틈새 빛 가림 그림(`windowLight.ts`, 공용 PBR `lightMask`)을 곱해 블라인드 줄무늬로 든다. 커튼 틈(`WINDOW_LIGHT.gap`)은 처음에 게임기 둘레만 비추는 좁은 띠였고, 2026-12-11 사용자 요청으로 무늬 판(`field` 12)과 틈을 넓혀 책상 소품 전체(모니터·키보드·시계·잡지 포함)를 덮는다. **그림자:** `sunShadow.ts`가 해 쪽에서 `castShadow`인 메시만 깊이 그림(2048²)에 그리고, 모든 PBR 재질이 `shadow: SUN_SHADOW`로 그것을 읽는다 (게임기 버튼이 앞면에, 소품끼리도 그림자가 진다). 그릴 때마다 다시 그린다. 그림이 덮는 범위는 화면 크기가 바뀔 때 `fitSunShadow`가 지금 구도·정면 구도에 보이는 책상 면(빛 쪽에서 본 자리 + 여백 0.4)에 맞춘다 (2026-12-06, 고정 ±2는 넓은 화면의 키보드 쪽을 덮지 못했다). 해는 창빛 무늬 안에만 들므로 무늬 밖에는 해 그림자가 보이지 않고 SSAO만 진다. 새 PBR 재질에도 `shadow: SUN_SHADOW`를 넣고, 그림자를 드리울 메시는 `castShadow = true`로 둔다. three.js 그림자(`shadowMap`, `ShadowMaterial` 판)는 2026-12-05에 뺐다 (PBR 표면이 받지 못해 평평한 판 위에만 졌다). 빛줄기 밖에서 묻히는 소품은 `roomBoost`(방 빛 배수), 짙은 책상은 `sunBoost`로 밝힌다.
- **놓임:** 14° 돌리고 36° 눕혀(`POSE`) 나무 책상 위에 둔다. 화면은 가로 4:3 전용이다 (2026-12-10, [home/crtMonitor.md](home/crtMonitor.md) "4:3 틀").
- **카메라 구도 규칙 (2026-12-09, 계획 결정 L5):** 값은 배치 파일 `handheld/layout.json`의 `camera`(`fovY` 시야각, `shift` 겨누는 곳 옮기기, `distance` 거리 배수, `pitch` 숙임 각, `portraitFill` 세로 화면 채우기)이고 튜닝 `camera` 페이지(편집기 셰이더 탭 "카메라 구도")에서 바꾼다. 자리는 값이 아니라 규칙이라 비율 맞춤 거리를 구한 뒤 그 값을 얹는다 (`handheld/cameraLayout.ts`의 `frameCamera`). 바꾸면 곧바로 다시 맞춘다. 기본값이 위 구도다. 손떨림은 그 위에 얹힌다.
- **스크린 패스:** `createHandheldScreenPasses`가 튜닝 `post.chain`(처음 `[ssao, depthOfField, lightShafts]`)으로 공용 체인을 만든다 ([screenPass.md](screenPass.md)). SSAO(2026-12-05)는 버튼 둘레·키캡 사이·소품이 책상에 닿는 곳을 어둡게 하며, 반지름 0.15(게임기 너비 1 기준)다. 피사계 심도 초점은 액정이고 선명한 구간은 게임기 깊이(`focusSpread`), 세로 화면에서는 시계까지 늘인다(`keepSharp`). 빛줄기는 깊이 텍스처로 빛 상자를 레이마칭한다. **주의:** 렌더 타깃에서도 내장 재질이 sRGB를 쓰게 고치는 `writeSrgbToTargets`는 그 순간 장면에 있는 재질에만 걸리므로, 새 내장 재질은 `createHandheldScreenPasses`보다 먼저 장면에 넣는다.
- **먼지:** `Points` 900알이 빛줄기 안에서만 반짝인다. 피사계 심도에 번지지 않게 깊이를 쓰고 옅은 픽셀은 버린다. 움직임 줄이기를 켜지 않으면 늘 다시 그린다.
- **책상 소품 (기준 자리는 배치 파일 `handheld/layout.json`, 재질은 튜닝 `materials` 페이지, 둘 다 편집기 오브젝트 모드에서 바꿈, 2026-12-09):** 잡지(오른쪽, 그린 표지 위에 실제 잡지 표지 사진 `handheld/magazine-cover`(RETRO 3호)를 칠하고 `CREDITS`에 권리 표시, 2026-12-10 사용자 요청), 옛 키보드(왼쪽 위, 키캡 101개, 누르면 들어감. 아래 케이스 위에 키 배열 자리를 뚫은 윗 케이스 테두리 `KEYBOARD.topCase`가 얹혀 키가 한 단 내려앉아 있고, 키캡은 `capRest`만큼 떠 있어 끝까지 눌러도 키 밑 판에 닿지 않는다), 디스크 무더기(오른쪽, 물리 엔진 없이 하나씩 떨어뜨려 쌓는 `dropPile`, 자리를 옮기면 다시 쌓음. 라벨이 위인 디스크 두 장은 실제 Wii 디스크 라벨 사진 `handheld/disc-galaxy2`·`handheld/disc-paper`를, 케이스 네 개는 표지 자리 비율로 자른 Wii 표지 사진 `handheld/case-*`를 그린 캔버스 위에 칠하고 `CREDITS`에 권리 표시를 둔다, 2026-12-10 사용자 요청), 디지털 탁상 시계와 물컵(기기 시각 `HH:MM`), 유선 이어폰(외부 모델 `handheld/earphones`, CC BY 4.0, `CREDITS`에 있음). 이 사진들과 잡지 표지 말고는 실제 게임·회사의 이름·로고·캐릭터는 쓰지 않는다. 소품은 누르기 대상이 아니다 (키보드만 눌림).
- **게임기·시계·물컵 자리 (배치 파일 `handheld/layout.json`의 `handheld`·`clock`·`glass`, 2026-12-10 사용자 요청):** 다른 소품처럼 편집기 오브젝트 모드(배치 앱)에서 옮긴다. 2026-12-06 "시계를 한 자리에 고정" 요청은 화면 크기에 따라 자리·크기가 바뀌던 것을 없애려던 것이지 편집을 막으려던 것이 아니었다. 시계는 화면 크기·방향이 바뀌어도 배치 파일 자리에 있고, 세로 휴대폰처럼 가장자리에 걸치거나 화면 밖이어도 된다. 물컵은 전에 시계 그룹 안에 붙어 있었고 지금은 따로 놓인다 (2026-12-10 다시 놓음, [home/crtMonitor.md](home/crtMonitor.md)). 게임기는 x·y·돌림만 바꾸고(크기는 안 바꿈), 옮기면 구도용 윤곽·겨누는 곳(`deskScene.ts`의 `cameraBody`)과 피사계 심도 초점(액정 가운데)이 따라가고 카메라를 다시 맞추며, 디스크 무더기를 게임기 위로 다시 쌓는다. 둘레 반사광 띠 방향은 처음 자리로 한 번만 구한다. 나무 책상은 고르기만 된다. 전에는 화면 크기마다 후보(`CLOCK.spots`) 가운데 시계·컵이 보이는 자리를 골라(`place`), 휴대폰을 돌리면 시계와 그 그룹 안의 컵이 함께 다른 자리로 뛰었다.
- **이어폰은 화면 확인을 못 했다** (2026-12-04, 포트 예약 문제로 테스트만으로 반영). 기본 자리가 시계·키보드와 겹치지 않는지 다음에 확인한다.
- **액정:** 미리 보기를 10:9로 잘라 160 × 144, 자동 레벨·감마 뒤 앳킨슨 디더링으로 어두운/빈 픽셀만 남기고(`ditherToLcd`), 4 × 4로 키운 올리브 초록 텍스처로 칠한다(`paintLcd`). 미리 보기를 다시 찍으면 액정도 따라 바뀐다.
- **입력:** 3D 모델을 레이캐스트로 누른다. 십자 ←↑·B 이전, →↓ 다음, SELECT 처음, A·START·화면 누르기 열기. 화면 좌우 밀기, 화살표·Home·End·Enter, 휠. 보이지 않는 링크·버튼(`.handheld-a11y`)이 스크린 리더와 Tab을 받는다. 보던 번호는 `sessionStorage`의 `gameblog.handheldIndex`.
- **WebGL이 없으면** 액정 그림만 평면으로 보인다 (`.handheld-flat`).

### 손에 든 카메라

사람이 손에 들고 찍는 듯 장면이 은은하게 흔들린다 (2026-12-06 사용자 요청, 계산은 `handheld/cameraShake.ts`, 카메라에 더하기는 `handheldView.ts`의 `holdCamera`). 지금 구도(`rest`)에 매 프레임 회전과 앞뒤 밀림을 더한다. 먼지 때문에 이미 늘 그리므로 그리는 양은 늘지 않는다.

- **흔들림 (`idleShake`):** 주기가 맞지 않는 매끄러운 값 노이즈 두 겹. 손떨림, 기울기, 5.2초 주기의 숨(위아래와 앞뒤 밀림), 가끔 흘렀다 돌아오기(느린 노이즈의 세제곱). 지금 값은 세기 0.5·빠르기 0.5(숨 0.6)라 좌우·위아래 약 0.13°, 기울기 약 0.08°로 천천히 흔들린다 (2026-12-06 사용자 요청으로 처음 값의 절반으로 줄이고 늦춤). 세기 1의 각은 `cameraShake.ts`의 `ShakeParams` 설명에 있다.
- **버튼 반동은 없다:** 버튼을 누를 때 움찔하던 반동은 2026-12-06 사용자 요청으로 뺐다.
- **포인터 고개 (`followTarget`, `FOLLOW_SPRING`):** 마우스가 있는 쪽(터치는 닿아 있는 동안)으로 가장자리에서 좌우 0.8°, 위아래 0.5°까지 천천히 돈다. 페이지를 벗어나거나 손을 떼면 정면으로 돌아온다.
- **화면 확대:** `camera.zoom`을 `1 + overscan`(1.5%)으로 키워 흔들려도 가장자리가 비지 않게 한다. 햇빛 깊이 그림은 확대 전보다 넓은 시야(`shadowView`, zoom 0.9)로 맞춰 흔들려도 그림자가 잘리지 않는다.
- **끄는 때:** 움직임 줄이기를 켰으면 흔들림·고개·확대가 모두 없다. 편집기 자유 카메라를 쓰는 동안에도 더하지 않는다(확대 1).
- **고칠 곳:** 세기는 튜닝 `handheldCamera` 페이지(편집기 "손에 든 카메라"), 노이즈 모양·각 한계는 `cameraShake.ts`의 상수. 버튼을 누르는 판정은 그 순간의 카메라로 하므로 흔들려도 맞는다.

### 로딩 화면

열 때마다 신호를 못 잡은 TV처럼 페이지 전체를 흑백 화이트 노이즈로 덮는다 (2026-12-06 사용자 요청, `staticScreen.ts`, 덮개는 `.handheld-static` 캔버스). 알갱이는 `STATIC_GRAIN`(3) CSS 픽셀이고 50ms마다 새로 뿌린다. 판을 따로 두지 않고, 가운데 둘레 노이즈를 부드럽게 눌러 그 안에서 `LOADING`과 진행 막대가 알갱이째 희끗희끗 비친다(`drawLoading`, 프레임마다 세기가 흔들리고 가끔 거의 꺼진다). 막대는 3D 모델 0.5·지금 콘텐츠 그림 0.4·최소 시간(1.2초) 0.1 몫으로 찬다(`bootTarget`, `bootStep`). 다 차고 0.18초 머물면 신호가 잡힌다: 장면은 움직이지 않고, 0.95초 동안 노이즈가 알갱이째 성글어지며(`signalCoverage`, `dissolveStatic`, 짙게 남는 띠가 흘러감) 그 사이로 장면이 드러난다. 프레임이 넘어가지 않아도 1.35초 뒤에는 덮개를 걷는다. 움직임 줄이기면 바로 걷는다. 로딩이 끝날 때까지 버튼·넘기기는 받지 않는다.

**먼저 띄우기 (`bootCover.ts`, 2026-12-10):** 실행 틀과 three.js를 받기 전에 `main.ts`가 덮개를 띄워 최소 시간 몫만 채우며 돌리고, 게임기 보기가 `takeBootCover`로 이어받아 진행을 잇는다. 그래서 메인 페이지를 콘텐츠로 옮긴 뒤에도 첫 화면은 바로 노이즈다.

**로딩 중 3D 멈춤 (`HandheldView.setPaused`):** 덮개가 다 가린 동안 3D는 첫 장면 한 장만 그리고 멈췄다가 신호가 잡힐 때 다시 그린다. 가려진 장면을 계속 그리면 GPU 없는 브라우저(랜딩 스크린샷의 swiftshader)에서 프레임이 아예 넘어가지 않아 덮개가 남고 스크린샷이 멈췄다 (2026-12-06).

### 콘텐츠 틀 (메인 페이지 메모리에 두기)

메인 페이지에서 씬을 열면 페이지를 옮기지 않고 화면 전체를 덮는 iframe(`.content-frame`)에 띄운다 (2026-12-08 사용자 요청: 콘텐츠를 하고 돌아와도 로딩 없이 바로 메인 페이지). 메인 페이지의 3D 모델·텍스처·WebGL·미리 보기는 그대로 메모리에 두고 그리기·영상만 멈춘다(`suspend`, `#home`은 `visibility: hidden`).

- **열기:** `installContentFrame`이 문서의 링크 누르기를 받아, 같은 경로의 `?content=` 주소면 기본 이동을 막고 `history.pushState`로 주소를 바꾼 뒤 틀을 연다. 새 탭·수정 키 누르기는 그대로 둔다. 보기 코드는 링크만 두면 되고 틀을 몰라도 된다.
- **돌아오기:** 틀 안 문서는 `main.ts`가 `isInContentFrame()`을 보고 `routeHomeLinksToParent()`를 건다. 같은 경로의 콘텐츠 아닌 링크(`./`, 엔진의 `#screen-home`)를 누르면 이동을 막고 부모에 `gameblog:home` 메시지를 보낸다. 부모는 `history.back()`(틀을 연 기록이 있을 때)으로 돌아가고, `popstate`에서 틀을 지운다. 뒤로 가기·앞으로 가기도 같은 `popstate`로 닫고 연다.
- **돌아올 때 화면:** 게임기 보기의 `resume`이 로딩 끝의 "신호가 잡히는" 연출(0.95초 노이즈 걷힘)만 다시 보여 준다 (2026-12-08 사용자 결정: 짧은 노이즈 전환). 막대와 LOADING은 없다. 움직임 줄이기면 바로 보인다. 첫 로딩 중에 틀이 열렸다 닫히면 그 로딩을 잇는다.
- **콘텐츠 메모리:** 틀을 지우면 브라우저가 그 문서를 통째로 비운다. 그래서 엔진·게임에 따로 정리 코드가 없어도 여러 번 오가며 WebGL 컨텍스트나 메모리가 쌓이지 않는다. 콘텐츠의 코드·리소스 파일은 HTTP 캐시에서 다시 읽는다.
- **프레임 표시:** 틀 안 문서가 자기 프레임 표시를 띄우므로 틀이 열린 동안 바깥 것은 숨긴다.
- **주의:** 주소로 바로 연 콘텐츠(새로 고침 포함)는 틀 없이 열리고 "메인으로"는 평소처럼 페이지를 새로 연다. 콘텐츠 안에 다른 콘텐츠로 가는 링크를 두면 그 링크는 틀 안에서 이동한다.

카메라는 처음부터 지금 구도에 있고 움직이지 않는다. 예전의 액정 정면에서 물러나는 카메라 무빙(`playIntro`)과 그 앞에 깔던 정면샷(`handheld/boot-shot`, `?capture=boot-shot`)은 2026-12-06에 뺐다.

## 나눈 문서

| 문서 | 내용 |
|---|---|
| [home/crtMonitor.md](home/crtMonitor.md) | CRT 모니터 모델·화면 렌더 타깃 |
