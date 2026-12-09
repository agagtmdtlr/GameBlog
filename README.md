# GameBlog

[English](README.en.md) | **한국어**

GameBlog는 three.js로 만든 3D 놀이 공간 블로그입니다. 글을 읽는 대신, 화면 속 콘텐츠를 직접 움직이고 눌러 보면서 즐기는 곳입니다.

**바로 가기:** <https://agagtmdtlr.github.io/GameBlog/>

## 메인 화면

사이트에 들어오면 만화책 한 페이지처럼 칸이 나뉜 메인 화면이 보입니다. 칸마다 콘텐츠가 하나씩 들어 있고, 마음에 드는 칸을 누르면 바로 그 콘텐츠를 플레이할 수 있습니다.

- **바로 플레이하는 콘텐츠:** 캐릭터를 움직여 돌아다니는 3D 공간도 있고, 가볍게 즐기는 미니 게임도 있습니다. 모두 브라우저에서 실시간으로 그려지며 키보드, 마우스, 터치로 조작합니다.
- **새 콘텐츠는 맨 앞에:** 가장 최근에 추가한 콘텐츠가 첫 칸에 놓입니다. 콘텐츠가 늘어나면 빈 칸이 하나씩 채워집니다.
- **메인으로 돌아가기:** 콘텐츠마다 있는 "메인으로" 버튼을 누르면 메인 화면으로 돌아옵니다.
- **기록 저장:** 미니 게임의 점수와 진행 중이던 판은 지금 쓰는 브라우저에 저장됩니다.

조작 방법은 콘텐츠마다 다릅니다. WebGL2를 지원하는 브라우저에서 열어 주세요.

## 기술 구성

| 항목 | 내용 |
|---|---|
| 렌더링 | [three.js](https://threejs.org/) (WebGL2), 직접 작성한 GLSL 셰이더 |
| 언어와 도구 | TypeScript, Vite, Vitest |
| 리소스 | Cloudflare R2 (아래 "리소스: Cloudflare R2" 참고) |
| 배포 | `main`에 푸시하면 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 올립니다 |

런타임 의존성은 `three` 하나뿐입니다.

## 콘텐츠는 씬 단위로 관리됩니다

콘텐츠는 엔진 위에서 돌아가는 **씬**(3D 공간)이거나, 혼자 돌아가는 **미니 게임**입니다. 콘텐츠마다 자기 폴더에 있고 서로를 모르기 때문에, 새 콘텐츠는 폴더를 하나 만들고 목록에 등록하는 것으로 더해집니다.

```mermaid
flowchart LR
    list["src/home/contents.json<br/>칸 목록"] --> home["메인 화면<br/>칸"]
    home -- "칸 누르기" --> main["main.ts<br/>주소 읽기"]
    main -- "?scene=id" --> scenes["content/index.ts<br/>SCENES"]
    main -- "?game=id" --> games["games/index.ts<br/>GAMES"]
    scenes --> scene["content/&lt;씬&gt;/<br/>SceneDefinition"]
    scene -- "메시·그림·셰이더<br/>등록" --> engine["engine/<br/>게임 루프 + 렌더러"]
    games --> game["games/&lt;게임&gt;/<br/>GameDefinition"]
    common["content/common/<br/>캐릭터, 카메라"] -.-> scene
    lib["lib/<br/>공용 셰이더, 기록 저장"] -.-> scene
    lib -.-> game
```

- **필요할 때만 불러오기:** 메인 화면은 처음에 엔진이나 게임 코드를 받지 않고, 콘텐츠를 누를 때 그 코드만 불러옵니다.
- **엔진은 콘텐츠를 모릅니다:** 씬의 `create(graphics)`가 `Graphics`로 메시, 그림, 셰이더 층을 등록하고, 엔진은 루프를 돌며 받은 것을 그릴 뿐입니다.
- **폴더끼리 독립:** 씬끼리, 게임끼리 서로 가져다 쓰지 않고, 게임은 엔진을 쓰지 않으며, 엔진은 콘텐츠를 가져오지 않습니다. `src/layers.test.ts`가 이 규칙을 검사합니다.
- **브라우저 없이 테스트:** 월드와 오브젝트 상태는 GPU나 DOM에 기대지 않습니다. three.js는 `engine/render/`, `lib/shading/`, `graphics/` 폴더에서만 씁니다.

| 폴더 | 담는 것 |
|---|---|
| `src/home/` | 메인 화면: 칸 배치, 칸 목록(`contents.json`) |
| `src/engine/` | 코어 엔진: 게임 루프, 렌더러, 입력, 수학, 물리 |
| `src/content/<씬>/` | 씬 하나: 월드와 규칙, 오브젝트, 그래픽 등록, GLSL |
| `src/content/common/` | 여러 씬이 함께 쓰는 캐릭터, NPC, 카메라 |
| `src/games/<게임>/` | 미니 게임 하나: 규칙, 화면, 그리기 |
| `src/lib/` | 여러 콘텐츠가 함께 쓰는 코드: 공용 셰이더 엔진(`shading/`), 플레이 기록 저장 |
| `docs/` | 기능별 규칙과 구조 분석 |

**씬 더하기:** `src/content/<씬>/index.ts`에 `SceneDefinition`을 만들고, `src/content/index.ts`의 `SCENES`에 더한 뒤, `src/home/contents.json`에 칸 항목(`"open": { "scene": "<id>" }`)과 미리 보기 그림을 넣습니다. 미니 게임은 `GameDefinition`과 `GAMES`로 같은 방식입니다. 전체 절차는 [docs/analysis/architecture.md](docs/analysis/architecture.md)와 [docs/analysis/home.md](docs/analysis/home.md)에 있습니다.

셰이더가 필요하면 게임·씬마다 새로 만들지 말고 공용 셰이더 엔진의 스타일(`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`)과 GLSL 조각(`#include <shading/color>` 등)을 먼저 씁니다. 공용에 없는 스타일만 `src/lib/shading/styles/`에 더합니다. 규칙은 [docs/rules/shading.md](docs/rules/shading.md), 구조와 새 스타일 추가 절차는 [docs/analysis/shading.md](docs/analysis/shading.md)에 있습니다.

## 리소스: Cloudflare R2

그림, 모델, 영상은 git에 넣지 않습니다. 파일은 **Cloudflare R2** 버킷에 내용 해시 이름(`<SHA-256>.<확장자>`)으로 있고, git에는 리소스 이름과 파일을 잇는 목록 `assets/manifest.json`만 있습니다.

```mermaid
flowchart LR
    subgraph local["내 PC (올리지 않음)"]
        edit["Blender, 편집기,<br/>assets:build"] --> slot[".assets/local/<br/>로컬 시험 자리"]
        slot --> dev["개발 서버<br/>/__assets/&lt;이름&gt;"]
    end
    slot -- "assets:promote<br/>(작업 브랜치)" --> r2[("Cloudflare R2<br/>&lt;해시&gt;.&lt;확장자&gt;")]
    slot -- "assets:promote" --> manifest["assets/manifest.json<br/>(커밋)"]
    manifest --> site["배포된 사이트<br/>assetUrl(이름)"]
    r2 -- "공개 주소" --> site
```

1. **로컬에서 고치기:** 작업하는 동안 바꾼 파일은 로컬 시험 자리(`.assets/local/`)에 두고, 개발 서버는 거기서 먼저, 그다음 로컬 캐시, 마지막으로 R2에서 가져와 보여 줍니다.
2. **한 번에 확정:** 다 고쳤으면 작업 브랜치에서 `npm run assets:promote <이름>`으로 R2에 올리고 `assets/manifest.json`을 고쳐 커밋합니다.
3. **배포:** 빌드된 사이트는 목록을 보고 R2 공개 주소에서 리소스를 받습니다.

- R2 접근 키는 저장소 밖에 있고, 저장소에는 키 파일 경로만 있습니다.
- 확정하지 않은 로컬 파일이 남은 브랜치는 검사에서 멈추고, 리소스 파일이 git에 들어가면 저장소 테스트가 실패합니다.
- 두 브랜치가 `assets/manifest.json`을 고치면 병합 드라이버가 이름별로 합칩니다.

명령과 자세한 내용: [assets/README.md](assets/README.md), [docs/analysis/assets.md](docs/analysis/assets.md), [docs/analysis/r2.md](docs/analysis/r2.md).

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

주소에 아무것도 붙이지 않으면 메인 화면이 열립니다. 콘텐츠를 바로 열려면 주소 뒤에 `?scene=<id>`(3D 공간)나 `?game=<id>`(미니 게임)를 붙입니다. 개발 서버에서는 ⚙ 버튼으로 셰이더 값을 고치는 편집기가 열립니다. 폴더별 테스트, 편집기, 리소스 같은 다른 명령은 [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)에 있습니다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | 컨셉, 기술, 명령어, 폴더 지도, 테스트 프로젝트 |
| [docs/README.md](docs/README.md) | 기능별 규칙(`rules/`)과 구조 분석(`analysis/`) 색인 |
| [CLAUDE.md](CLAUDE.md) | 작업 전 문서 확인 절차, 작업 흐름, 콘텐츠·리소스 규칙 |

기능을 고치기 전에 `docs/README.md`에서 그 기능의 규칙과 분석 문서를 먼저 확인해 주세요.
