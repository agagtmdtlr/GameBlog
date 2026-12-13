# 책상 소품과 게임기

메인 페이지의 책상과 그 위 소품(게임기, 키보드, 마우스, 장패드, 디스크, 잡지, 시계, 물컵, 달력, 이어폰, 스피커, 컴퓨터 본체)의 모양·리소스·놓임을 다룬다. [home.md](../home.md)에서 나눈 문서다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../../rules.md)의 "컨셉"(실제 회사 이름·로고·캐릭터를 쓰지 않음), "리소스"

## 고칠 곳

- **자리:** 배치 파일 `handheld/layout.json`의 `objects`. 편집기 오브젝트 모드(배치 앱, [layoutApp.md](../../tools/layoutApp.md))에서 옮긴다. 종류 명세(이름, 옮길 축, 재질 슬롯)는 `handheld/deskLayout.ts`, 만들기·옮기기는 `graphics/deskObjects.ts`. 책상(`studentDesk.ts`)은 고르기만 된다. 소품은 책상 끝(`DESK_EDGES`) 안에 둔다 (`handheld.test.ts`가 본다).
- **재질:** 튜닝 `materials`의 슬롯(`<id><슬롯>`, 예 `keyboardKeys`). 그림은 두고 마감만 바꾼다. `original`이 코드의 재질이다.
- **모양:** 각 파일의 대문자 상수(`KEYBOARD`, `MOUSE`, `DESK_MAT`, `CALENDAR`, `SPEAKER`, `COMPUTER`, `CLOCK`, `DISCS` …). 월드 1 = 9cm(게임기 몸체 너비).

## 종류

경로는 `src/content/home/handheld/graphics/` 기준이다.

| 소품 | 파일 | 요점 |
|---|---|---|
| 게임기 | `handheldModel.ts`, `parts/` | 아래 "게임기". x·y·돌림만 |
| 옛 키보드 | `deskKeyboard.ts` | 101키, 키캡이 눌린다. 윗 케이스 테두리(`topCase`)에 키가 한 단 내려앉고, 키캡은 `capRest`만큼 떠 끝까지 눌러도 밑판에 닿지 않는다 |
| 볼 마우스 | `deskMouse.ts` | 아래 |
| 장패드 | `deskMat.ts` | 아래 |
| 디스크 무더기 | `deskDiscs.ts`, `discPile.ts` | 물리 없이 하나씩 떨어뜨려 쌓는다(`dropPile`). 잡지·게임기 위에 걸치므로 셋 중 하나를 옮기면 다시 쌓는다. 디스크 둘·케이스 넷에 실제 Wii 라벨·표지 사진(`handheld/disc-*`, `case-*`) |
| 잡지 | `deskMagazine.ts` | 실제 잡지 표지 사진 `handheld/magazine-cover`. 마스트헤드는 블로그 제목 |
| 탁상 시계 | `deskClock.ts`, `../clockFace.ts` | 80년대 LED 시계, 기기 시각 `HH:MM`. 0.5초마다 읽어 바뀔 때만 다시 그린다 |
| 물컵 | `deskGlass.ts` | 투명 물컵. 시계와 따로 놓인다 |
| 스탠드 달력 | `deskCalendar.ts`, `../calendarPage.ts` | 아래 |
| 유선 이어폰 | `deskEarphones.ts` | 외부 모델 `handheld/earphones` (CC BY 4.0) |
| 스피커 한 쌍 | `deskSpeaker.ts` | 아래 |
| 컴퓨터 본체 | `deskComputer.ts` | 아래 |
| CRT 모니터 | `deskMonitor.ts` | [crtMonitor.md](crtMonitor.md) |

외부 사진·그림·모델은 모두 `credits.ts`의 `CREDITS`에 권리 표시가 있다.

## 책상

90년대 학생 책상 (`studentDesk.ts`, 2026-12-13 사용자 요청: 레트로 샘플 시트 여섯 후보에서 골랐다. 전에는 화면을 덮는 호두나무 판 한 장).

- **모양 (`DESK`):** 150 × 80cm 상판(두께 약 3cm), 높이 75cm. 둥근 갈색 PVC 테두리 상자 위에 참나무 무늬 라미네이트 판을 얹어 윗면 둘레에 PVC 띠가 보인다. 오른쪽 아이보리 서랍장(서랍 셋, 라미네이트 앞판, 갈색 손잡이), 왼쪽 옆판, 뒤 가림판. 뒤 끝은 벽에 붙고 아래는 장판이다 (`room`, 고르지 않음).
- **구도:** 메인 카메라에 상판 전체와 앞 모서리, 서랍장 윗부분이 걸친다. CRT 깊이(약 40cm)가 커서 모니터는 벽 쪽 뒤 줄에, 키보드·장패드와 작은 소품은 앞 30cm 띠에 모은다.
- **빛:** 그림(라미네이트·벽지·장판)은 캔버스로 그린다. 창빛 배율은 상판 `sunBoost`, 몸통 `bodyBoost`. PVC·서랍·옆판은 방 빛을 `fillBoost`배 받는다. 벽·바닥은 방(`deskRoom.ts`, [home.md](../home.md) "게임기와 책상 보기")에 있다.

## 게임기

- **모델:** 파츠 자리를 정면 그림 좌표(몸체 100 × 164)로 `layout.ts`에 적고 `toModel`로 옮겨 파츠(케이스, 테두리, 액정, 표시등, 제목, 십자, A·B, SELECT·START, 스피커, 렌즈)가 그대로 합쳐진다. 0.01배(몸체 너비 1). 책상 판은 36° 눕힌다(`POSE`). 상표·글은 없다.
- **구멍 (`sockets.ts`, `parts/sockets.ts`):** 버튼은 앞면 구멍에서 나온다: 테두리 → 입술 → 얕은 접시 → 버튼과 틈(`SOCKET.gap`)을 둔 벽 → 짙은 밑바닥(`depth`). 윤곽은 three.js 없는 점 목록이라 테스트가 겹침·틈·깊이를 본다.
- **함정:** 케이스 밀기의 둥근 깎기(`bevel`)는 `Shape.holes`에도 걸려 구멍이 좁아진다. 그래서 밀어 낸 몸체에서 앞 뚜껑만 빼고 같은 윤곽(같은 `curveSegments`)에 구멍을 뚫은 면을 끼운다(`caseShell.ts`).

## 장패드

키보드 밑 긴 천 장패드(`deskMat`, 슬롯 `deskMatPrint`). 그림은 리소스 `handheld/desk-mat`(남의 일러스트를 가로로 돌리고 상표 글자를 덮어 지움). 약 77 × 39cm, 두께 3mm, 고무 옆면과 박음질 띠. 남색 방 빛에 묻혀 인쇄면에 `printGain`을 곱한다.

- 키보드 가운데가 장패드 위면 두께만큼 든다(`deskObjects.ts`의 `onMat`). 장패드를 옮기면 키보드를 다시 놓는다. 다른 소품은 들지 않아 장패드 위에 두면 3mm 묻힌다.

## 볼 마우스

80년대 볼 마우스(`mouse`, 슬롯 `mouseBody`), 6.4 × 11cm. 특정 제품 모양은 따르지 않는다.

- **모양:** 둥근 네모 윤곽(`outline`), 옆 벽(`wall`) 위 휜 윗면(`crown`), 손바닥 쪽 봉우리(`top`). 윗면 고리는 모서리 쪽에 몰린 간격과 고른 간격을 반씩 섞는다 (가운데가 성기면 버튼 자리 파기가 번진다).
- **버튼:** 몸체 앞쪽을 얕게 파고(`buttons.recess`) 판 둘을 얹는다. `skirt`가 파인 경계를 가린다. 누르면 뒤끝 경첩으로 앞 끝이 `press.travel`만큼 내려간다 (통째로 내리면 경계가 톱니처럼 드러난다). 누르는 동안만 눌리고 다른 동작은 없다.
- **주의:** 선이 바로 뒤 오른쪽 스피커를 돌아 간다. 둘 중 하나를 옮기면 선이 스피커를 지나지 않는지 본다. 장패드에 올리면 키보드처럼 들어야 한다.

## 스탠드 달력

왼쪽 모니터 앞의 ㅅ자 탁상 종이 달력(`calendar`, 슬롯 `calendarPaper`), 약 15 × 10cm, 리소스 없음. 맨 앞 장은 기기 날짜로 이번 달을 캔버스에 그린다(일요일 시작, 일 빨강·토 파랑, 오늘에 조금 투명한 빨간 체크). 날짜 칸 계산은 `calendarPage.ts`(DOM 없음, 테스트). 시계 타이머가 날이 바뀔 때만 다시 그린다. 종이에 `paperGain`, 방 빛에 `roomBoost`.

## 스피커

주인공 모니터 양옆의 90년대 스피커(`speakerLeft`·`speakerRight`, 종류 `speaker`, x·y·돌림만), 약 10 × 12 × 20cm, 리소스 없음. 타공 그릴(캔버스 + `mapBump`), 음량 손잡이, 초록 표시등, 고무 받침. 케이스는 모니터 값(`MONITOR.caseColor`·`caseFill`·`roomBoost`)을 그대로 써서 함께 바뀐다. 모니터·달력을 옮겨도 따라가지 않으므로 함께 옮긴다.

## 컴퓨터 본체

주인공 모니터 밑에 깐 90년대 가로형 데스크톱 본체(`computer`, 2026-12-13 사용자 요청), 약 43 × 39 × 14cm, 리소스 없음. 앞판 오른쪽에 5.25" CD-ROM 칸과 3.5" 플로피 칸, 왼쪽에 빨간 7세그먼트 MHz 표시창(`COMPUTER.mhz`, 숫자 그리기는 `clockFace.ts`의 `digitSegments`), 표시등 셋(전원·터보 켜짐, HDD 꺼짐), 열쇠 구멍, 리셋·터보·전원 버튼, 아래 띠에 통풍 틈이 있다. 누르기 반응과 움직임은 없다.

- 케이스는 스피커처럼 모니터 값(`MONITOR.caseColor`·`caseFill`·`roughness`)을 쓴다. 재질 함수는 둘이 함께 쓰는 `caseMaterial.ts`.
- **모니터와 함께 옮긴다:** 모니터는 `layout.json`에서 본체 높이(`COMPUTER.height`, 1.55)만큼 들어 올린 다섯째 값으로 본체 위에 따로 놓여 있다. 본체를 옮기면 모니터도 같은 만큼 옮긴다. 본체 앞면 바로 앞이 키보드 뒤끝이라 키보드를 뒤로 밀면 본체에 묻힌다.

