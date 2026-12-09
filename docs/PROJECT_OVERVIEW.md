# 프로젝트 개요

무엇을 만드는지, 무엇으로 만드는지, 어디에 무엇이 있는지만 적는 지도다. 기능별 구조는 [README.md](README.md) 색인의 분석 문서에 있다.

- **공개 URL:** <https://agagtmdtlr.github.io/GameBlog/>
- **관리 규칙:** 폴더 지도, 명령어, 테스트 프로젝트, 공용 한계가 바뀌면 같은 변경에서 고친다. 콘텐츠 하나의 세부는 그 콘텐츠의 분석 문서에만 적는다.
- **줄임:** 2026-12-04 (기능별 세부, 테스트 파일 표, 브라우저 확인 기록은 분석 문서와 git 기록으로 옮김)

## 컨셉

그래픽스 작업을 글이 아니라 직접 플레이하는 공간으로 보여 주는 개인 사이트다. 내용은 그래픽과 플레이로만 전달한다 ([rules/world.md](rules/world.md)).

- **메인 페이지:** 책상 위 휴대용 게임기 3D 모델의 액정에 콘텐츠 미리 보기를 띄우고 버튼으로 넘기거나 연다 ([analysis/home.md](analysis/home.md)).
- **3D 씬 (`?scene=`):** 작은 행성을 캐릭터로 걸어 다니는 행성 씬([analysis/planet.md](analysis/planet.md)), 잔디가 바람에 눕는 초원 씬([analysis/meadow.md](analysis/meadow.md)), 수십만 개의 구 사이를 나는 구체 들판 씬([analysis/spheres.md](analysis/spheres.md)), Crytek Sponza 아트리움을 PBR로 둘러보는 Sponza 씬([analysis/sponza.md](analysis/sponza.md)).
- **미니 게임 (`?game=`):** 색칠 놀이, 2048, 뱀, 타워 뱀, 룰렛 체스 (색인의 "미니 게임").
- **지원 환경:** PC 브라우저 우선, 모바일은 터치로 플레이 ([analysis/input.md](analysis/input.md)). WebGL2가 없으면 안내 화면.

## 기술 구성

| 항목 | 내용 |
|---|---|
| 그래픽스 | three.js (WebGL2), 셰이더는 직접 작성 ([rules/threejs.md](rules/threejs.md), [analysis/threejs.md](analysis/threejs.md)). 여러 곳이 쓰는 셰이더와 후처리는 공용 셰이더 엔진 `lib/shading/` ([analysis/shading.md](analysis/shading.md), [analysis/screenPass.md](analysis/screenPass.md)) |
| 개발 도구 | TypeScript, Vite, Vitest. 편집기 칸은 lil-gui |
| 리소스 | 그림·모델·영상은 git이 아니라 Cloudflare R2에 두고 `assets/manifest.json`으로 부른다 ([analysis/assets.md](analysis/assets.md), [analysis/r2.md](analysis/r2.md)) |
| 기록 | 이 기기의 IndexedDB ([analysis/saveRecords.md](analysis/saveRecords.md)) |
| 배포 | `main` 푸시 시 GitHub Actions(`.github/workflows/deploy.yml`)가 테스트·빌드 뒤 GitHub Pages에 올린다 |

## 명령어

어느 환경에서 무엇을 하는지(포트·저장 여부·배포)는 [analysis/environments.md](analysis/environments.md)에 한 장으로 있다.

```bash
npm run dev      # 개발 서버. 씬·미니 게임 주소에 &edit를 붙이거나 ` 키로 편집기 (analysis/tuningEditor.md)
npm run edit             # 번호 메뉴로 콘텐츠·작업 자리를 골라 서버와 편집기를 한 번에 (이름을 주면 바로: -- meadow --topic <주제>)
npm run layout           # 배치 조정 앱 창 (자리·카메라 구도, 자동 저장. 메뉴·인자는 edit와 같다)
npm test         # 단위 테스트 전부
npm run test:only chess   # 게임·콘텐츠 하나(와 계층 규칙)만. 이름 없이 돌리면 목록을 보여 준다
npm run build    # 타입 검사 후 dist/ 생성
npm run preview  # 빌드 결과 미리 보기
npm run assets:status                  # 로컬 시험 자리에서 고치는 리소스 (assets/README.md)
npm run assets:promote -- <이름>        # 고친 리소스를 R2에 올리고 manifest에 적기 (작업 브랜치에서)
npm run task:start -- docs/<주제>       # 작업 시작. 이후 check·land (analysis/gitFlow.md)
```

## 폴더 지도

계층과 새 씬·미니 게임 추가 절차는 [analysis/architecture.md](analysis/architecture.md)에 있다.

| 자리 | 내용 |
|---|---|
| `src/main.ts` | 진입점: `?game=`이면 미니 게임, `?scene=`이면 엔진과 씬, 둘 다 없으면 메인 페이지. 편집기를 붙인다 |
| `src/engine/` | 코어 엔진: 게임 루프, 입력, 물리, three.js 렌더러, 빌보드([analysis/billboard.md](analysis/billboard.md)). 어떤 씬이 있는지 모른다 |
| `src/content/` | 씬: `planet/`, `meadow/`, `spheres/`, `sponza/`, 여러 씬이 쓰는 `common/`(캐릭터 [analysis/character.md](analysis/character.md), 카메라, 텔레비전 모양) |
| `src/games/` | 엔진 없는 미니 게임: `coloring/`, `game2048/`, `snake/`, `towerSnake/`, `chess/` |
| `src/home/` | 메인 페이지 ([analysis/home.md](analysis/home.md)) |
| `src/lib/` | 공용 기능: `shading/`(셰이더 엔진·후처리), `tuning/`(튜닝 값), `save/`(기록장), `storage/`, `assets/`(리소스 주소), `editable/`, `gridSnake/`(뱀 몸), `ransomText/`(오림 글자 [analysis/ransomText.md](analysis/ransomText.md)), `culling/`(시야 절두체 컬링 [analysis/culling.md](analysis/culling.md)) |
| `src/editor/` | 셰이더·오브젝트 편집기 ([analysis/tuningEditor.md](analysis/tuningEditor.md)) |
| `src/layout/`, `layout.html` | 배치 조정 앱, 개발 전용 ([analysis/layoutApp.md](analysis/layoutApp.md)) |
| `src/layers.test.ts` | 계층 가져오기 규칙 검사 |
| `assets/` | 리소스 목록 `manifest.json` ([assets/README.md](../assets/README.md)) |
| `tools/` | `assets/`(리소스 명령), `git/`(병합 대기열 `task:*`, 훅, 설정), `test/`(테스트 프로젝트), `tuning/`(튜닝 저장 경로), `blender/`, `sticker/` |
| `docs/` | `README.md` 색인, `rules/` 규칙, `analysis/` 분석(큰 것은 `analysis/<기능>/`로 나눔), `plans/` 진행 중인 계획 |

## 테스트

게임과 콘텐츠는 서로 독립이라 테스트를 Vitest 프로젝트로 나눠 바꾼 곳만 돌릴 수 있다 (2026-11-28 사용자 결정, `vite.config.ts`의 `test.projects`). 어느 것을 돌릴지는 `npm run task:check`(랜딩 에이전트도 이것을 부른다)가 고른다 ([analysis/gitFlow.md](analysis/gitFlow.md)).

| 프로젝트 | 테스트 파일 | 돌리기 |
|---|---|---|
| 게임 폴더 이름 (`chess`, `coloring`, `game2048`, `snake`, `towerSnake`) | `src/games/<이름>/**/*.test.ts` | `npm run test:only <이름>` |
| 콘텐츠 폴더 이름 (`planet`, `meadow`, `spheres`, `sponza`) | `src/content/<이름>/**/*.test.ts` | `npm run test:only <이름>` |
| `shared` | 위 폴더와 `layers`, `repo`를 뺀 나머지: `engine/`, `lib/`, `home/`, `editor/`, `content/common/`, `tools/**/*.test.mjs` | `npm run test:only shared` |
| `layers` | `src/layers.test.ts` (계층 규칙) | `test:only`가 늘 함께 돌린다 |
| `repo` | `tools/assets/repo.test.mjs` (git에 리소스 파일 없음, 남은 초안 없음), `tools/test/docsIndex.test.mjs` (문서 색인 길이, 문서 크기, 링크) | `test:only`가 늘 함께 돌린다 |

- 프로젝트 목록은 `tools/test/projects.mjs`가 `src/games/`, `src/content/`의 폴더에서 만든다. 게임 폴더를 더하면 프로젝트도 저절로 생긴다.
- `npm run test:only`는 이름을 여러 개 받고, 모르는 이름이면 목록을 보여 주고 실패한다 (Vitest만으로는 오타가 `layers`만 돌고 통과해 버린다).
- 렌더러, 입력, UI, `engine/app.ts`, 씬 정의와 그래픽 등록(`graphics/`)은 단위 테스트가 없다. 렌더링이 바뀌면 브라우저로 본다 ([rules/world.md](rules/world.md)의 "완료 조건").

## 공용 한계

콘텐츠 하나의 한계는 그 분석 문서에 있다.

| 항목 | 내용 |
|---|---|
| 빌드 크기 | 씬을 열 때 받는 JS가 커서 Vite가 500KB 청크 경고를 낸다 |
| 그림자 | 그림자 패스를 매 프레임 전부 다시 그리고, 렌더 타깃에 쓰지 않는 색 첨부가 함께 잡힌다. 부담은 재지 않았다 |
| 모바일 | 그림자 해상도와 픽셀 비율이 PC와 같다. 실제 기기 성능, 내장 그래픽 60fps는 재지 않았다 |
| 리소스 주소 | R2의 r2.dev 개발 주소라 요청 수 제한이 있고 CDN 캐시를 거치지 않는다 ([analysis/r2.md](analysis/r2.md)) |
| 확인 못 한 것 | 실제 키보드·마우스 포인터 잠금, 실제 터치 기기의 조작감, WebGL2 미지원 안내 화면 |
