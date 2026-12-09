# GameBlog

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

three.js(WebGL2)와 TypeScript로 만든 정적 웹 앱입니다. 메인 페이지에서 3D 씬과 미니 게임을 고르면 그 코드만 불러와 브라우저에서 실행합니다.

**배포 주소:** <https://agagtmdtlr.github.io/GameBlog/>

- 메인 페이지의 칸 목록은 `src/home/contents.json`이며, `added`가 최근인 항목이 앞에 놓입니다.
- 입력은 키보드, 마우스, 터치를 받습니다.
- 미니 게임의 점수와 진행 상태는 브라우저 IndexedDB에 저장합니다 (`src/lib/save/`). 서버 저장은 없습니다.
- WebGL2를 지원하는 브라우저가 필요합니다.

## 기술 구성

| 항목 | 내용 |
|---|---|
| 렌더링 | [three.js](https://threejs.org/) (WebGL2), 직접 작성한 GLSL 셰이더 |
| 언어와 도구 | TypeScript, Vite, Vitest |
| 리소스 | Cloudflare R2 (아래 "리소스: Cloudflare R2" 참고) |
| 배포 | `main`에 푸시하면 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 올립니다 |

런타임 의존성은 `three` 하나뿐입니다.

## 콘텐츠는 씬 단위로 관리됩니다

콘텐츠는 엔진 위에서 돌아가는 **씬**(걸어 다니는 3D 공간)이거나, 혼자 돌아가는 **미니 게임**입니다. 엔진(`engine/`)은 범용 게임 엔진이 아니라 이동·시점 조작과 시작·일시 정지를 전제로 한 씬 실행 틀이라, 칸·차례·클릭으로 노는 미니 게임은 그 틀 대신 공용 라이브러리(`lib/`)로 직접 그립니다. 콘텐츠마다 자기 폴더에 있고 서로를 모르기 때문에, 새 콘텐츠는 폴더를 하나 만들고 목록에 등록하는 것으로 더해집니다.

```mermaid
flowchart LR
    list["src/home/contents.json<br/>칸 목록"] --> home["메인 화면<br/>칸"]
    home -- "칸 누르기" --> main["main.ts<br/>주소 읽기"]
    main -- "?scene=id" --> scenes["content/index.ts<br/>SCENES"]
    main -- "?game=id" --> games["games/index.ts<br/>GAMES"]
    scenes --> scene["content/&lt;씬&gt;/<br/>SceneDefinition"]
    scene -- "메시·그림·셰이더<br/>등록" --> engine["engine/<br/>씬 실행 틀 + 렌더러"]
    games --> game["games/&lt;게임&gt;/<br/>GameDefinition"]
    common["content/common/<br/>캐릭터, 카메라"] -.-> scene
    lib["lib/<br/>공용 셰이더, 기록 저장,<br/>게임 화면 뼈대"] -.-> scene
    lib -.-> game
    lib -.-> engine
```

- **필요할 때만 불러오기:** 메인 화면은 처음에 엔진이나 게임 코드를 받지 않고, 콘텐츠를 누를 때 그 코드만 불러옵니다.
- **엔진은 콘텐츠를 모릅니다:** 씬의 `create(graphics)`가 `Graphics`로 메시, 그림, 셰이더 층을 등록하고, 엔진은 루프를 돌며 받은 것을 그릴 뿐입니다.
- **폴더끼리 독립:** 씬끼리, 게임끼리 서로 가져다 쓰지 않고, 엔진은 콘텐츠를 가져오지 않습니다. 게임은 씬 실행 틀인 엔진 대신 `lib/`을 씁니다: 셰이더·후처리(`shading/`), 기록(`save/`), 튜닝, 화면 뼈대(`gameShell/`: 렌더러·WebGL2 검사·프레임 고리·크기 따라가기). 씬과 게임이 함께 쓸 것은 엔진이 아니라 `lib/`에 둡니다. `src/layers.test.ts`가 이 규칙을 검사합니다.
- **브라우저 없이 테스트:** 월드와 오브젝트 상태는 GPU나 DOM에 기대지 않습니다. three.js는 `engine/render/`, `lib/shading/`, `graphics/` 폴더에서만 씁니다.

| 폴더 | 담는 것 |
|---|---|
| `src/home/` | 메인 화면: 칸 배치, 칸 목록(`contents.json`) |
| `src/engine/` | 코어 엔진: 게임 루프, 렌더러, 입력, 수학, 물리 |
| `src/content/<씬>/` | 씬 하나: 월드와 규칙, 오브젝트, 그래픽 등록, GLSL |
| `src/content/common/` | 여러 씬이 함께 쓰는 캐릭터, NPC, 카메라 |
| `src/games/<게임>/` | 미니 게임 하나: 규칙, 화면, 그리기 |
| `src/lib/` | 여러 콘텐츠가 함께 쓰는 코드: 공용 셰이더 엔진(`shading/`), 플레이 기록 저장, 미니 게임 화면 뼈대(`gameShell/`) |
| `docs/` | 기능별 규칙과 구조 분석 |

**씬 더하기:** `src/content/<씬>/index.ts`에 `SceneDefinition`을 만들고, `src/content/index.ts`의 `SCENES`에 더한 뒤, `src/home/contents.json`에 칸 항목(`"open": { "scene": "<id>" }`)과 미리 보기 그림을 넣습니다. 미니 게임은 `GameDefinition`과 `GAMES`로 같은 방식입니다. 전체 절차는 [docs/analysis/architecture.md](docs/analysis/architecture.md)와 [docs/analysis/home.md](docs/analysis/home.md)에 있습니다.

셰이더가 필요하면 게임·씬마다 새로 만들지 말고 공용 셰이더 엔진의 스타일(`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`)과 GLSL 조각(`#include <shading/color>` 등)을 먼저 씁니다. 공용에 없는 스타일만 `src/lib/shading/styles/`에 더합니다. 규칙은 [docs/rules/shading.md](docs/rules/shading.md), 구조와 새 스타일 추가 절차는 [docs/analysis/shading.md](docs/analysis/shading.md)에 있습니다.

## 리소스: Cloudflare R2

그림, 모델, 영상 같은 큰 파일은 git에 넣지 않습니다. git은 파일을 고칠 때마다 이전 판을 모두 기록에 남기기 때문에, 큰 파일을 넣으면 저장소가 계속 무거워집니다. 그래서 실제 파일은 Cloudflare R2에 두고, git에는 **어떤 이름이 어느 파일인지 적은 목록** `assets/manifest.json` 하나만 둡니다.

```json
"character": { "file": "deb6ce17…5553.glb", "bytes": 43480, "kind": "model" }
```

R2의 파일 이름은 파일 내용으로 만든 해시(SHA-256)입니다. 내용이 바뀌면 이름도 바뀌므로 한 번 올라간 파일은 다시 바뀌지 않고, 브라우저가 오래 캐시해도 안전합니다. 코드는 해시를 몰라도 되고 `assetUrl('character')`처럼 이름으로만 부릅니다.

```mermaid
flowchart LR
    edit["1. 고치기<br/>내 PC에서만"] --> promote["2. 확정<br/>assets:promote"]
    promote --> r2[("R2에 파일 업로드")]
    promote --> manifest["manifest.json 수정<br/>→ 커밋"]
    manifest --> deploy["3. 배포<br/>목록을 보고 R2에서 받기"]
    r2 --> deploy
```

1. **고치기:** 고치는 동안에는 R2에 올리지 않습니다. 바꾼 파일은 내 PC의 `.assets/local/`에 두고, 개발 서버가 이 파일을 우선 보여 줍니다. 몇 번을 고쳐도 R2에는 아무것도 쌓이지 않습니다.
2. **확정:** 결과가 마음에 들면 작업 브랜치에서 `npm run assets:promote -- <이름>`을 한 번 실행합니다. 파일이 R2에 올라가고 목록이 새 해시로 바뀌며, 이 목록 변경을 커밋합니다.
3. **배포:** 빌드된 사이트는 목록을 보고 R2 공개 주소에서 파일을 받습니다.

업로드 키는 저장소 밖 내 PC에만 있으므로 업로드는 이 PC에서만 하고, 배포 CI는 목록만 보고 빌드합니다. 확정하지 않은 파일이 남았거나 리소스 파일이 git에 들어가면 검사가 멈춥니다.

명령과 자세한 내용: [assets/README.md](assets/README.md), [docs/analysis/assets.md](docs/analysis/assets.md), [docs/analysis/r2.md](docs/analysis/r2.md).

## 로컬 편집 환경

개발 서버에만 붙는 도구로, 화면을 보면서 값을 직접 고치고 콘텐츠 폴더의 파일에 저장합니다. 배포본에는 들어가지 않습니다.

| 명령 | 고치는 것 | 저장 |
|---|---|---|
| `npm run edit` | 셰이더, 후처리, 재질 값 (콘텐츠 화면 옆 패널) | 저장 단추 → `tuning.json` |
| `npm run layout` | 오브젝트 위치·회전·크기, 메인 카메라 구도 (따로 된 앱 창, 16:9·폰·태블릿 비율을 나란히 표시) | 0.5초 뒤 자동 → `layout.json` |

- 이름 없이 실행하면 번호 메뉴로 콘텐츠와 작업 자리(새 작업, 이어서, 보기만)를 고릅니다. `npm run edit -- meadow`처럼 이름을 주면 바로 엽니다.
- 저장은 작업 워크트리의 서버에서만 됩니다. 원래 폴더(`main`)의 서버는 보기 전용입니다.
- 저장된 파일은 다른 변경처럼 커밋해서 병합 대기열로 반영합니다.

포트와 환경별 정리: [docs/analysis/environments.md](docs/analysis/environments.md).

## 에이전트 병렬 작업과 병합

여러 에이전트 세션이 이 저장소에서 동시에 일합니다. `main`에서 직접 작업하지 않고, 세션마다 브랜치와 워크트리를 따로 받으며, **병합 대기열**이 브랜치를 하나씩 `main`에 반영합니다. 이 길을 벗어나는 작업은 훅이 막습니다.

```mermaid
flowchart TB
    subgraph sessions["동시에 일하는 세션들"]
        a["세션 A<br/>task:start feature/x"] --> wa["워크트리<br/>../GameBlog-wt/x"]
        b["세션 B<br/>task:start fix/y"] --> wb["워크트리<br/>../GameBlog-wt/y"]
    end
    wa -- "자기 파일만 커밋,<br/>task:enqueue" --> q
    wb -- "자기 파일만 커밋,<br/>task:enqueue" --> q
    q[["랜딩 대기열<br/>(먼저 온 차례)"]] --> agent
    subgraph agent["랜딩 에이전트 (잠금 안에서 한 번에 하나)"]
        direction LR
        s1["main<br/>따라잡기"] --> s2["main 위로<br/>rebase"] --> s3["check<br/>테스트 + 빌드"] --> s4["merge --no-ff<br/>+ push"]
    end
    s2 -- "conflict" --> back["세션으로 돌려보냄:<br/>고쳐서 다시 넣기"]
    s3 -- "check-failed" --> back
    s4 --> ci["GitHub Actions<br/>테스트, 빌드, Pages"]
```

1. **시작:** `npm run task:start -- <feature|fix|docs>/<주제>`가 최신 `main`에서 브랜치와 워크트리(`../GameBlog-wt/<주제>`)를 만듭니다. 세션끼리 서로의 파일을 건드리지 않습니다.
2. **작업:** 세션은 자기 워크트리에서만 고치고 바꾼 파일만 골라 커밋합니다. 로컬 미리 보기 자리는 하나를 차례로 나눠 씁니다(`npm run task:preview`).
3. **넣기:** `npm run task:enqueue`가 브랜치를 대기열에 넣고 결과를 기다립니다. 상주 프로세스는 없습니다. 잠금을 잡은 `enqueue` 명령이 랜딩 에이전트가 되어 다른 세션의 브랜치까지 대기열을 비웁니다.
4. **반영:** 에이전트는 브랜치마다 `main` 위로 rebase하고, 바뀐 곳의 테스트와 빌드를 돌린 뒤 병합하고 push합니다. 반영은 push에서 끝나고, 배포 실패는 CI와 `npm run task:status`로 봅니다.
5. **충돌:** 마크다운의 같은 자리에 양쪽이 줄을 덧붙이기만 한 충돌(문서 색인에 행 추가 등)은 자동으로 합칩니다. 그 밖의 충돌이나 검사 실패는 브랜치를 그대로 세션에 돌려보냅니다.

전체 절차: [CLAUDE.md](CLAUDE.md), [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md).

## 시작하기

Node.js 24(배포 워크플로와 같은 버전)에서 확인했습니다.

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 의존성 설치 |
| `npm run dev` | 개발 서버 실행 |
| `npm test` | 단위 테스트 전부 (Vitest) |
| `npm run build` | 타입 검사 후 `dist/`에 빌드 |

주소에 아무것도 붙이지 않으면 메인 화면이 열립니다. 콘텐츠를 바로 열려면 주소 뒤에 `?scene=<id>`(3D 공간)나 `?game=<id>`(미니 게임)를 붙입니다. 폴더별 테스트, 리소스 같은 다른 명령은 [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)에 있습니다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | 컨셉, 기술, 명령어, 폴더 지도, 테스트 프로젝트 |
| [docs/README.md](docs/README.md) | 기능별 규칙(`rules/`)과 구조 분석(`analysis/`) 색인 |
| [CLAUDE.md](CLAUDE.md) | 작업 전 문서 확인 절차, 작업 흐름, 콘텐츠·리소스 규칙 |

기능을 고치기 전에 `docs/README.md`에서 그 기능의 규칙과 분석 문서를 먼저 확인해 주세요.
