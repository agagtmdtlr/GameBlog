# 문서 색인

기능별 규칙과 분석 문서의 위치를 모아 둔 곳이다.

## 기능별 문서

| 기능 | 해당 작업 | 규칙 | 분석 |
|---|---|---|---|
| 메인 페이지 | 첫 화면 휴대용 게임기 보기(파츠별로 만들어 합친 three.js 3D 모델, 액정에 미리 보기를 어두운/빈 픽셀로 디더링해 띄우기, 십자·A·B 버튼으로 넘기고 열기, 나무 책상 바닥과 게임기 옆에 놓인 잡지·옛 키보드 소품, 지금 시각을 보이는 디지털 탁상 시계(화면 크기마다 늘 보이는 자리 고르기)와 그 곁의 투명한 물컵, 떨어뜨린 듯 어지럽게 쌓인 게임 디스크 무더기(차례로 떨어뜨려 쌓기), 게임기 곁에 풀어 놓은 유선 이어폰(외부 모델), 외부 저작물 저작권 표시(오른쪽 아래 © 버튼과 Credits 패널), 창 틈새로만 드는 햇빛, 공기 중에 보이는 부피 빛줄기(volumetric god ray), 빛줄기 안에서 반짝이며 떠다니는 먼지, 액정 LOADING 로딩 화면과 카메라 무빙, 게임기에 초점을 모으는 피사계 심도(DOF) 후처리), 코믹 프레임과 아치형 카드 목록 보기(호를 따라 늘어선 카드, 가운데 포커스, 휠·끌기로 넘기기, 보기 바꾸기 버튼), 오림 글자 제목, 컷 배치(다각형·여백)와 컷 나누기, 컷에 넣는 콘텐츠(미리 보기 그림·영상·YouTube 썸네일, 씬·미니 게임·YouTube·외부 주소로 가기), 씬에서 메인으로 돌아가기 | [rules/world.md](rules/world.md) | [analysis/home.md](analysis/home.md) |
| 색칠 놀이와 미니 게임 | 해 질 녘 집 한 채와 방 안을 자유 시점으로 돌아다니며 메시를 눌러 무작위 색을 채우는 색칠 놀이(`games/coloring/`), 집 배치(겉벽·문·창·가로등·나무·사람·하늘·해, 방 안 가구), 문 칠하면 열리기와 드나들기, 다 칠하면 살아나는 물체(해 그림자·조명 빛·사람 눈과 목소리), 방 안 가구 자리를 편집기에서 옮기기(튜닝 `objects`, 바닥 판), PBR 재질(나무·종이·금속…), 다시 칠하기 막음과 다음 색·칠한 수 표시, 벽 충돌, 자유 시점 카메라와 조작, 칠하기 셰이더·선 테두리, 색 묶음, 클리어 연출, 엔진 없는 미니 게임 계층(`games/`, `?game=<id>`)과 새 게임 추가 | [rules/world.md](rules/world.md) | [analysis/coloring.md](analysis/coloring.md) |
| 2048 | 판을 밀어 같은 숫자 타일을 합치는 미니 게임(`games/game2048/`), 밀기·합치기 규칙, 타일 색, 애니메이션, 점수와 최고 점수, 이김·끝 표시 | [rules/world.md](rules/world.md) | [analysis/game2048.md](analysis/game2048.md) |
| 뱀 | 판 위를 나아가며 열매를 먹고 길어지는 3D 미니 게임(`games/snake/`), 여러 게임이 함께 쓰는 칸 위의 몸 움직임(`lib/gridSnake/`), 방향 받기·부딪힘·빠르기 규칙, 몸·머리·열매 그리기, 칸 사이 매끄러운 움직임, 카메라 맞추기, 끌기 입력, 멈추기, 기록 | [rules/world.md](rules/world.md) | [analysis/snake.md](analysis/snake.md) |
| 룰렛 체스 | 3D 판에서 컴퓨터와 두는 미니 게임(`games/chess/`), 수마다 다음 수를 둘 사람(나·컴퓨터)을 정하는 룰렛, 차례인 사람의 바탕색과 판 돌리기, 번갈아 두는 백·흑, 체크메이트·되돌리기 금지 규칙, 규칙 엔진(캐슬링·앙파상·승진·무승부), 컴퓨터 상대의 메이트 우선·알파-베타 탐색·세기·웹 워커, 판·기물 모양과 움직임, 기록 | [rules/world.md](rules/world.md) | [analysis/chess.md](analysis/chess.md) |
| 타워 뱀 | 뱀 변형 미니 게임(`games/towerSnake/`, `?game=tower-snake`), 29 × 29 판과 머리를 따라가는 카메라, 울타리에서 꺾기, 몸 지나가며 마디 잃기, 무적, 미니맵, 타워 상자와 타워 넷(먹으면 꼬리에 붙음, 40마디 한계), 적 넷과 무리(머리에 닿으면 마디 잃음), 타워 자동 공격(화살·대포 범위·얼음 느려짐·번개 튀기, 처치 수), 맞음 번쩍임·처치 색종이·사거리 원, 기록과 왕관(가장 오래 버틴 시간), 메인 페이지 컷, 봇으로 맞춘 수치, 2분부터 강해지는 적(체력·빠르기), 템포를 올린 값(빠른 뱀·적, 1.5초마다 무리) | [plans/towerSnake.md](plans/towerSnake.md) | [analysis/towerSnake.md](analysis/towerSnake.md) |
| 플레이 기록 | 미니 게임의 기록을 이 기기의 브라우저(IndexedDB)에 남기기(`lib/save/`), 누적 수치·판 기록·하다 만 판, 형식 버전과 옮기기, 새 게임에 붙이기, 보류한 서버 연동 | [rules/world.md](rules/world.md) | [analysis/saveRecords.md](analysis/saveRecords.md) |
| 오림 글자 | 종이를 찢어 오린 글자를 이어 붙인 제목(`lib/ransomText/`), 영어만 지원, 글꼴·종이 색·찢긴 가장자리, DOM 캔버스나 빌보드·텍스처에 그리기 | [rules/world.md](rules/world.md) | [analysis/ransomText.md](analysis/ransomText.md) |
| 월드 컨셉과 구조 | 글 없이 그래픽으로 전달하는 컨셉, 지워진 콘텐츠·작동 영역 시스템의 참고 커밋 | [rules/world.md](rules/world.md) | [analysis/threejs.md](analysis/threejs.md) |
| 엔진·콘텐츠 계층과 씬 | 코어 엔진(`engine/`)과 콘텐츠(`content/`)의 역할 나누기, 씬 정의(`SceneDefinition`)와 그래픽 등록(`Graphics`), 새 씬·씬 셰이더 추가, 셰이더별 정점 속성(`GeometryData`, `VertexLayout`)과 셰이더 등록(`defineShader`), 씬 바꾸기, 가져오기 규칙 검사 | [rules/world.md](rules/world.md) | [analysis/architecture.md](analysis/architecture.md) |
| 입력과 조작 | 키보드·마우스·터치 입력, 가상 조이스틱(캔버스 왼쪽 절반), 일시 정지, 조작 안내 | 없음 | [analysis/input.md](analysis/input.md) |
| 플레이어 캐릭터 | 구체 몸과 다리의 모양, Blender 모델, 서기·걷기 키프레임 애니메이션, 물리 몸체 | [rules/character.md](rules/character.md) | [analysis/character.md](analysis/character.md) |
| 문어 외계인 | 행성 위를 떠다니는 문어 꼴 외계인, 챙 머리·눈가리개·더듬이·촉수·광선총 모양, 촉수 스킨 메시, 시작 자리 | 없음 | [analysis/alien.md](analysis/alien.md) |
| NPC | 행성 위를 혼자 돌아다니는 플레이어 모양의 NPC, 색·몸 모양(구·정육면체·피라미드)·시작 위치·걷는 빠르기, 캐릭터끼리 밀어내기, 다가가면 뜨는 인사 말풍선 | 없음 | [analysis/npc.md](analysis/npc.md) |
| 먼 우주 스카이박스 | 큐브맵 텍스처로 그린 아주 먼 배경 우주, 알록달록한 점·반짝이·별·초승달의 개수·크기·색 | 없음 | [analysis/skybox.md](analysis/skybox.md) |
| 별 빌보드 | 행성 둘레의 의인화된 코믹한 별, 별 얼굴 텍스처·개수·배치 | 없음 | [analysis/starfield.md](analysis/starfield.md) |
| 빌보드 일괄 렌더링 | 카메라를 보는 빌보드(별, 햇살, 해 눈)를 모아 한 번에 그리는 계층, 텍스처 아틀라스, 새 빌보드 추가 | 없음 | [analysis/billboard.md](analysis/billboard.md) |
| 비눗방울 띠 | 행성을 소행성대처럼 감싸고 떠다니는 비눗방울, 띠의 기울기·범위·개수·크기, 공전·둥실거림, 무지개빛 막 셰이더 | 없음 | [analysis/bubbles.md](analysis/bubbles.md) |
| 위성 | 행성 주변에 떠서 자전하는 바위 위성, 충돌구 모양 | 없음 | [analysis/moon.md](analysis/moon.md) |
| 우주인 스티커 | 위성 곁에 떠 있는 잡지 오림 스티커 꼴의 우주인 사진, 스티커 그림 만들기, 자리·크기·둥실거림, 파일에서 불러오는 빌보드 그림 | 없음 | [analysis/astronaut.md](analysis/astronaut.md) |
| 인공위성 | 행성을 도는 인공위성, 몸통·접시 안테나·태양 전지판 모양, 해를 따라 도는 전지판, 궤도와 궤적 고리, 접시에서 퍼지는 신호 물결 | 없음 | [analysis/satellite.md](analysis/satellite.md) |
| 표면 장면 | 행성 표면에 놓는 객체(아날로그 텔레비전 모형, 로켓 모형)의 장면 파일, 위치·방향(`heading`)·크기·색·충돌, 객체 추가, 편집기에서 표면을 따라 옮기기와 장면 파일 저장(결정 C8, `surfaceSceneFile.ts`), 로켓·텔레비전 모형 모양, 텔레비전 화면의 YouTube 영상 | 없음 | [analysis/surfaceScene.md](analysis/surfaceScene.md) |
| 몽환적인 땅 | 행성 땅의 언덕·높이 함수, 파스텔 색 물결, 둥근 지형물(언덕·기둥·공·막대사탕)의 수·크기·색·충돌, 땅 충돌 | [rules/world.md](rules/world.md) | [analysis/terrain.md](analysis/terrain.md) |
| 바람 부는 초원 | 새 지형 씬(`content/meadow/`, `?scene=meadow`), 큰 구로 만든 넓은 분지의 높이 함수·가장자리, GPU 해시로 만드는 카메라 둘레 잔디 격자, 바람(방향·세기·돌풍 띠), 잎 휘기·떨림·꽃, 몸이 잔디 밀어내기, 하늘에 절차적으로 스폰되는 검은 텔레비전(「골콩드」)과 텔레비전을 매단 줄, 비, 번개, 바다처럼 너울지는 땅, 안개 속을 걷는 원경의 거인, 사람 눈 높이의 1인칭 카메라(캐릭터 모델 없음), 캠코더 화면(뷰파인더 HUD, 실시간 녹화 시간, 필름 그레인, 렌즈 왜곡·젖은 렌즈 흐림·렌즈 빗방울 후처리(Élie Michel의 셰이더를 옮김)), `Environment.worldCenter`·`shadowCenter`·`fog`(거리 안개), 잔디 가시거리 | [rules/world.md](rules/world.md) | [analysis/meadow.md](analysis/meadow.md) |
| 기차 | 행성 표면의 스플라인 선로(레일·침목), 노선 조절점, 선로를 도는 기차의 차량·빠르기·충돌, 굴뚝 연기 | 없음 | [analysis/train.md](analysis/train.md) |
| 해 | 행성을 도는 해, 햇살 빌보드, 캐릭터를 보는 눈, 궤적 고리, 해와 맞춘 직사광 방향, 낮과 밤 | 없음 | [analysis/sun.md](analysis/sun.md) |
| 리소스 저장소 | 그림·모델·영상·원본 파일을 git 대신 Cloudflare R2에 두기, `assets/manifest.json`(이름 → 해시 이름), `assets:add`·`draft`·`promote`·`status`·`push`·`pull`·`check`·`gc`·`build`·`watch` 명령, 로컬 시험 자리 `.assets/local/`(모든 워크트리가 함께 씀)와 확정, 초안 항목, 편집기 리소스 칸·"미리 보기 자리에", 목록 병합 드라이버, 쓰지 않는 파일 정리, `assetUrl`로 부르기, CORS·캐시 헤더, 개발 서버의 `/__assets/`(로컬 → 캐시 → R2 받아 내주기), 업로드 키 파일(저장소 밖)과 경로 파일, 미리 보기 올리기, R2 운영(버킷·r2.dev 공개 주소·CORS 정책·API 토큰 설정, 리소스 더하기·바꾸기·원본·새 PC·워크트리 절차, 토큰 바꾸기, 도메인으로 옮기기, 비용과 무료 범위, 문제 해결) | [rules/assets.md](rules/assets.md) | [analysis/assets.md](analysis/assets.md), [analysis/r2.md](analysis/r2.md) |
| 공용 셰이더 | 게임·씬이 함께 쓰는 셰이더 엔진(`lib/shading/`), 툰·외곽선·PBR 스타일과 재질 만들기, 공용 GLSL 조각(톤 매핑·sRGB, 툰 단계, 인스턴싱, PBR 빛, 절차 재질 무늬)과 `#include <shading/...>`, 공용 재질 프리셋 목록(`materialPresets.ts`)과 PBR 재질 슬롯(`pbrLookSlot`), 새 스타일 추가, 셰이더를 새로 만들기 전에 공용 먼저 쓰기 | [rules/shading.md](rules/shading.md) | [analysis/shading.md](analysis/shading.md) |
| 셰이더 편집기와 튜닝 | 콘텐츠 위쪽 설정 버튼(⚙)과 배포 사이트에서 값 바꾸기(보는 사람의 브라우저에 기억, 처음대로), 편집기 실행하기(개발 서버, 콘텐츠별 `&edit` 주소, 저장 폴더, 안 될 때), 콘텐츠의 보이는 값(셰이더 색·세기·거리·크기)을 셰이더 페이지별 스키마(`tuning.ts`)와 값(`tuning.json`)으로 두기(`lib/tuning/`), 개발 서버에서 `&edit`나 `` ` `` 키로 여는 편집기(`src/editor/`, 왼쪽 콘텐츠·오른쪽 셰이더 한 장씩 넘기는 패널), 값 바꾸기·저장(`tools/tuning/`, `/__tuning/save`), 원문 파일 열기·색 깜빡이기·A/B 비교·프리셋·화면 찍기, 실행 취소·다시 하기(`Ctrl+Z`, ↶ ↷), 오브젝트 모드(셰이더·오브젝트 탭, 화면과 목록에서 오브젝트 고르기, 겹친 것 다시 누르기, 경계 상자 겹 그림, `&mode=objects&object=`), 편집 대상 등록부(`lib/editable/`, `defineEditScene`, 제 좌표 경계 상자와 광선 고르기), 기준 자리 값 `transform`과 오브젝트 배치 페이지(`kind: 'objects'`), 끌어 옮기기·돌리기·크기(`W`·`E`·`R`, `Shift` 맞춤, 판 위 2D 손잡이, `place.ts`), 재질 값 `material`과 재질 슬롯 바꾸기(`EditableObject.materials`, 처음 재질), 구 표면 자리(`space: 'sphere'`, 위도·경도·방향, `placement.sphere()`, `PlacementSpace`)와 엔진 씬 편집 창구(`Graphics.canvas`·`viewProjection`), 값을 다른 파일에 두는 페이지(`store`, `saveFiles`)와 장면 파일 저장 경로, 새 값·콘텐츠를 튜닝으로 옮기기, 콘텐츠 오브젝트를 편집기에 붙이는 절차, 콘텐츠별 페이지 | [rules/shading.md](rules/shading.md), [rules/world.md](rules/world.md) | [analysis/tuningEditor.md](analysis/tuningEditor.md) |
| 스크린 스페이스 후처리 | 화면 후처리를 모듈(`ScreenPass`)로 나눠 순서대로 늘어놓는 체인(`lib/shading/post/`, `ScreenPassChain`), 체인 순서를 콘텐츠 튜닝 `post.chain`(목록 값)에 두기와 모듈 목록 `PASS_MODULES`·`ScreenPassList`, 편집기 후처리 순서 페이지(더하기·빼기·옮기기), 모듈 사이 선형 Half-float과 sRGB 입출력(`screenRead`·`screenWrite`), 덧입히기(display) 모듈, 순서 검사와 알파 규약, 엔진 `setScreenPasses`와 엔진 밖에서 체인 쓰기, 내장 재질 sRGB 고침(`writeSrgbToTargets`), 모듈(피사계 심도·부피 빛줄기·렌즈 왜곡·젖은 렌즈·필름 룩)과 튜닝 페이지, 새 모듈 추가 | [rules/shading.md](rules/shading.md) | [analysis/screenPass.md](analysis/screenPass.md) |
| 브랜치와 병합 대기열 | 여러 세션의 작업 브랜치·워크트리(`task:start`), `main` 반영을 차례로(`task:check`·`task:land`, 잠금·번호표, 다시 테스트 생략), 정리(`task:drop`, 정션), 미리 보기 자리 하나(포트 25180, `task:preview` 받기·기다리기·넘겨받기·돌려주기, `tools/dev/slot.mjs`, 서버가 `EACCES`로 안 뜰 때 Windows 포트 예약·동적 포트 범위, 동적 범위 밖 포트), 세션별 로컬 기록(`task:overlay`, `run`·`promote`), `launch.json` 병합 드라이버, 리소스 브랜치 자리, 브라우저 저장소 이름 공간, git `reference-transaction` 훅과 Claude Code 가드 훅, `gitflow` 테스트 | CLAUDE.md "브랜치와 커밋" | [analysis/gitFlow.md](analysis/gitFlow.md) |
| three.js 렌더러 | 렌더러, 그림자 패스, 툰 셰이더와 재질, 셰이더 규약, three.js 버전 변경, 브라우저 확인 방법 | [rules/threejs.md](rules/threejs.md) | [analysis/threejs.md](analysis/threejs.md) |

## 프로젝트 전체

- [../README.md](../README.md): 저장소 소개, 조작, 시작 방법
- [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md): 현재 구조, 기능, 명령어, 알려진 한계
- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md): 결정 배경과 앞으로의 계획
- [plans/assetStore.md](plans/assetStore.md): 리소스 저장소 분리(로직은 git, 텍스처·모델·영상은 Cloudflare R2), 해시 이름 목록·올리기 명령·실행 시 주소, 사용자가 준비할 것과 결정 (2026-12-01 완료, 지금 구조는 [analysis/assets.md](analysis/assets.md), 운영은 [analysis/r2.md](analysis/r2.md))
- [plans/assetEditing.md](plans/assetEditing.md): 리소스 편집 과정(고치는 동안 R2에 올리지 않기), 로컬 시험 자리 `.assets/local/`, 초안 항목, 튜닝 편집기의 리소스 페이지와 화면 찍기 → 미리 보기 자리, 스크립트 리소스 자동 다시 만들기, 버린 파일 정리 `assets:gc`, 개발 서버가 R2를 받아 내주기, 롤백하지 않는 까닭, 브랜치·워크트리 작업 방식과 부딪히는 곳(워크트리 지우기, `main`에서 확정, 목록 병합 충돌)과 대책, 결정 E1~E8 (2026-12-01 완료, 지금 구조는 [analysis/assets.md](analysis/assets.md))
- [plans/assetGuard.md](plans/assetGuard.md): 리소스 git 유입 막기(검사 하나를 커밋 전 훅·늘 도는 테스트·CI에서 같이 쓰기, 확장자·내용·크기·인라인 base64 기준, `.gitignore`), 지금 빈틈과 실험, 결정 G1~G5 (2026-12-01 계획, 단계 2 늘 도는 테스트 `repo`는 완료)
- [plans/contentEditor.md](plans/contentEditor.md): 콘텐츠 세부 조정 환경(튜닝 편집기에 오브젝트·후처리 모드 더하기: 오브젝트 고르기와 이동·회전·크기 기즈모, 재질 슬롯과 재질 프리셋 바꾸기, 후처리 모듈 더하기·빼기·순서 바꾸기를 체인 목록 데이터로), 별도 에디터와 웹 방식 비교, 지금 빠진 것, `tuning.json`에 `transform`·`materialRef`·`passList` 값 종류 더하기, 기준 자리와 놓이는 공간, 시범 콘텐츠(메인 페이지 책상), 저장 → 테스트 → 배포, 단계, 결정 C1~C9 (2026-12-02 설계 확정, 모두 제안대로. 단계 1 후처리 체인 데이터화, 단계 2 편집 대상 등록·고르기·실행 취소와 엔진 씬 창구 결정, 단계 3 기준 자리 값과 끌기 손잡이, 단계 4 재질 프리셋과 재질 슬롯 2026-12-03, 단계 5 행성 표면 객체 옮기기와 장면 파일 저장, 단계 6 색칠 놀이 방 안 가구, 단계 7 문서 2026-12-04. 2026-12-04 완료, 지금 구조는 [analysis/tuningEditor.md](analysis/tuningEditor.md))
- [plans/mergeQueue.md](plans/mergeQueue.md): 병합 대기열(여러 세션의 `main` 반영을 도구 하나가 차례대로: `task:start`·`sync`·`check`·`land`, 잠금과 번호표, 합친 결과 테스트와 다시 테스트 생략 규칙, 정리), 손 병합을 막는 git `reference-transaction` 훅과 Claude Code `PreToolUse` 훅, 함께 쓰는 자리와 자주 부딪히는 파일, 세션별 개발 서버 미리 보기 충돌 가설 검증(`.claude/launch.json` 고쳐 쓰기·포트 5176 겹침 기록)과 세션별 로컬 기록과 반영(git 밖 `overlay/<브랜치>/`에 적기 → 실행 인자로 찾아 겹쳐 쓰기 → 병합 때 `promote`로 버전 파일에 반영, `run`·`promote` 두 꼴, 리소스 흐름과 같은 꼴, `launch.json` 이름별 병합 드라이버), 고정 미리 보기 자리(`wt-1`~`wt-6`, `task:preview`), 원래 폴더 서버의 튜닝 저장, 세션별 자료와 공용 자료 구분 점검과 섞인 곳 대책(리소스 시험·중간 결과의 브랜치 자리 `@<브랜치>/`, 개발 서버 브라우저 저장소 이름 공간, `package-lock.json`이 다를 때만 따로 설치·vite 캐시), 결정 M1~M14 (2026-12-02 완료, 지금 구조는 [analysis/gitFlow.md](analysis/gitFlow.md))
- [plans/shaderEditor.md](plans/shaderEditor.md): 셰이더 파라미터 편집기(개발 서버에서 콘텐츠의 셰이더·시각 값을 실시간으로 바꾸고 콘텐츠 폴더의 `tuning.json`에 저장), 지금 값이 흩어진 곳, 구조, 단계, 확인할 결정, 왼쪽 콘텐츠·오른쪽 셰이더 한 장씩 넘기는 패널 화면 구상 (2026-11-29 완료, 지금 구조는 [analysis/tuningEditor.md](analysis/tuningEditor.md))
- [plans/screenPass.md](plans/screenPass.md): 스크린 스페이스 후처리 체인(화면 후처리를 모듈 `ScreenPass`로 나눠 콘텐츠가 순서대로 늘어놓기, `lib/shading/post/`의 `ScreenPassChain`), 모듈 사이 선형 Half-float과 입구·출구 sRGB 변환, 덧입히기(display) 모듈, 순서 검사(`warps` 뒤 `needsDepth` 금지), 알파 규약, 엔진 `setScreenPasses`, 옮길 모듈(DOF·부피 빛줄기·렌즈 왜곡·젖은 렌즈·필름 룩)과 튜닝·편집기 켜고 끄기, 단계, 결정 P1~P11 (2026-12-02 완료, 지금 구조는 [analysis/screenPass.md](analysis/screenPass.md))
- [plans/towerSnake.md](plans/towerSnake.md): 타워 뱀(뱀 변형, 몸 마디마다 타워를 싣고 몰려오는 적을 막는 미니 게임) 개발 계획서 (2026-11-28 완료)

## 문서 구분

| 경로 | 담는 내용 | 작성 기준 |
|---|---|---|
| `rules/<기능>.md` | 지켜야 할 규칙 | 사용자가 정했거나 확인한 내용, 코드와 테스트가 강제하는 내용 |
| `plans/<기능>.md` | 아직 만들지 않은 기능의 개발 계획 | 사용자 요청과 제안. 확인할 결정을 따로 적는다. 개발이 끝나면 분석 문서로 넘긴다 |
| `analysis/<기능>.md` | 구조, 수정 파일, 절차 같은 사실 | 코드를 분석한 결과. 맨 위에 기준 커밋을 적는다 |

## 새 기능 문서 추가

1. `analysis/<기능>.md`에 분석 결과를 쓰고, 기준 커밋과 규칙 문서 링크를 맨 위에 둔다.
2. 규칙이 있으면 `rules/<기능>.md`에 쓰고, 분석 문서 링크를 맨 위에 둔다.
3. 위 표에 한 줄을 추가한다.
