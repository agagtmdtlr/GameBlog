# 프로젝트 개요

현재 구현된 구조와 기능을 기록하는 문서다. 결정 배경과 앞으로의 계획은 [개발 계획서](DEVELOPMENT_PLAN.md)에 둔다.

- **분석 기준:** 커밋 `cc0d160` (2026-11-21, 전체 문서 재검토)
- **공개 URL:** <https://agagtmdtlr.github.io/GameBlog/>
- **관리 규칙:** 폴더 구조, 기능, 조작, 알려진 한계가 바뀌면 같은 변경에서 이 문서도 고치고 기준 커밋을 갱신한다.

## 1. 컨셉

첫 화면은 휴대용 게임기 메인 페이지로, 파츠별로 만들어 합친 게임기 3D 모델의 액정에 콘텐츠 미리 보기를 옛 액정처럼 어두운 픽셀과 빈 픽셀로만 띄우고 버튼으로 넘기거나 열어 그 콘텐츠(3D 씬, 미니 게임)로 간다. 게임기 옆 책상의 디지털 탁상 시계는 지금 시각을 보이고, 곁에 투명한 물컵이 놓여 있다. 코믹 프레임 보기와 카드 목록 보기는 코드만 남기고 숨겼다 (2026-12-02) ([analysis/home.md](analysis/home.md)). 미니 게임으로 해 질 녘 3D 집 한 채를 자유 시점으로 돌아다니며 물체를 눌러 무작위 색을 채우고, 문을 칠하면 열려 방 안 가구까지 칠하고, 다 칠한 해·조명·사람이 그림자·빛·눈과 목소리로 살아나는 색칠 놀이([analysis/coloring.md](analysis/coloring.md))와 판을 밀어 같은 숫자 타일을 합치는 2048([analysis/game2048.md](analysis/game2048.md)), 3D 판 위에서 열매를 먹고 길어지는 뱀([analysis/snake.md](analysis/snake.md)), 3D 판에서 수마다 룰렛이 다음 수를 둘 사람(나·컴퓨터)을 정하는 룰렛 체스([analysis/chess.md](analysis/chess.md))가 있다. 콘텐츠의 중심은 3D 플레이 공간이다. 내용은 **글이 아니라 그래픽과 플레이 상호작용으로만 전달**한다. 방문자는 작은 행성 위에서 구체 몸에 두 다리가 달린 캐릭터로 걸어 다닌다. 표면에는 스플라인 선로를 따라 도는 기차가 있다. 하늘에는 행성을 도는 해, 제자리에서 자전하는 위성, 궤적 선을 그리며 행성을 도는 인공위성, 행성을 띠처럼 감싸고 떠다니는 비눗방울, 얼굴이 있는 별들이 떠 있다. 렌더링은 three.js로 하고, 셰이더는 직접 작성한다.

## 2. 기술 구성

| 항목 | 내용 |
|---|---|
| 그래픽스 | three.js 0.187 (WebGL2). 직접 작성한 툰 셰이더(`toon.frag`)를 `RawShaderMaterial`로 사용. 적용 내용은 [analysis/threejs.md](analysis/threejs.md). 게임·씬이 함께 쓰는 셰이더는 공용 셰이더 엔진(`lib/shading/`, [analysis/shading.md](analysis/shading.md)) |
| 개발 도구 | TypeScript, Vite, Vitest, `@types/three` (모두 개발 시에만 사용) |
| 리소스 | 그림·모델·영상은 git이 아니라 Cloudflare R2(공개 버킷, r2.dev 주소)에 두고 `assets/manifest.json`으로 부른다. 고치는 동안에는 로컬 시험 자리(`.assets/local/`)에서 보고, 작업 브랜치에서 확정할 때 한 번 올린다. 올리기는 사용자 PC에서만 ([analysis/assets.md](analysis/assets.md), [analysis/r2.md](analysis/r2.md)) |
| 배포 | `main` 푸시 시 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 배포 |
| 코드 규모 | TypeScript 7,633줄(엔진 2,343줄, 콘텐츠 5,276줄), 셰이더 413줄, CSS 232줄, 테스트 2,364줄 (2026-11-24) |
| 빌드 크기 | 메인 페이지 JS 14.66KB (gzip 6.45KB, 오림 글자 포함), 씬을 열 때 받는 JS 776.79KB(엔진 `app` 391.88KB, `frame` 267.00KB, 콘텐츠 117.91KB, gzip 합 212.51KB), CSS 5.13KB, 행성 미리 보기 69.41KB, 캐릭터 모델 43.48KB, 우주인 스티커 251.48KB (2026-11-24) |

### 명령어

```bash
npm run dev      # 개발 서버. 씬·미니 게임 주소에 &edit를 붙이거나 ` 키로 셰이더 편집기를 연다 (analysis/tuningEditor.md)
npm test         # 단위 테스트 전부
npm run test:only chess   # 게임·콘텐츠 하나(와 계층 규칙)만. 이름 없이 돌리면 목록을 보여 준다
npm run build    # 타입 검사 후 dist/ 생성
npm run preview  # 빌드 결과 미리 보기
npm run assets:status                  # 로컬 시험 자리에서 고치는 리소스 (assets/README.md)
npm run assets:promote -- <이름>        # 고친 리소스를 R2에 올리고 assets/manifest.json에 적기 (작업 브랜치에서)
npm run assets:draft -- <이름> <파일>   # 새 리소스 초안
```

## 3. 폴더 구조

코드는 코어 엔진(`src/engine/`)과 콘텐츠(`src/content/`)로 나뉜다 (2026-11-24). 구조와 새 씬 추가 절차는 [analysis/architecture.md](analysis/architecture.md)에 있다.

```
GameBlog/
├─ index.html                  메인 페이지 자리, 캔버스, 시작·일시 정지 화면(메인으로 링크)의 뼈대
├─ src/
│  ├─ main.ts                  진입점: ?game= 이면 미니 게임, ?scene= 이면 App과 씬을 동적으로 불러와 올리고, 둘 다 없으면 메인 페이지. 씬·게임에 편집기(위쪽 설정 버튼 ⚙)를 붙임
│  ├─ editor/                  셰이더 편집기 (설정 버튼 ⚙, 개발 서버는 tuning.json에 저장, 배포 사이트는 브라우저에 기억): 왼쪽 콘텐츠·오른쪽 패널로 나눈 화면, 셰이더 페이지를 한 장씩 넘김, lil-gui 값 칸 ([analysis/tuningEditor.md](analysis/tuningEditor.md))
│  ├─ games/                   엔진 없는 미니 게임 (?game=<id>, [analysis/coloring.md](analysis/coloring.md))
│  │  ├─ game.ts, index.ts     GameDefinition, GAMES
│  │  ├─ coloring/             색칠 놀이: 집 배치·문·벽(house.ts), 자유 시점(freeCamera.ts), 색 묶음, 판 상태, 기록(records.ts), three.js 그리기(graphics/, shaders/)
│  │  ├─ game2048/             2048: 판 상태(board.ts), 타일 색, 기록(records.ts), DOM 화면 ([analysis/game2048.md](analysis/game2048.md))
│  │  ├─ snake/                뱀: 놀이 상태(snakeGame.ts), 기록(records.ts), three.js 그리기(graphics/, 셰이더는 공용 lib/shading/) ([analysis/snake.md](analysis/snake.md))
│  │  ├─ towerSnake/           타워 뱀: 판 상태(world.ts), 타워 종류(towers.ts), 적(enemies.ts, waves.ts, spatialGrid.ts), 자동 공격(combat.ts), 기록(records.ts), 수치 맞추기 봇(bot.ts), 미니맵, three.js 그리기(graphics/, 사거리 원 shaders/, 툰·외곽선은 공용 lib/shading/) ([analysis/towerSnake.md](analysis/towerSnake.md))
│  │  └─ chess/                룰렛 체스: 규칙(rules.ts), 컴퓨터 상대(ai.ts 메이트 우선·알파-베타, 웹 워커), 기록(records.ts), three.js 판·기물(graphics/) ([analysis/chess.md](analysis/chess.md))
│  ├─ lib/ransomText/          오림 글자: 찢어 오린 종이 글자로 만든 영어 제목 ([analysis/ransomText.md](analysis/ransomText.md))
│  ├─ lib/gridSnake/           칸 위의 뱀 몸 움직임: 방향 받기, 나아가기, 늘이기, 마디 잃기. 뱀과 타워 뱀이 함께 씀 ([analysis/snake.md](analysis/snake.md))
│  ├─ lib/save/                플레이 기록: 이 기기의 IndexedDB에 누적 수치·판 기록·하다 만 판 ([analysis/saveRecords.md](analysis/saveRecords.md))
│  ├─ lib/shading/             공용 셰이더 엔진: 툰·외곽선·PBR 스타일, 공용 GLSL 조각(톤 매핑·sRGB, 툰 단계, 인스턴싱), 스크린 패스 체인과 후처리 모듈(post/) ([analysis/shading.md](analysis/shading.md), [analysis/screenPass.md](analysis/screenPass.md))
│  ├─ lib/tuning/              튜닝: 콘텐츠의 셰이더 값을 셰이더 페이지별 스키마와 tuning.json 값으로 모음, 등록부 ([analysis/tuningEditor.md](analysis/tuningEditor.md))
│  ├─ home/                    메인 페이지: 휴대용 게임기 보기, 코믹 프레임 컷마다 콘텐츠 미리 보기, 아치형 카드 목록 보기 ([analysis/home.md](analysis/home.md))
│  │  ├─ comicLayout.ts        컷 배치(볼록 다각형)와 컷 사이 여백 계산
│  │  ├─ contents.json         넣을 콘텐츠 목록(더한 날, 최신화한 때, 미리 보기, 누르면 갈 곳). 최근에 최신화한 것부터 첫 컷에 놓는다
│  │  ├─ comicContents.ts      contents.json 읽기·검사, 최근 것부터 컷에 놓기, 링크 주소
│  │  └─ comicPage.ts          DOM 그리기
│  ├─ style.css                오버레이 스타일
│  ├─ layers.test.ts           계층 가져오기 규칙 검사
│  ├─ engine/                  코어 엔진: 어떤 씬이 있는지 모른다
│  │  ├─ app.ts                게임 루프, 시작·일시 정지 상태, 포인터 잠금, 씬 올리기(load)
│  │  ├─ scene.ts              엔진·콘텐츠 약속: SceneDefinition, SceneInstance, Controls
│  │  ├─ frame.ts              렌더러 입력 타입 (three.js와 무관), 엔진 기본 메시 이름
│  │  ├─ vertex.ts             정점 속성 묶음 GeometryData, 셰이더가 요구하는 속성 VertexLayout
│  │  ├─ shader.ts             셰이더 등록 모양 ShaderSpec, 셰이더 재질, 엔진이 채우는 uniform
│  │  ├─ math.ts               Vec3, Quat, Mat4 연산
│  │  ├─ random.ts             결과가 늘 같은 난수
│  │  ├─ meshData.ts           three.js 없는 메시 데이터 타입 (단면, 배열, 삼각형 목록)
│  │  ├─ skinning.ts           CPU 스키닝
│  │  ├─ input.ts              키보드, 마우스, 포인터 잠금 상태
│  │  ├─ physics/
│  │  │  ├─ collision.ts       구-땅(높이 함수), 구-상자, 구-캡슐 충돌과 반발
│  │  │  └─ fixedStepper.ts    고정 시간 간격과 보간 비율
│  │  ├─ render/
│  │  │  ├─ renderer.ts        three.js 렌더러: 그림자 패스, 메인 패스, 콘텐츠 등록(Graphics 구현)
│  │  │  ├─ graphics.ts        콘텐츠 등록 창구 Graphics와 셰이더 층 RenderLayer
│  │  │  ├─ geometry.ts        지오메트리 도우미 (GeometryData 변환, 회전체, 배열, 밀어낸 구, 부품 합치기, 엔진 기본 메시)
│  │  │  ├─ toonShader.ts      엔진 툰 셰이더 등록 모양과 툰 재질 → uniform
│  │  │  ├─ uniforms.ts        uniform 값을 three.js 벡터·행렬로 바꿈
│  │  │  ├─ billboard.ts       빌보드 모양, 그림 정의, 아틀라스 배치, 그리기 순서 ([analysis/billboard.md](analysis/billboard.md))
│  │  │  ├─ billboardAtlas.ts  등록된 빌보드 그림을 한 캔버스에 그림
│  │  │  ├─ billboardRenderer.ts  빌보드를 인스턴스 한 번으로 그리는 BillboardBatch
│  │  │  ├─ videoScreenLayer.ts   YouTube iframe을 캔버스 뒤 3D 자리에 놓는 CSS3D 층
│  │  │  └─ shaders/           mesh.vert, toon.frag, billboard.vert, billboard.frag
│  │  └─ ui/overlay.ts         화면 안내, 일시 정지 버튼, 조이스틱 표시
│  └─ content/                 콘텐츠: 월드, GLSL, 월드 오브젝트
│     ├─ index.ts              씬 목록 SCENES
│     ├─ common/               여러 씬이 쓰는 월드 오브젝트
│     │  ├─ cameraRig.ts       구 표면을 따라가는 3인칭 궤도 카메라
│     │  └─ character/
│     │     ├─ player.ts       캐릭터 물리 몸체의 이동과 행성 중심을 향하는 중력
│     │     ├─ walker.ts       서기·걷기 애니메이션 재생, 발 고정, 다리 IK ([analysis/character.md](analysis/character.md))
│     │     ├─ characterClips.ts  캐릭터 키프레임 클립 (서기, 걷기, 내딛기)
│     │     ├─ keyframes.ts    키프레임 트랙 샘플링 (3차 Hermite)
│     │     ├─ bodyShape.ts    NPC 몸 모양(구, 정육면체, 피라미드)의 크기와 엉덩이 자리
│     │     ├─ npc.ts          혼자 돌아다니는 NPC, 캐릭터끼리 밀어내기 ([analysis/npc.md](analysis/npc.md))
│     │     ├─ speechBubble.ts NPC 인사말 목록과 말풍선 그림
│     │     ├─ characterGraphics.ts  다리 모델(glb)과 피라미드 메시 등록
│     │     ├─ characterDraw.ts  캐릭터 몸·다리 그리기 항목 (행성·초원 씬이 함께 씀)
│     ├─ common/tv/          아날로그 텔레비전 모양(`tvShape.ts`)과 부품 지오메트리(`tvGraphics.ts`). 행성 표면 텔레비전과 초원 하늘 텔레비전이 함께 씀
│     ├─ meadow/               바람 부는 초원 씬: 큰 분지 땅, GPU로 만드는 잔디 격자, 바람, 플레이어 둘레에 절차적으로 스폰되어 하늘에서 내려온 줄에 매달린 검은 하늘 텔레비전, 바람에 비스듬히 내리는 비, 장면을 비추는 번개, 바다처럼 너울지는 땅, 안개 속을 걷는 원경의 거인, 사람 눈 높이의 1인칭 시점, 옛날 캠코더 화면과 렌즈 왜곡, 렌즈에 맺히는 빗방울 ([analysis/meadow.md](analysis/meadow.md))
│     └─ planet/               행성 씬
│        ├─ index.ts           planetScene: 그래픽 등록, World·카메라·영상 소리 진행
│        ├─ world.ts           월드 조립, 게임 규칙, 그리기 목록
│        ├─ planet.ts          행성의 크기, 위도·경도를 방향으로 바꾸는 함수
│        ├─ objects/
│        │  ├─ terrain.ts      땅의 높이 함수와 둥근 파스텔 지형물 ([analysis/terrain.md](analysis/terrain.md))
│        │  ├─ surfaceScene.ts 표면 장면 파일 읽기·검사, 표면 상자 계산 ([analysis/surfaceScene.md](analysis/surfaceScene.md))
│        │  ├─ sun.ts          행성을 도는 해, 궤적 고리, 직사광 방향 ([analysis/sun.md](analysis/sun.md))
│        │  ├─ sunFace.ts      해 빌보드 축, 캐릭터를 보는 눈(흰자·검은자)
│        │  ├─ moon.ts         제자리에서 자전하는 위성의 자리와 크기 ([analysis/moon.md](analysis/moon.md))
│        │  ├─ astronaut.ts    위성 곁에 떠 있는 우주인 스티커 빌보드 ([analysis/astronaut.md](analysis/astronaut.md))
│        │  ├─ satellite.ts    궤도를 도는 인공위성의 부품과 궤적 고리 ([analysis/satellite.md](analysis/satellite.md))
│        │  ├─ bubbleBelt.ts   행성을 감싸고 떠다니는 비눗방울 띠 ([analysis/bubbles.md](analysis/bubbles.md))
│        │  ├─ train.ts, smoke.ts  선로 노선과 그 위를 도는 기차, 굴뚝 연기 ([analysis/train.md](analysis/train.md))
│        │  └─ alien.ts        떠다니는 문어 외계인의 자세, 촉수 흔들림, 광선총 ([analysis/alien.md](analysis/alien.md))
│        ├─ shapes/            three.js 없이 계산하는 모양
│        │  ├─ alienShape.ts   문어 외계인의 머리 단면, 눈가리개 구면 조각, 촉수 스킨 메시
│        │  ├─ moonShape.ts    위성의 충돌구·바위 덩어리 모양
│        │  ├─ rocketShape.ts  로켓 모형의 달걀 몸통·다리·창·옆문·리벳 자리
│        │  ├─ satelliteShape.ts, signalArc.ts  인공위성 접시 안테나 단면, 신호 물결 호
│        │  ├─ dreamShape.ts   지형물(종 모양 언덕, 둥근 기둥)의 회전체 단면
│        │  ├─ trackPath.ts    구 표면 닫힌 스플라인 경로와 레일·침목 모양
│        │  ├─ starfield.ts    별 배치와 별 얼굴 그림 ([analysis/starfield.md](analysis/starfield.md))
│        │  ├─ sunRays.ts      해 둘레 삼각형 햇살의 모양
│        │  └─ skybox.ts       먼 우주 큐브맵 그림 ([analysis/skybox.md](analysis/skybox.md))
│        ├─ graphics/          three.js로 등록하는 것
│        │  ├─ meshes.ts       행성 메시(땅, 지형물, 로켓, 텔레비전, 외계인, 선로, 위성 등) 등록
│        │  ├─ billboardImages.ts  빌보드 그림 목록과 그리기 함수
│        │  └─ bubbleLayer.ts  비눗방울을 인스턴스 한 번으로 가산 혼합해 그리는 셰이더 층
│        ├─ shaders/           bubble.vert, bubble.frag
│        └─ scenes/surface.json  행성 표면에 놓는 객체(텔레비전·로켓)의 장면 파일
├─ README.md                  저장소 소개, 조작, 시작 방법
├─ assets/                    리소스 목록 manifest.json(이름 → 해시 이름). 그림·모델·영상 파일은 git이 아니라 Cloudflare R2에 있다 ([assets/README.md](../assets/README.md), [rules/assets.md](rules/assets.md))
├─ tools/assets/              리소스 명령(assets:add·draft·promote·status·push·pull·check·gc·build·watch), 개발 서버의 /__assets/(로컬 시험 자리·캐시·R2), R2 업로드, 목록 병합 드라이버
├─ tools/git/setup.mjs             git 설정 등록(목록 병합 드라이버). npm install의 prepare가 돌린다
├─ tools/blender/build_character.py  캐릭터 다리 모델(리소스 character)을 만드는 Blender 스크립트
├─ tools/test/                      테스트 프로젝트 목록(projects.mjs)과 하나만 돌리는 스크립트(only.mjs)
├─ tools/tuning/                    개발 서버의 튜닝 저장 경로(/__tuning/save, /__tuning/info): 콘텐츠·게임 폴더의 tuning.json만 고쳐 씀 ([analysis/tuningEditor.md](analysis/tuningEditor.md))
├─ tools/sticker/                    우주인 스티커 그림을 만드는 Python 스크립트 (원본 사진은 R2 원본 버킷)
├─ docs/
│  ├─ README.md                기능별 규칙과 분석 문서의 색인
│  ├─ rules/                   기능별 규칙
│  └─ analysis/                기능별 구조 분석
├─ .github/workflows/deploy.yml
├─ CLAUDE.md                   작업 전 문서 확인 절차
└─ .claude/launch.json         앱 내 브라우저용 서버 설정
```

## 4. 구조

### 의존 방향

```
main.ts ─┬─ content/index.ts ─ content/<씬>/ ─┬─ content/common/ ─┐
         │                                    └───────────────────┴─ engine/ (scene, frame, math, physics, render/graphics)
         ├─ engine/app.ts ─ engine/render/ ─ engine/ui/
         └─ games/index.ts ─ games/<게임>/ (엔진·콘텐츠·메인 페이지를 가져오지 않음)
```

- `engine/`은 `content/`를 모른다. 씬은 `Graphics`로 메시·빌보드 그림·배경·셰이더 층을 등록한다.
- 씬끼리는 서로 가져오지 않는다. 함께 쓰는 것은 `content/common/`에 둔다.
- `World`와 오브젝트 상태는 GPU와 DOM에 의존하지 않아 브라우저 없이 테스트할 수 있다.
- `Renderer`는 게임 상태를 들고 있지 않다. three.js는 `engine/render/`, `engine/app.ts`, 콘텐츠의 `graphics/`와 `*Graphics.ts`에서만 쓴다. `src/layers.test.ts`가 검사한다.

### 프레임 흐름

1. `App`이 입력을 `Controls`로 모아 씬의 `applyControls`에 넘긴다. 행성 씬은 시점을 돌리고 카메라 기준 이동 방향을 계산한다.
2. `FixedStepper`가 경과 시간만큼 씬의 `fixedStep`(행성 씬은 `World.fixedStep`)을 120Hz 간격으로 실행한다. 프레임 시간은 최대 0.1초로 제한한다.
3. `World.fixedStep`은 해의 궤도 진행, 위성 자전, 인공위성 공전, 비눗방울 떠다니기, 기차 진행, 캐릭터 물리 몸체의 이동과 충돌, NPC 이동과 캐릭터끼리 밀어내기, 걸음(`Walker`)을 순서대로 처리한다.
4. 씬의 `update`에서 카메라가 보간된 물리 몸체 위치를 따라가고, 텔레비전 영상 소리를 정한다.
5. 씬의 `frame`이 `World.buildDrawList`, `buildBillboards`(별·햇살·해 눈, [analysis/billboard.md](analysis/billboard.md)), `environment`(해 방향의 직사광)로 `FrameData`를 만들고 비눗방울 층에 방울을 넘긴다. `Renderer`가 그림자 패스와 메인 패스를 실행한다.

### 게임 상태

| 상태 | 진입 | 동작 |
|---|---|---|
| `start` | 페이지 로드, 씬 바꾸기 | 시작 화면 표시. 물리 정지 |
| `playing` | 시작·계속하기 버튼 | 입력과 물리 진행. 포인터 잠금 요청 |
| `paused` | Esc, 포인터 잠금 해제, 탭 전환 | 일시 정지 화면 표시. 물리 정지 |

상태와 무관하게 렌더링은 계속된다.

## 5. 기능

### 조작

| 입력 | 동작 |
|---|---|
| W A S D, 방향키 | 카메라 기준으로 걷기. 방향은 캐릭터가 있는 곳의 표면을 따른다 |
| 마우스 | 시점 회전. 포인터 잠금이 안 되면 왼쪽 버튼 드래그 |
| Esc | 일시 정지 |
| 터치, 캔버스 왼쪽 절반 | 누른 자리에 생기는 가상 조이스틱. 기울인 만큼 걷기 |
| 터치, 화면 오른쪽 절반 | 드래그로 시점 회전 |
| 일시 정지 버튼 (터치 기기만) | 일시 정지 |

### 물리

- 충돌 구 반지름 0.88 × `CHARACTER_SCALE`(1.5) = 1.32. 보이지 않는 구이며 중심이 캐릭터 몸의 중심이다. 지면과 공중의 가속도와 감쇠를 따로 적용한다.
- 중력(22)은 행성 중심을 향한다. 속도를 중심 방향과 표면에 접하는 방향으로 나눠, 입력과 감쇠는 접하는 방향에만 적용한다.
- 반발 계수 0.45. 느린 충돌(법선 속도 2.0 이하)은 튕기지 않아 바닥에서 떨리지 않는다.
- 점프는 없다 (2026-11-15 제거). 캐릭터는 걸어서만 움직인다.
- 바닥에서 잠깐 떠도 0.1초 동안은 지면 가속과 감쇠를 유지한다.
- 굴러가는 회전은 계산하지 않는다. 몸의 방향과 발은 `Walker`가 정한다 ([analysis/character.md](analysis/character.md)).
- 충돌체는 높낮이가 있는 땅(구-땅 충돌, 비탈에서 미끄러지지 않게 위쪽으로 밀어냄), 텔레비전·로켓 상자(구-방향 있는 상자 충돌, 2026-11-21 사용자 요청), 둥근 지형물의 캡슐(2026-11-22)이다. 상자에 부딪히면 튕기지 않고 면을 따라 미끄러진다. 위를 향한 면에 닿으면 서 있는 것으로 본다. 상자는 `World`가 `Player.step`의 `obstacles`로 넘긴다. 다리와 발은 상자를 모르므로, 벽에 붙으면 발이 상자에 묻힐 수 있다.
- 최고 속도로 걸어도 표면에서 뜨지 않는다. 한 바퀴를 도는 테스트가 이를 확인한다.

### 월드

- 원점이 중심이고 반지름이 18인 행성 하나다 (둘레 약 113). 땅에는 완만한 언덕과 잔물결이 있고, 종 모양 언덕·둥근 기둥·공·막대사탕 같은 파스텔 지형물이 흩어져 있다. 선로·텔레비전·로켓·시작 지점 둘레는 평평하다 (2026-11-22 사용자 요청, [analysis/terrain.md](analysis/terrain.md)). 벽과 가장자리가 없어 떨어질 곳이 없고, 다시 시작하는 처리도 없다.
- 캐릭터는 꼭대기 `(0, 18.88, 0)`에서 시작해 -Z 쪽을 바라본다.
- 시작 지점 정면에 다리 넷 달린 나무 상자 아날로그 텔레비전 모형(폭 6.6, 높이 6.0, 깊이 5.0)을 세운다. 처음 크기(폭 3.3)에서 두 배로 키웠다 (2026-11-22 사용자 요청). 처음에는 캐릭터 집이 놓일 자리의 푸른 회색 상자였고(2026-11-21 사용자 요청), 사용자가 보여 준 브라운관 텔레비전 사진을 단순화해 바꿨다 (2026-11-22 사용자 요청). 위치는 위도 66, 경도 180으로, 시작 지점 정면 약 7.5 거리이고 해가 드는 쪽이다. 화면이 시작 지점을 향한다. 충돌은 모형을 감싼 상자로 한다. 화면에서는 YouTube 영상이 음소거로 반복 재생되고, 플레이 중에 가까이 가면 소리가 난다 (2026-11-22 사용자 요청). 위치, 크기, 나무 색, 영상 id는 장면 파일 `content/planet/scenes/surface.json`의 `tv`에서 바꾼다 ([analysis/surfaceScene.md](analysis/surfaceScene.md)).
- 로켓이 놓일 자리에 단순화한 주황색 로켓 모형(달걀 몸통, 짧은 다리 넷, 정면의 둥근 창, 옆문, 리벳 줄)을 세운다. 처음에는 붉은 정육면체였고, 사용자가 보여 준 리벳 박힌 달걀 모양 로켓 사진을 단순화해 바꿨다 (2026-11-21 사용자 요청). 충돌은 모형을 감싼 상자(폭 6.5, 높이 7.5)로 한다. 처음 크기(폭 2.6, 높이 3.0)에서 2.5배로 키웠다 (2026-11-21 사용자 요청). 위성으로 향하는 부근이라는 요청에 따라 위성 바로 아래 표면(위도 약 30, 경도 약 207.5)에 두었고, 위쪽이 위성을 향한다. 위치는 `MOON.direction`에서 계산하므로 위성을 옮기면 따라간다. 텔레비전과 같이 충돌체다. 크기와 색은 장면 파일 `content/planet/scenes/surface.json`의 `rocket`에서 바꾼다.
- 시작 지점을 둘러싸고 위도 46~54 사이를 물결치는 닫힌 스플라인 선로에 기관차와 객차 셋이 끝없이 돈다. 차량은 움직이는 충돌 상자라 선로 위의 캐릭터를 밀어낸다 (2026-11-21 사용자 요청, [analysis/train.md](analysis/train.md)).
- 행성 주변 하늘(시작 시점 왼쪽 위, 거리 40)에 충돌구가 패인 회색 위성이 떠서 제자리에서 자전한다 (2026-11-21 사용자 요청).
- 사용자가 준 우주인 사진을 3D로 만들지 않고 잡지에서 오린 스티커처럼 다듬어, 위성 오른쪽 가장자리 앞에 둥실거리는 빌보드로 붙였다 (2026-11-22 사용자 요청, [analysis/astronaut.md](analysis/astronaut.md)).
- 인공위성(은색 몸통, 행성을 보는 접시 안테나, 해를 따라 도는 파란 태양 전지판 두 장)이 거리 57의 비스듬한 궤도를 36초에 한 바퀴 돌고, 궤도는 옅은 하늘색 고리로 그린다. 접시 안테나에서는 행성 쪽으로 신호 물결(퍼질수록 가늘어지는 초승달 호 여러 겹)이 계속 퍼져 나간다 (2026-11-22 사용자 요청, [analysis/satellite.md](analysis/satellite.md)).
- 비눗방울 240개가 소행성대처럼 행성을 감싼 띠(행성 중심에서 32~44, 적도에서 조금 기운 평면)를 이루어 천천히 공전하며 둥실거린다. 가장자리가 무지개빛이고 가운데는 비친 창과 반짝임만 보인다 (2026-11-22 사용자 요청, [analysis/bubbles.md](analysis/bubbles.md)).
- 주황색 해가 행성 중심에서 70 떨어진 궤도를 48초에 한 바퀴 돈다. 직사광이 해를 따라 움직여 낮과 밤이 바뀌고, 밤 쪽은 간접광으로만 보인다. 해는 둘레의 햇살과 캐릭터를 바라보는 눈을 가지며, 궤적이 가는 고리로 보인다 ([analysis/sun.md](analysis/sun.md)).
- 행성 중심에서 110~200 떨어진 곳에 얼굴이 있는 별 48개가 카메라를 보며 떠 있다 ([analysis/starfield.md](analysis/starfield.md)).
- 카메라의 위쪽은 캐릭터가 있는 곳의 표면 바깥 방향이다. 좌우 각도 대신 표면에 접하는 진행 방향을 들고 다녀 극점에서도 뒤집히지 않는다.
- 검은 배경에 파스텔 무지개 색이 물결치는 몽환적인 행성을 둔다. 땅과 지형물은 가장자리가 은은하게 빛나고 밤 쪽에서도 스스로 조금 빛난다. 처음에는 흰색 무채색이었고 2026-11-22에 사용자 요청으로 바꿨다. 캐릭터는 노랑(#FCC812)으로 고정이다.
- 플레이어와 같은 다리에 색과 몸 모양(구, 정육면체, 피라미드)이 다른 NPC 5마리(하늘색, 분홍, 초록, 보라, 주황)가 행성 둘레에서 시작해 아무 곳으로 천천히 걸어갔다가 잠깐 서기를 되풀이한다. 하늘색이 집 자리 옆에서 시작한다. 플레이어와 NPC는 서로 통과하지 못한다 (2026-11-21 사용자 요청, [analysis/npc.md](analysis/npc.md)). 플레이어가 다가가면 NPC가 멈춰 서서 머리 위에 인사말 말풍선(안녕!, 반가워! 등)을 띄우고, 멀어지면 거두고 다시 걷는다 (2026-11-22 사용자 요청).

### 렌더링

- **재질:** 툰 셰이딩과 방향광 1개. 외곽선 없이 직사광(그림자 포함)을 4단계로 나누고, 거칠기에 따라 한 단계짜리 하이라이트를 둔다. 앰비언트는 하늘·땅 평균색 하나다 (2026-11-21, 전에는 Cook-Torrance PBR). 밤인 곳은 해 반대쪽에서 오는 약하고 푸른 달빛(그림자 없음)과 푸른 밤 앰비언트를 받는다. 그늘과 그림자에는 화면 공간 하프톤 점(코믹스 스타일)이 씌워진다 (2026-11-22)
- **공용 셰이더 엔진 (2026-11-29):** 게임·씬이 함께 쓰는 툰·외곽선·PBR 스타일과 GLSL 조각(톤 매핑·sRGB, 툰 단계, 인스턴싱)은 `src/lib/shading/`에 있다. 셰이더를 새로 만들기 전에 이것을 먼저 쓴다 ([analysis/shading.md](analysis/shading.md), [rules/shading.md](rules/shading.md))
- **three.js:** `WebGLRenderer`, `Scene`, 기본 지오메트리, `GLTFLoader`(캐릭터 다리 스킨 메시, CPU 스키닝), 카메라, 렌더 타깃을 쓴다. 조명과 재질 계산은 내장 재질 대신 아래의 직접 작성한 셰이더가 한다
- **그림자:** 2048px 깊이 맵, 3×3 PCF, 원점 기준 반경 24 고정. 광원 방향은 해를 따라 매 프레임 바뀐다. 해, 위성, 인공위성은 범위 밖이라 그림자를 드리우지 않는다
- **빌보드:** 별, 햇살, 해 눈을 텍스처 아틀라스 한 장과 인스턴스 그리기 한 번으로 그린다 ([analysis/billboard.md](analysis/billboard.md))
- **위성:** 정이십면체 구를 충돌구·바위 덩어리 모양으로 밀어 만든다 ([analysis/moon.md](analysis/moon.md))
- **간접광:** 하늘·지면 2색 반구광과 환경 맵 없는 반사 근사 (Karis 2014)
- **접지감:** 캐릭터 몸이 행성 표면에 만드는 해석적 앰비언트 오클루전
- **출력:** ACES 톤 매핑, sRGB 변환, 안티에일리어싱, devicePixelRatio 최대 2
- **표면 무늬:** 행성의 격자로 이동감을 준다. 격자는 구를 정육면체 여섯 면으로 나눠 그려 극점에서 선이 몰리지 않는다

### 예외 처리

| 상황 | 동작 |
|---|---|
| 터치 기기 | 왼쪽 절반 가상 조이스틱, 오른쪽 절반 드래그 시점, 일시 정지 버튼 ([analysis/input.md](analysis/input.md)) |
| WebGL2 미지원 (`isWebGL2Available`) | 안내 화면 |
| 셰이더·렌더러 초기화 실패 | 안내 화면, 루프 중단 |
| 컨텍스트 손실과 복구 | three.js가 복구. 게임 상태 유지 |
| 포인터 잠금 거부 | 드래그 시점 회전으로 플레이 지속 |
| 탭 전환이나 긴 프레임 | 일시 정지, 물리 시간 제한 |

## 6. 테스트와 검증

### 자동 테스트

게임과 콘텐츠는 서로 독립이라, 테스트를 Vitest 프로젝트로 나눠 바꾼 곳만 돌릴 수 있다 (2026-11-28 사용자 결정, `vite.config.ts`의 `test.projects`).

| 프로젝트 | 테스트 파일 | 돌리기 |
|---|---|---|
| 게임 폴더 이름 (`chess`, `coloring`, `game2048`, `snake`, `towerSnake`) | `src/games/<이름>/**/*.test.ts` | `npm run test:only <이름>` |
| 콘텐츠 폴더 이름 (`planet`, `meadow`) | `src/content/<이름>/**/*.test.ts` | `npm run test:only <이름>` |
| `shared` | 위 폴더와 `layers.test.ts`, `repo.test.mjs`를 뺀 나머지: `engine/`, `lib/`, `home/`, `content/common/`, `tools/**/*.test.mjs` | `npm run test:only shared` |
| `layers` | `src/layers.test.ts` (계층 규칙: 게임끼리 가져오지 않기 등) | `test:only`가 늘 함께 돌린다 |
| `repo` | `tools/assets/repo.test.mjs` (git에 리소스 파일 없음, 남은 초안 없음, `preconnect`) | `test:only`가 늘 함께 돌린다 |

- 프로젝트 목록은 `tools/test/projects.mjs`가 `src/games/`, `src/content/`의 폴더에서 만든다. 게임 폴더를 더하면 프로젝트도 저절로 생긴다.
- `npm run test:only`(`tools/test/only.mjs`)는 이름을 여러 개 받을 수 있고, 모르는 이름이면 목록을 보여 주고 실패한다 (Vitest만으로는 오타가 `layers`만 돌고 통과해 버린다).
- 어느 것을 돌릴지는 `task:check`가 바뀐 파일로 고른다 ([analysis/gitFlow.md](analysis/gitFlow.md) "check"). `npm test`는 여전히 전부 돌린다.
- 확인 (2026-11-28): `npm test` 369개, `test:only chess` 34개(체스 25 + layers 9), `test:only snake game2048` 30개, `test:only planet` 141개, `test:only shared` 112개, `test:only nope`은 목록을 보이고 실패.

`npm test` 기준 55개 파일, 544개가 모두 통과한다 (2026-12-01, 리소스 편집 과정 뒤. 봇으로 수치를 보는 `towerSnake/balance.test.ts` 1개는 `TOWER_SNAKE_BALANCE=1`일 때만 돌아 건너뛴다). 아래 표는 주요 파일만 적었다. `npm run build`의 타입 검사와 빌드도 오류가 없다 (청크 크기 경고만 있다).

| 파일 | 개수 | 대상 |
|---|---|---|
| [`math.test.ts`](../src/engine/math.test.ts) | 12 | 벡터, 쿼터니언, 행렬 |
| [`layers.test.ts`](../src/layers.test.ts) | 10 | 계층 가져오기 규칙: 엔진 → 콘텐츠 금지, 씬끼리 금지, three.js를 가져오는 곳(편집기는 lil-gui만), 메인 페이지·lib·미니 게임·편집기의 가져오기 |
| [`state.test.ts`](../src/editor/state.test.ts) | 8 | 셰이더 편집기: 주소 상태(`&edit`, `&shader=`), 콘텐츠 id, 페이지 넘기기, 패널 폭, 선형·sRGB 색 바꾸기, 슬라이더 한 칸 |
| [`coloring.test.ts`](../src/games/coloring/coloring.test.ts) | 27 | 색칠 놀이의 살아나는 물체(조각 묶음, 조명 깜빡임, 재잘거림), 집 배치(조각 목록, 문 영역, 가구·물건 자리, 사람 길), 문(열림 곡선, 막기, 드나드는 길), 자유 시점 카메라(벽 충돌), 다음 색·다시 칠하기 막음·완성, 색 묶음, 기록 누적·검사, 저장·되돌리기 |
| [`game2048.test.ts`](../src/games/game2048/game2048.test.ts) | 11 | 2048의 밀기·합치기 순서, 새 타일, 끝, 이김, 타일 id, 타일 색, 기록 누적·검사 |
| [`gridSnake.test.ts`](../src/lib/gridSnake/gridSnake.test.ts) | 10 | 칸 위의 뱀 몸: 놓기, 방향 받기·버리기, 앞 칸·판 안, 꼬리 칸 판정, 나아가기·늘기, 제 몸 칸으로 옮기기, 마디 잃기, 빈 칸, 꺾은 방향 |
| [`towerSnake.test.ts`](../src/games/towerSnake/towerSnake.test.ts) | 58 | 타워 뱀의 시작, 시간과 칸, 울타리 꺾기·모서리·받아 둔 방향 버리기, 몸 지나가기, 꼬리 칸, 무적, 끝, 다시 하기, 상자 자리·먹기·마디 한계·타워 잃기·종류 비율, 적 무리·다가오기·밀어내기·마디 돌아가기·머리 부딪힘·큰 녀석, 표적 고르기·화살 쿨다운·사거리·대포 범위·얼음 느려짐·번개 튀기·헛맞기·투사체 한계·처치 수, 맞음 번쩍임·처치 이벤트, 기록 쌓기·저장 값 검사, 성능(적 250·마디 40으로 600걸음), 시간에 따라 강해지는 적 |
| [`snake.test.ts`](../src/games/snake/snake.test.ts) | 10 | 뱀의 시작, 나아가기, 방향 받기, 먹기, 빠르기 한계, 벽·몸 부딪힘, 꼬리 칸, 판 채우기, 기록 누적·검사 |
| [`chess.test.ts`](../src/games/chess/chess.test.ts) | 25 | 표준 수 개수(perft), 무르기 복원, 표준 끝 판정, 캐슬링·앙파상·승진, 룰렛 규칙(되돌리기 금지, 번갈아 두기, 체크메이트, 떠나온 칸뿐인 메이트, 판 기록), 컴퓨터(메이트 우선, 퀸 잡기, 되돌리기 금지, 판 복원), 기록 누적·검사·옮기기 |
| [`shading.test.ts`](../src/lib/shading/shading.test.ts) | 14 | 공용 셰이더: 조각 풀기·중복·모르는 이름, 조각에 uniform 없음, 저장소의 GLSL이 공용 함수를 다시 정의하지 않음, 스타일마다 재질 uniform과 셰이더 선언 일치, 공유 uniform 참조 |
| [`tuning.test.ts`](../src/lib/tuning/tuning.test.ts) | 13 | 튜닝 값: 저장 파일 읽기·기본값·범위 자르기·문제 알림, 스키마 검사, set·onChange·uniform, 배열 제자리 고치기, 바뀐 값·되돌리기·저장 표시, 등록부 |
| [`local.test.ts`](../src/lib/tuning/local.test.ts) | 4 | 배포 사이트에서 바꾼 튜닝 값: 블로그 값과 다른 값만 브라우저에 기억·다시 넣기, 되돌리면 지우기, 깨졌거나 맞지 않는 값 건너뛰기, 저장소 없음 |
| [`save.test.mjs`](../tools/tuning/save.test.mjs) | 8 | 튜닝 저장: 받는 경로·거절하는 경로, JSON 형식, 로컬 요청만, 미들웨어의 저장·거절·info |
| [`save.test.ts`](../src/lib/save/save.test.ts) | 18 | 플레이 기록장: IndexedDB·메모리 저장소의 쌓기, 누적, 최근 순서, 게임별 분리, 하다 만 판, 거래 실패, 형식 버전, 다시 열기, 동시 쓰기 |
| [`vertexLayout.test.ts`](../src/engine/render/vertexLayout.test.ts) | 8 | 셰이더 정점 속성 맞추기, 속성 정점 수 검사, 사용자 속성을 가진 GeometryData 변환, 엔진 기본 메시 속성, uniform 변환, 툰 재질 uniform |
| [`billboard.test.ts`](../src/engine/render/billboard.test.ts) | 4 | 빌보드 아틀라스 배치와 텍스처 좌표, 그리기 순서 (시험용 그림 목록) |
| [`billboardImages.test.ts`](../src/content/planet/graphics/billboardImages.test.ts) | 2 | 행성 빌보드 그림의 아틀라스 칸, 햇살 그림 범위 |
| [`moonShape.test.ts`](../src/content/planet/shapes/moonShape.test.ts) | 4 | 위성의 충돌구·바위 덩어리 모양 |
| [`rocketShape.test.ts`](../src/content/planet/shapes/rocketShape.test.ts) | 4 | 로켓 모형의 몸통, 다리, 창, 리벳 자리 |
| [`starfield.test.ts`](../src/content/planet/shapes/starfield.test.ts) | 3 | 별 배치와 윤곽 |
| [`sunRays.test.ts`](../src/content/planet/shapes/sunRays.test.ts) | 4 | 해 햇살 모양 |
| [`physics.test.ts`](../src/engine/physics/physics.test.ts) | 13 | 구-행성 충돌, 구-상자 충돌, 반발, 고정 시간 간격 |
| [`game.test.ts`](../src/content/planet/game.test.ts) | 42 | 구 조작(중력, 한 바퀴 돌기), 카메라, 월드 통합, 텔레비전 자리, 로켓 자리, 표면 장면 파일, 해, 위성 |
| [`bubbleBelt.test.ts`](../src/content/planet/objects/bubbleBelt.test.ts) | 5 | 비눗방울 띠의 기저, 씨앗 재현, 크기 분포, 카메라·위성·해 궤도와의 간격, 떠다니기 |
| [`meadow.test.ts`](../src/content/meadow/meadow.test.ts) | 34 | 초원 땅 높이와 땅 위의 점, 비탈, 분지 가장자리, 분지 밖으로 못 나가기, 너울 치는 땅 위의 시작 지점, 그림자·밤 중심, 바람 세기·방향·돌풍 띠, 하늘 텔레비전 스폰, 비, 번개, 땅 너울, 거인 자리·걷기·몸, 1인칭 카메라 눈 높이·보는 각·따라가기, 캠코더 녹화 시간·REC 깜빡임·HUD 글자 자리, 렌즈 왜곡 배율, 렌즈 빗방울 노이즈 텍스처·켜질 확률 |
| [`npc.test.ts`](../src/content/planet/npc.test.ts) | 12 | NPC 목록의 시작 위치와 색, 돌아다니기와 쉬기, 시드 재현, 캐릭터끼리 밀어내기, 그리기, 인사 말풍선 |
| [`bodyShape.test.ts`](../src/content/planet/bodyShape.test.ts) | 10 | NPC 몸 모양의 엉덩이 자리, 땅과의 간격, 방향과 기저 |
| [`terrain.test.ts`](../src/content/planet/objects/terrain.test.ts) | 9 | 땅 높낮이와 평평한 곳, 비탈, 언덕 위에 서기, 땅·캡슐 충돌, 지형물 배치 |
| [`walker.test.ts`](../src/content/common/character/walker.test.ts) | 17 | 캐릭터 다리와 걷기, 키프레임, 스킨 메시 기본 자세 |

렌더러, 입력, UI, `engine/app.ts`, 씬 정의(`content/planet/index.ts`)와 그래픽 등록(`graphics/`)은 단위 테스트가 없다.

### 브라우저 확인 (2026-11-15, 행성 변경 후, 개발 서버)

| 항목 | 방법 | 결과 |
|---|---|---|
| 시작 화면과 렌더링 | 스크린샷 | 행성, 지평선, 그림자, 격자 정상 |
| 앞으로 굴리기 | 키 이벤트 주입 | 표면을 따라 이동. 카메라가 따라오고 지평선 너머의 발판이 나타남 |
| 밤 쪽과 행성 아래쪽 | 코드로 구 이동 | 구가 표면에 붙어 있고 화면의 위쪽이 표면 바깥을 향함 |
| 코랄 발판 작동 | 코드로 구 이동 | 활성 콘텐츠, 구 색, HUD 변경 (행성 표면 색 전환 전) |
| Esc 일시 정지 | 키 이벤트 주입 | 일시 정지 화면 전환 |
| 컨텍스트 손실과 복구 | `WEBGL_lose_context` | 복구 후 정상. WebGL·콘솔 오류 없음 (물이 든 구가 있던 때) |
| 행성 표면 작동 영역 (2026-11-17) | 코드로 구 이동, 카메라 회전 | 비활성 영역의 색과 경계선, 켜진 영역의 빛남, 구가 올라선 영역의 밝은 경계선. 앰버, 블루 영역에서 행성 표면 색 전환 중간과 완료, 기본색으로 복귀. 플레이어 구 색 유지. WebGL·콘솔 오류 없음 |
| 몽환적인 땅과 지형물 (2026-11-22) | 시작하기 클릭, 코드로 캐릭터를 위도 15·경도 150, 위도 -30·경도 300에 이동, W 키 3초 | 언덕과 지형물이 파스텔 색으로 보이고 밤 쪽이 은은하게 빛남. 걸어서 언덕을 넘고 땅에 붙어 있음. WebGL·콘솔 오류 없음 |
| 행성 표면 색 변경 시스템 제거 (2026-11-21) | 시작하기 클릭, 스크린샷 | 흰색 행성에 영역 없음, 활성 콘텐츠 없음, HUD 숨김. WebGL·콘솔 오류 없음 |
| 작동 영역·콘텐츠 시스템 제거 (2026-11-22) | 시작하기 클릭, 스크린샷 | 시작 안내가 "행성을 자유롭게 탐험해 보세요.", HUD 요소 없음, 플레이 상태로 전환. WebGL·콘솔 오류 없음 |
| 집 자리 상자 (2026-11-21) | 시작 화면, 코드로 구를 상자 앞에 이동 | 시작할 때 정면에 상자가 보임. 표면에 붙어 서고 그림자가 짐. WebGL·콘솔 오류 없음 |
| 집 자리 상자 충돌 (2026-11-21) | 시작 후 W 키 3.5초 | 상자 정면(위도 약 74.7)에서 멈추고 통과하지 않음. 표면 높이 유지. WebGL 오류 없음 |
| 아날로그 텔레비전 모형 (2026-11-22) | 시작하기 클릭, 코드로 캐릭터를 텔레비전 쪽으로 걷게 함 | 집 자리 상자 대신 나무 몸통, 다리 넷, 은색 테 화면, 손잡이 둘, 스피커 살이 보이고 화면이 시작 지점을 봄. 콘솔 오류 없음 |
| 텔레비전 2배와 YouTube 화면 (2026-11-22) | 시작하기 클릭, 정면과 비스듬한 쪽에서 스크린샷 | 화면 유리 자리에만 영상이 재생되고 둥근 테가 가장자리를 가림. 비스듬히 봐도 원근이 맞음. `getError()` 0, 콘솔 오류 없음. 소리는 귀로 확인하지 못함 |
| 로켓 자리 정육면체 (2026-11-21) | 시작하기 클릭, 코드로 구를 위도 44·경도 207.5에 이동 | 붉은 정육면체가 표면에 붙어 섬. WebGL·콘솔 오류 없음. 충돌은 테스트로만 확인 |
| 로켓 모형 (2026-11-21) | 시작하기 클릭, 코드로 구를 위도 42·경도 207.5, 위도 37·경도 222에 이동 | 달걀 몸통, 리벳, 정면 창, 다리가 보이고 다리로 표면에 섬. WebGL·콘솔 오류 없음 |
| 로켓 모형 2.5배 (2026-11-21) | 시작하기 클릭, 코드로 구를 위도 50·경도 212에 이동 | 캐릭터보다 훨씬 큰 로켓이 다리로 표면에 섬. WebGL·콘솔 오류 없음 |

공개 URL은 three.js 포팅 전 버전까지만 확인했다.

### 아직 확인하지 않은 것

- 실제 키보드·마우스 조작과 포인터 잠금
- 실제 터치 기기에서의 조작감과 성능 (모바일 뷰포트와 합성 터치 이벤트로만 확인)
- WebGL2 미지원 환경의 안내 화면
- 공개 URL에서의 실제 플레이
- 내장 그래픽 60fps 목표

## 7. 알려진 한계

| 항목 | 내용 |
|---|---|
| 안 쓰는 코드 | `math.ts`의 `mat4Perspective`, `mat4LookAt`, `mat4Ortho`, `mat4TransformPoint`, `quatMultiply`, `quatNormalize`, `quatNlerp`, `quatFromUnitVectors`는 다른 런타임 코드에서 쓰지 않고 테스트만 남아 있다 |
| 빌드 크기 | three.js로 옮기면서 JS가 크게 늘었고, 지금은 729.30KB(gzip 194.97KB)라 Vite가 500KB 청크 경고를 낸다 |
| 그림자 메모리 | 그림자 렌더 타깃에 쓰지 않는 색 첨부(약 16MB)가 함께 잡힌다 |
| 재질 | 툰 셰이더가 `metallic`(하이라이트·앰비언트를 바탕색으로 물들임)을 지원하지만 모든 재질이 0을 쓴다 |
| 프레임 비용 | 그림자 패스를 매 프레임 전부 다시 그린다. 실제 부담은 측정하지 않았다 |
| 시야 | 행성이 작아 지평선이 가깝다. 구 앞쪽으로 약 7 거리까지만 보인다 |
| 낮과 밤 | 해가 48초에 한 바퀴 돌아 어느 곳이든 한동안 밤이 된다. 밤에는 간접광만 남는다 |
| 초원 잔디 | 그림자를 받지도 드리우지도 않고 하프톤 점이 없다 ([analysis/meadow.md](analysis/meadow.md)) |
| 모바일 | 터치로 플레이할 수 있지만 그림자 해상도와 픽셀 비율은 PC와 같다. 성능을 측정하지 않았다 |
| 리소스 주소 | 리소스를 R2의 r2.dev 개발 주소에서 받는다. 요청 수 제한이 있고 CDN 캐시를 거치지 않는다. 방문자가 늘면 도메인으로 옮긴다 ([analysis/r2.md](analysis/r2.md)) |
| 문서 | 저장소 루트 `README.md`는 소개, 조작, 시작 방법을 담고, 문서 색인은 `docs/README.md`다. 개발 계획서는 첫 버전 계획이며, 이후 바뀐 결정은 규칙 문서와 이 문서에 있다 |
