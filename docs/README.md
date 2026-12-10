# 문서 색인

작업할 기능의 행을 찾아 그 규칙·분석 문서만 읽는다. 키워드 칸은 행을 찾기 위한 것이고, 기능이 다루는 범위와 세부 요소는 분석 문서에 있다.

## 공용 모듈과 도구

| 기능 | 키워드 | 규칙 | 분석 |
|---|---|---|---|
| 엔진·콘텐츠 계층과 씬 | `engine/`·`content/`·`games/` 나누기, `SceneDefinition`·`Graphics`, 새 씬·새 게임, 게임 뼈대 `lib/gameShell/`, 가져오기 규칙 | [rules/world.md](rules/world.md) | [analysis/architecture.md](analysis/architecture.md) |
| three.js 렌더러 | 렌더러, 그림자 패스, 툰 셰이더, 셰이더 규약, three.js 버전, 브라우저 확인 | [rules/threejs.md](rules/threejs.md) | [analysis/threejs.md](analysis/threejs.md) |
| 공용 셰이더 | `lib/shading/`, 툰·외곽선·PBR, 공용 GLSL `#include`, 재질 프리셋·`pbrLookSlot`, 새 스타일 | [rules/shading.md](rules/shading.md) | [analysis/shading.md](analysis/shading.md) |
| 스크린 스페이스 후처리 | `lib/shading/post/`, `ScreenPassChain`, `post.chain` 순서, SSAO·DOF·빛줄기·렌즈·블룸, 새 모듈 | [rules/shading.md](rules/shading.md) | [analysis/screenPass.md](analysis/screenPass.md) |
| 셰이더 편집기와 튜닝 | `src/editor/`·`lib/tuning/`·`lib/editable/`, `tuning.json`, `&edit`, 오브젝트 고르기·옮기기, 편집 카메라 | [rules/shading.md](rules/shading.md), [rules/world.md](rules/world.md) | [analysis/tuningEditor.md](analysis/tuningEditor.md) |
| 오브젝트 배치 데이터 | `lib/sceneObjects/`, `layout.json`, 종류·놓이는 곳 등록, `layoutPage`·`spawnLayout`, 새 콘텐츠 붙이기 | [rules/world.md](rules/world.md) | [analysis/sceneObjects.md](analysis/sceneObjects.md) |
| 배치 조정 앱 | `npm run layout`, `layout.html`·`src/layout/`, 앱 창, 자동 저장, 콘텐츠 등록부 `objects.ts` | [rules/world.md](rules/world.md) | [analysis/layoutApp.md](analysis/layoutApp.md) |
| 시야 절두체 컬링 | `lib/culling/`, `Frustum`, `ChunkGrid`, 보이는 구간 모으기 | 없음 | [analysis/culling.md](analysis/culling.md) |
| 빌보드 일괄 렌더링 | 카메라를 보는 빌보드(별·햇살) 한 번에 그리기, 텍스처 아틀라스 | 없음 | [analysis/billboard.md](analysis/billboard.md) |
| 프레임 측정 | `lib/frameMeter/`, 왼쪽 위 FPS 표시, `latestFrameStats` | [rules/world.md](rules/world.md) | [analysis/frameMeter.md](analysis/frameMeter.md) |
| 입력과 조작 | 키보드·마우스·터치, 가상 조이스틱, 일시 정지 | 없음 | [analysis/input.md](analysis/input.md) |
| 플레이어 캐릭터 | 구체 몸·다리, Blender 모델, 걷기 애니메이션, 물리 몸체 | [rules/character.md](rules/character.md) | [analysis/character.md](analysis/character.md) |
| 오림 글자 | `lib/ransomText/`, 종이를 오려 붙인 제목 글자 | [rules/world.md](rules/world.md) | [analysis/ransomText.md](analysis/ransomText.md) |
| 플레이 기록 | `lib/save/`, IndexedDB 기록, 형식 버전, 새 게임에 붙이기 | [rules/world.md](rules/world.md) | [analysis/saveRecords.md](analysis/saveRecords.md) |
| 리소스 저장소 | R2, `assets/manifest.json`, `assets:*` 명령, 로컬 시험 자리와 확정, `assetUrl`, R2 운영 | [rules/assets.md](rules/assets.md) | [analysis/assets.md](analysis/assets.md), [analysis/r2.md](analysis/r2.md) |
| 개발·편집·배포 환경 | 환경 한눈에, 포트 25173·25180·4173, 원래 폴더와 워크트리, `npm run edit`·`layout`, 배포 사이트 | CLAUDE.md "작업 흐름" | [analysis/environments.md](analysis/environments.md) |
| 브랜치와 병합 대기열 | `task:*` 명령, 스킬 `/land`, 워크트리, 랜딩 에이전트, 미리 보기 자리, 훅, `landing-log.md` | CLAUDE.md "작업 흐름" | [analysis/gitFlow.md](analysis/gitFlow.md) |
| 월드 컨셉 | 글 없이 그래픽으로 전달하는 컨셉, 지운 시스템의 참고 커밋 | [rules/world.md](rules/world.md) | [analysis/threejs.md](analysis/threejs.md) |

## 콘텐츠

| 기능 | 키워드 | 규칙 | 분석 |
|---|---|---|---|
| 메인 페이지 | `src/home/`, `contents.json`, 휴대용 게임기 3D와 책상 소품, 로딩 노이즈, 콘텐츠 틀(iframe), 미리 보기 그림 | [rules/world.md](rules/world.md) | [analysis/home.md](analysis/home.md) |
| 행성 씬 | `content/planet/`, `?scene=planet`, 지형, 표면 객체, NPC, 기차, 해·위성, 별 | [rules/world.md](rules/world.md) | [analysis/planet.md](analysis/planet.md) |
| 구체 들판 | `content/spheres/`, `?scene=spheres`·`?scene=holo`, 인스턴싱 도형, 임포스터 구, 디버그 패널 | [rules/world.md](rules/world.md) | [analysis/spheres.md](analysis/spheres.md) |
| 바람 부는 초원 | `content/meadow/`, `?scene=meadow`, 잔디·바람, 비·번개, 텔레비전·거인, 캠코더 화면 | [rules/world.md](rules/world.md) | [analysis/meadow.md](analysis/meadow.md) |
| Sponza | `content/sponza/`, `?scene=sponza`, 빌더 `tools/sponza/`, 하늘 가림, 공용 자유 카메라 | [rules/world.md](rules/world.md), [rules/assets.md](rules/assets.md) | [analysis/sponza.md](analysis/sponza.md) |
| 색칠 놀이 | `games/coloring/`, 집·방 칠하기, 문 열기, 살아나는 물체, 가구 배치 | [rules/world.md](rules/world.md) | [analysis/coloring.md](analysis/coloring.md) |
| 2048 | `games/game2048/`, 밀기·합치기, 점수 | [rules/world.md](rules/world.md) | [analysis/game2048.md](analysis/game2048.md) |
| 뱀 | `games/snake/`, `lib/gridSnake/`, 칸 움직임, 끌기 입력 | [rules/world.md](rules/world.md) | [analysis/snake.md](analysis/snake.md) |
| 타워 뱀 | `games/towerSnake/`, `?game=tower-snake`, 타워·적·자동 공격, 미니맵, 난이도 | [rules/world.md](rules/world.md) | [analysis/towerSnake.md](analysis/towerSnake.md) |
| 룰렛 체스 | `games/chess/`, 룰렛 차례, 규칙 엔진, 컴퓨터 상대 | [rules/world.md](rules/world.md) | [analysis/chess.md](analysis/chess.md) |

## 프로젝트 전체

- [../README.md](../README.md) (한국어, 기본), [../README.en.md](../README.en.md) (영문): 저장소 소개, 조작, 시작 방법. 한쪽을 고치면 다른 쪽도 같이 고친다
- [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md): 컨셉, 기술, 명령어, 폴더 지도, 테스트 프로젝트
- [plans/assetGuard.md](plans/assetGuard.md): 리소스 git 유입 막기 계획 (2026-12-01, 결정 G1~G5 대기)
- [plans/contentRuntime.md](plans/contentRuntime.md): 씬·미니 게임을 실행 틀 하나와 모듈 조합으로 합치는 계획 (2026-12-10, 결정 R1~R6 대기)

코드 주석이 가리키는 결정 번호: C·D(편집기) [analysis/tuningEditor.md](analysis/tuningEditor.md), D·E(리소스) [analysis/assets.md](analysis/assets.md), M [analysis/gitFlow.md](analysis/gitFlow.md), P [analysis/screenPass.md](analysis/screenPass.md), 타워 뱀 D [analysis/towerSnake.md](analysis/towerSnake.md).

## 문서 구분

| 경로 | 담는 내용 | 작성 기준 |
|---|---|---|
| `rules/<기능>.md` | 지켜야 할 규칙 | 사용자가 정했거나 확인한 내용, 코드와 테스트가 강제하는 내용 |
| `plans/<기능>.md` | 아직 만들지 않은 기능의 개발 계획 | 확인할 결정을 따로 적는다. 끝나면 남길 결정만 분석 문서의 "결정"으로 옮기고 계획서는 지운다 |
| `analysis/<기능>.md` | 구조, 수정 파일, 절차 같은 사실 | 코드를 분석한 결과. 맨 위에 기준 커밋을 적는다 |
| `analysis/<기능>/<주제>.md` | 큰 분석 문서를 주제별로 나눈 것 | 상위 문서의 "나눈 문서" 표에 걸고, 기준 커밋·결정은 상위 문서에 둔다 |

- **공용 모듈 문서는 자세히** (2026-12-04 사용자 결정): 여러 콘텐츠가 함께 쓰는 것은 구조, 규약, 추가 절차, 결정을 빠짐없이 둔다.
- **콘텐츠 문서는 짧게:** 콘텐츠마다 한 장으로 놀이·규칙, 고칠 곳(파일·상수·튜닝 페이지), 주의할 함정만 적는다. 바꿔 온 과정, 브라우저 확인 기록, 수치 맞춘 과정은 git 기록에 맡긴다.

## 색인 관리 (2026-12-08 사용자 요청)

이 파일은 세션마다 읽히므로 짧게 둔다. 길어지면 작업과 상관없는 내용이 매번 읽혀 토큰을 쓰고 헷갈리게 한다.

- 행 하나는 기능 하나다. 키워드 칸에는 코드 자리(폴더·주소)와 그 기능을 부르는 대표 이름만 120자 안으로 적는다.
- 기능에 요소를 더하거나 고칠 때는 분석 문서만 고치고 이 표는 그대로 둔다. 키워드는 다른 기능의 행과 헷갈릴 이름이 생길 때만 더한다.
- 새 기능은 맞는 표에 한 줄을 더한다 (아래 "새 기능 문서 추가").
- 문서 하나는 24KB 안으로 둔다. 넘으면 `analysis/<기능>/<주제>.md`로 나누고, 상위 문서에는 머리(기준 커밋·규칙), 쓰는 법이나 한눈에 보기, 결정, "나눈 문서" 표(어느 절이 어느 문서에 있는지)만 남긴다. 코드 주석이 `<기능>.md "절 이름"`으로 가리키면 그 표에서 찾는다. 예: [analysis/tuningEditor.md](analysis/tuningEditor.md), [analysis/gitFlow.md](analysis/gitFlow.md), [analysis/threejs.md](analysis/threejs.md).
- 테스트 프로젝트 `repo`의 `tools/test/docsIndex.test.mjs`가 키워드 길이, 색인과 문서 크기, 모든 문서의 링크 대상, 모든 `rules/`·`analysis/`·`plans/` 문서가 이 색인에 걸렸는지, 나눈 문서가 상위 문서에 걸렸는지, docs 밖 문서(README·CLAUDE.md·스킬)의 링크 대상, 프로젝트 스킬이 분석 문서에 걸렸는지, `문서.md "절 이름"` 참조의 절이 있는지 검사한다.

## 새 기능 문서 추가

1. `analysis/<기능>.md`에 분석 결과를 쓰고, 기준 커밋과 규칙 문서 링크를 맨 위에 둔다.
2. 규칙이 있으면 `rules/<기능>.md`에 쓰고, 분석 문서 링크를 맨 위에 둔다.
3. 위 표에 한 줄을 더한다.
