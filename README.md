# SlopBlog

<!-- README에는 씬·콘텐츠의 모습이나 놀이 묘사를 넣지 않는다. 구조·실행 방법 같은 기술 사실만 둔다 (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

three.js(WebGPU)와 TypeScript로 만든 정적 웹 앱입니다. 메인 페이지에서 3D 씬을 고르면 그 코드만 불러와 브라우저에서 실행합니다.

**배포 주소:** <https://agagtmdtlr.github.io/SlopBlog/>

- 메인 페이지의 콘텐츠 목록은 `src/content/home/contents.json`이며, 마지막으로 최신화한 때(`updated`)가 최근인 항목이 앞에 놓입니다. `hidden: true`인 항목은 메인 페이지에 나오지 않지만 주소로는 열립니다.
- PC 브라우저 전용입니다. 입력은 키보드와 마우스를 받고, 휴대폰·태블릿(터치)은 지원하지 않습니다.
- 놀이 기록(점수와 진행 상태)은 브라우저 IndexedDB에 저장합니다 (`src/lib/save/`). 서버 저장은 없습니다.
- WebGPU나 WebGL2를 지원하는 브라우저가 필요합니다. WebGPU가 없으면 three.js가 같은 셰이더를 WebGL2로 그립니다.

## 기술 구성

| 항목 | 내용 |
|---|---|
| 렌더링 | [three.js](https://threejs.org/)의 `WebGPURenderer` (WebGPU, 없으면 WebGL2 대체), 셰이더는 TSL(`three/tsl`) 노드로 직접 작성 |
| 물리 | 강체 물리 엔진 [Rapier](https://rapier.rs/) (`@dimforge/rapier3d`, WASM). 쓰는 콘텐츠만 내려받습니다 |
| 언어와 도구 | TypeScript, Vite, Vitest |
| 리소스 | Cloudflare R2 (아래 "리소스: Cloudflare R2" 참고) |
| 배포 | `main`에 반영되면 GitHub Actions가 리소스 검사(`assets:check`), 테스트, 빌드를 거쳐 GitHub Pages에 올립니다 |

런타임 의존성은 `three`와 `@dimforge/rapier3d` 둘입니다. Rapier는 `src/lib/rapier/`에서만 가져옵니다.

### 그래픽스

- **렌더러:** `three/webgpu`의 `WebGPURenderer` 하나를 실행 틀이 한 번 만들고, WebGPU가 없는 브라우저에서는 three.js가 같은 노드 재질을 WebGL2 백엔드로 그립니다 (따로 만든 대체 길은 없습니다). 픽셀 비율은 최대 2로 자릅니다. 콘솔에 `렌더러: WebGPU` 또는 `렌더러: WebGL2 대체`가 찍힙니다.
- **셰이더:** 모두 TSL 노드 재질(`NodeMaterial` 계열)입니다. GLSL, `ShaderMaterial`, `#include`는 쓰지 않습니다 (`WebGPURenderer`는 `ShaderMaterial`을 그리지 못합니다).
- **색과 톤 매핑:** 렌더러는 톤 매핑 없이 sRGB로만 냅니다. 빛을 선형으로 계산하는 공용 PBR이 셰이더 안에서 톤 매핑(ACES 근사식 또는 AgX)하고, 툰·외곽선은 sRGB로 계산한 값을 그대로 냅니다.
- **그림자:** three.js 내장 그림자 대신 콘텐츠가 빛 쪽 깊이 그림을 직접 그리고 공용 PBR이 읽습니다.
- **후처리:** 공용 스크린 패스 체인(`src/lib/shading/post/`)에서 모듈(SSAO, 피사계 심도, 빛줄기, 블룸, 렌즈 플레어, 렌즈 왜곡, 젖은 렌즈, 레트로 열화, 필름 룩, 제목 카드)을 골라 차례로 겁니다. 체인을 쓰면 메인 패스를 4× MSAA 렌더 타깃에 그리고, 내부 해상도(`renderScale`, 튜닝 값)로 작게 그린 뒤 화면 크기로 키울 수 있습니다.
- **정적 묶음:** 움직이지 않는 메시는 재질별로 한 메시로 이어 그리기 호출을 줄입니다 (`src/lib/shading/batching/`).
- **프로파일러:** 모든 화면 왼쪽 위에 FPS와 배포 버전명(예: `2026.12.15-34`)이 뜹니다. 주소에 `?profile`을 붙이면 CPU·GPU 시간, 메모리, 그리기 호출·정점 수, 콘텐츠가 나눈 구간별 시간과 구간을 끄고 켜는 단추가 더 뜹니다 (`src/lib/profiler/`).

자세한 구조와 결정은 [docs/engine/rendering.md](docs/engine/rendering.md), [docs/lib/shading.md](docs/lib/shading.md), [docs/lib/screenPass.md](docs/lib/screenPass.md), [docs/lib/profiler.md](docs/lib/profiler.md)에 있습니다.

**주소 옵션** (확인·비교용, 여러 개를 `&`로 이을 수 있습니다)

| 옵션 | 하는 일 |
|---|---|
| `?content=<id>` | 그 콘텐츠를 바로 엽니다 |
| `?profile` / `?profile=0` | 프로파일러 자세한 표시를 켜고 이 브라우저에 기억합니다 / 끕니다 |
| `?retro=off` | 메인 페이지 후처리에서 레트로 모듈(`retro`, `filmLook`)을 뺍니다 |
| `?post=off` | 메인 페이지 후처리를 제목 카드만 남기고 뺍니다 (내부 해상도와 MSAA는 그대로) |
| `?batch=off` | 메인 페이지 정적 묶음을 끕니다 |
| `?progressive=off` | 메인 페이지 소품을 나눠 보이지 않고 한 번에 컴파일합니다 |
| `?cache=off` / `clear` / `on` | 메인 페이지 리소스 캐시(IndexedDB)를 쓰지 않음 / 지우고 다시 씀 / 개발 서버에서도 켬 (기본은 배포본만 켬) |
| `?uber=1` | 표면 무늬 코드를 모든 불투명 PBR에 넣어 셰이더 종류를 줄입니다 (기본 꺼짐) |

## 콘텐츠 구조

지금 콘텐츠는 모두 엔진(`runtime/`) 위에서 돌아가는 **씬**(3D 공간)입니다. 엔진이 실시간 루프, 입력, 렌더러를 맡고, 씬은 자기 월드와 그래픽을 등록합니다. 콘텐츠마다 자기 폴더에 있고 서로를 모르기 때문에, 새 콘텐츠는 폴더를 하나 만들고 목록에 등록하는 것으로 더해집니다.

엔진(실행 틀)은 고리·시계·놀이 상태·원시 입력만 갖고, 걷기·나는 조작과 시작·멈춤 화면은 콘텐츠가 고르는 모듈입니다. 플레이 방식과 상관없이 모든 콘텐츠(메인 페이지 포함)는 실행 틀 하나 위에 조작·상호작용·시뮬레이션·길잡이 모듈을 조합해 만듭니다 (2026-12-10에 옮김, 결정과 남은 일은 [docs/engine/architecture.md](docs/engine/architecture.md)). 엔진을 쓰지 않던 미니 게임 계층(`?game=`)은 걷었습니다.

```mermaid
flowchart LR
    list["src/content/home/contents.json<br/>콘텐츠 목록"] --> home["메인 페이지<br/>content/home/"]
    home -- "콘텐츠 고르기" --> main["main.ts<br/>주소 읽기"]
    main -- "?content=id" --> scenes["content/index.ts<br/>CONTENT_LOADERS"]
    scenes --> scene["content/&lt;씬&gt;/<br/>ContentDefinition"]
    scene -- "층·후처리<br/>등록" --> engine["runtime/<br/>씬 실행 틀 + 렌더러"]
    lib["lib/<br/>모듈: 카메라, 캐릭터, 충돌,<br/>공용 셰이더, 기록 저장, 튜닝"] -.-> scene
    lib -.-> engine
```

- **필요할 때만 불러오기:** 등록부는 연 콘텐츠의 코드만 불러옵니다. 메인 페이지도 실행 틀에서 도는 진입 콘텐츠(`home`)이고 씬 코드는 받지 않습니다. 로딩 노이즈는 실행 틀을 받기 전에 먼저 뜹니다.
- **엔진은 콘텐츠를 모릅니다:** 콘텐츠의 `create(ctx)`가 `ctx.graphics`로 셰이더 층과 후처리를 등록하고, 엔진은 루프를 돌며 콘텐츠가 넘긴 카메라·빛으로 그릴 뿐입니다.
- **폴더끼리 독립:** 콘텐츠끼리 서로 가져다 쓰지 않습니다. 엔진은 콘텐츠를 가져오지 않고, 메인 페이지도 콘텐츠 하나로 쳐서 다른 콘텐츠를 가져오지 않습니다. 여러 곳이 함께 쓸 것은 `lib/`에 모듈로 두고, `lib/`은 엔진(약속 타입 말고)·콘텐츠·메인 페이지를 가져오지 않습니다. `src/layers.test.ts`가 이 규칙을 검사합니다.
- **브라우저 없이 테스트:** 월드와 오브젝트 상태는 GPU나 DOM에 기대지 않습니다. three.js는 `runtime/render/`, `runtime/app.ts`, `lib/shading/`, 그리고 `graphics/`·`shaders/` 폴더와 `*Graphics.ts` 파일에서만 씁니다.

| 폴더 | 담는 것 |
|---|---|
| `src/content/home/` | 메인 페이지(진입 콘텐츠 `home`)와 콘텐츠 목록(`contents.json`) |
| `src/runtime/` | 실행 틀: 고리·시계·놀이 상태, 렌더러, 원시 입력. 콘텐츠가 고르는 모듈: 걷기·나는 조작(`controls/`), 시작·멈춤 화면(`ui/playScreen.ts`) |
| `src/content/<씬>/` | 씬 하나: 월드와 규칙, 오브젝트, 그래픽 등록(`graphics/`), TSL 셰이더(`shaders/`) |
| `src/lib/` | 여러 콘텐츠가 골라 쓰는 모듈: 나는 카메라(`camera/`), 캐릭터 몸·걸음(`character/`), 텔레비전 모양(`tv/`), 수학(`math/`), 충돌(`physics/`), Rapier 물리(`rapier/`), 공용 셰이더 엔진·후처리(`shading/`), 프로파일러(`profiler/`), 플레이 기록 저장(`save/`), 리소스 주소(`assets/`), 튜닝 값(`tuning/`) 등 |
| `src/editor/` | 개발 전용 셰이더 편집기 (`npm run edit`, 배포본에 없음) |
| `src/layout/` | 개발 전용 편집기의 추상화 보기 (단색·외곽선 화면, 배포본에 없음) |
| `docs/` | 기능별 규칙과 구조 분석 |

**씬 더하기:** `src/content/<씬>/index.ts`에 `ContentDefinition`을 만들고, `src/content/index.ts`의 `CONTENT_LOADERS`에 더한 뒤, `src/content/home/contents.json`에 콘텐츠 항목(`"open": { "content": "<id>" }`)과 미리 보기 그림을 넣습니다. 전체 절차는 [docs/engine/architecture.md](docs/engine/architecture.md)와 [docs/content/home.md](docs/content/home.md)에 있습니다.

**셰이더 더하기:** 콘텐츠마다 새로 만들지 말고 공용 셰이더 엔진(`src/lib/shading/node.ts`)의 노드 재질(`createToonNodeMaterial`, `createOutlineNodeMaterial`, `createPbrNodeMaterial`)과 TSL 함수(`srgbToLinear`, `toonShade`, `pbrDirect` 등)를 먼저 씁니다. 콘텐츠만의 셰이더는 `src/content/<씬>/shaders/`에 TSL로 쓰고, 공용에 없는 스타일만 `src/lib/shading/styles/`에 더합니다. 규칙은 [docs/rules.md](docs/rules.md), 구조와 새 스타일 추가 절차는 [docs/lib/shading.md](docs/lib/shading.md)에 있습니다.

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

1. **고치기:** 고치는 동안에는 R2에 올리지 않습니다. 바꾼 파일은 로컬 PC 저장소 폴더의 `.assets/local/`(로컬 시험 자리)에 두고, 개발 서버가 이 파일을 우선 보여 줍니다. 몇 번을 고쳐도 R2에는 아무것도 쌓이지 않습니다.
2. **확정:** 결과가 마음에 들면 작업 브랜치에서 `npm run assets:promote -- <이름>`을 한 번 실행합니다. 파일이 R2에 올라가고 목록이 새 해시로 바뀌며, 이 목록 변경을 커밋합니다.
3. **배포:** 빌드된 사이트는 목록을 보고 R2 공개 주소에서 파일을 받습니다.

R2 업로드 키는 저장소 주인의 로컬 PC에서 저장소 밖에만 두므로, 확정(업로드)은 그 PC의 로컬 세션에서만 합니다. 클라우드 세션과 배포 CI는 키 없이 목록만 보고 검사·빌드합니다. 확정하지 않은 파일이 남았거나 리소스 파일이 git에 들어가면 검사가 멈춥니다.

명령과 자세한 내용: [assets/README.md](assets/README.md), [docs/tools/assets.md](docs/tools/assets.md), [docs/tools/r2.md](docs/tools/r2.md).

## 로컬 편집 환경

개발 서버에만 붙는 도구로, 화면을 보면서 값을 직접 고치고 콘텐츠 폴더의 파일에 저장합니다. 배포본에는 들어가지 않습니다.

| 명령 | 고치는 것 | 저장 |
|---|---|---|
| `npm run edit` | 셰이더, 후처리, 재질 값 (콘텐츠 화면 옆 패널) | 저장 단추 → `tuning.json` |
| 같은 편집기의 오브젝트 탭 | 오브젝트 위치·회전·크기, 메인 카메라 구도 | 0.5초 뒤 자동 → `layout.json` |

- 패널 맨 위에서 화면을 **그래픽스**(실제 화면)와 **추상화**(단색·외곽선, 평면도와 4:3·16:9·16:10 비율을 나란히 표시)로 바꿉니다. 다시 불러오지 않으며 고른 것과 실행 취소 기록이 그대로 남습니다. 추상화는 메인 페이지에만 있습니다.
- 이름 없이 실행하면 번호 메뉴에서 콘텐츠를 고르고, `npm run edit -- meadow`처럼 이름을 주면 바로 엽니다.
- 원클릭: 한 번 `npm run launch:shortcut`을 실행하면 바탕화면과 시작 메뉴에 `GameBlog 편집` 바로가기가 생깁니다. 더블클릭하면 묻지 않고 메인 페이지 편집기가 열립니다. 창을 닫으면 서버도 꺼집니다.
- **값만 고칠 때:** 워크트리 없이 원래 폴더(`main`)의 서버에서 저장하고, 편집기 바닥의 **main에 반영**을 누릅니다. 랜딩 잠금 안에서 그 값 파일(`tuning.json`·`layout.json`)만 최신 `origin/main` 위에 커밋해 push하고, 원래 폴더의 작업 파일은 건드리지 않습니다. 콘텐츠 값이면 `contents.json`의 `updated`도 같은 커밋에서 고칩니다. 테스트와 빌드는 배포 워크플로가 돌립니다.
- **코드도 같이 고칠 때:** `npm run edit -- meadow --topic <주제>`처럼 작업 워크트리의 서버로 열고, 저장된 파일을 다른 변경처럼 커밋해서 PR로 반영합니다(`npm run task:pr`).

포트와 환경별 정리: [docs/dev/environments.md](docs/dev/environments.md).

## 에이전트 병렬 작업과 병합

여러 에이전트 세션이 이 저장소에서 동시에 일합니다. 어느 세션도 `main`에서 직접 작업하거나 `main`에 push하지 않으며, 이 길을 벗어나는 작업은 훅이 막습니다. 로컬 세션과 클라우드 세션 모두 작업 브랜치를 push해 `main`으로 PR을 열고, PR 워크플로가 PR을 최신 `main`과 합친 꼴로 검사해 하나씩 병합합니다.

- **로컬 세션**(저장소 주인의 PC): 세션마다 브랜치와 워크트리를 따로 받고, 끝나면 `npm run task:pr`로 PR을 엽니다. 저장소 주인이 편집기로 값 파일만 고칠 때는 위 "로컬 편집 환경"의 **main에 반영**을 씁니다.
- **클라우드 세션**(Claude Code 웹): `claude/` 브랜치를 push하고 PR을 엽니다. 아래 "클라우드 세션"을 봅니다.

```mermaid
flowchart TB
    subgraph sessions["동시에 일하는 세션들"]
        a["로컬 세션 A<br/>task:start feature/x"] --> wa["워크트리<br/>../GameBlog-wt/x"]
        b["로컬 세션 B<br/>task:start fix/y"] --> wb["워크트리<br/>../GameBlog-wt/y"]
        c["클라우드 세션<br/>claude/z"]
    end
    wa -- "자기 파일만 커밋,<br/>task:pr" --> local
    wb -- "자기 파일만 커밋,<br/>task:pr" --> local
    local["로컬 검사<br/>최신 main 합치기, 리소스,<br/>핫스팟 알림"] -- "push, PR" --> pr
    c -- "push, PR" --> pr
    subgraph pr["PR 워크플로 pr.yml (PR마다 동시에)"]
        direction LR
        p1["origin/main에<br/>PR을 병합"] --> p2["리소스 검사<br/>npm test, 빌드"] --> p3["병합 커밋을<br/>main에 push"]
    end
    p1 -- "충돌" --> back["세션으로 돌려보냄:<br/>task:sync로 풀고 다시"]
    p2 -- "실패" --> back
    p3 -- "main이 움직임<br/>(최대 3번)" --> p1
    p3 --> deploy["배포 워크플로<br/>GitHub Pages"]
```

1. **시작:** `npm run task:start -- <feature|fix|docs>/<주제>`가 최신 `main`에서 브랜치와 워크트리(`../GameBlog-wt/<주제>`)를 만듭니다. 워크트리는 이 도구로만 만들고 지웁니다. 손으로 하는 `git worktree add`·`remove`나 워크트리 폴더 통째 지우기는 가드가 막습니다 (워크트리의 `node_modules`는 원래 폴더의 연결이라 잘못 지우면 원래 폴더의 패키지가 지워집니다).
2. **작업:** 세션은 자기 워크트리에서만 고치고 바꾼 파일만 골라 커밋합니다. 로컬 미리 보기 자리는 하나를 차례로 나눠 씁니다(`npm run task:preview`). 여러 세션이 함께 고치는 핫스팟(문서 색인, 메인 페이지 콘텐츠 목록, 휴대 게임기 폴더, 값 파일)은 정한 쓰는 법이 있습니다 ([docs/rules.md](docs/rules.md) "병렬 작업").
3. **PR:** `npm run task:pr`이 최신 `main`을 브랜치로 합치고 로컬에서만 되는 검사(확정 안 한 리소스, 세션별 기록, `updated` 알림, 핫스팟 알림)를 한 뒤, 브랜치를 push해 PR을 엽니다. 그다음 병합을 기다렸다가 워크트리를 정리합니다. 테스트와 빌드는 CI가 돌립니다 (`-- --test`면 로컬에서도). `-- --draft`는 검사만 하고 병합하지 않는 초안 PR입니다.
4. **병합:** PR 워크플로(`.github/workflows/pr.yml`)가 받아 온 `origin/main`에 PR을 `--no-ff`로 합친 병합 커밋을 만들고, 그 커밋으로 리소스 검사·`npm test` 전체·빌드를 돌린 뒤(Linux에서 30초 안팎) 강제 아닌 push로 `main`에 올립니다. 그사이 다른 PR이 `main`을 움직였으면 push가 거절되어 새 `main` 위에서 다시 합치고 검사합니다(최대 3번). 그래서 따로 통과한 PR 둘이 함께 들어가 깨지는 일이 없고, 사람이 순서를 정해 병합하지 않습니다 (`gh pr merge`는 가드가 막습니다). 병합하면 브랜치를 지우고 배포를 부릅니다. 초안이나 작업 브랜치가 아닌 PR은 검사만 합니다.
5. **충돌:** 병합 드라이버가 자주 부딪히는 파일을 합칩니다. 마크다운은 같은 자리에 양쪽이 줄을 덧붙이기만 했으면 둘 다 살리고, 메인 페이지 콘텐츠 목록(`contents.json`)은 콘텐츠별로 합쳐 `updated`는 늦은 시각을 쓰고, 리소스 목록과 `.claude/launch.json`은 이름별로 합칩니다. 그 밖의 충돌이나 검사 실패는 브랜치를 그대로 세션에 돌려보내고, 세션이 `npm run task:sync`로 풀어 다시 `task:pr`을 칩니다. 자주 부딪힌 파일 순위는 `npm run task:report`로 봅니다.
6. **예비 길:** GitHub을 쓸 수 없을 때는 `npm run task:enqueue`가 로컬 랜딩 에이전트로 반영합니다(잠금 안에서 rebase, 바뀐 곳 테스트, push). 진행 중인 랜딩은 `npm run task:status`·`task:watch`로 봅니다.

**클라우드 세션:** 로컬 워크트리·R2 키가 없으므로 `npm run task:*`는 바로 멈추고 PR 절차를 알립니다. 세션은 `claude/<주제>` 브랜치에 바꾼 파일만 커밋해 push하고 PR을 엽니다. 검사·병합은 위 4와 같은 PR 워크플로가 합니다. 리소스 확정과 미리 보기 그림 다시 찍기는 로컬 세션에서 합니다.

전체 절차: [CLAUDE.md](CLAUDE.md), [docs/dev/workflow.md](docs/dev/workflow.md), PR 반영은 [docs/dev/workflow/pr.md](docs/dev/workflow/pr.md), 클라우드는 [docs/dev/cloud.md](docs/dev/cloud.md).

## 시작하기

Node.js 24(배포 워크플로와 같은 버전)에서 확인했습니다.

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 의존성 설치 |
| `npm run dev` | 개발 서버 실행 |
| `npm test` | 단위 테스트 전부 (Vitest) |
| `npm run build` | 타입 검사 후 `dist/`에 빌드 |

주소에 아무것도 붙이지 않으면 메인 페이지가 열립니다. 콘텐츠를 바로 열려면 주소 뒤에 `?content=<id>`를 붙입니다. 폴더별 테스트, 리소스 같은 다른 명령은 [docs/overview.md](docs/overview.md)에 있습니다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/overview.md](docs/overview.md) | 컨셉, 기술, 명령어, 폴더 지도, 테스트 프로젝트 |
| [docs/README.md](docs/README.md) | 문서 색인: 규칙(`rules.md`), 개발 흐름(`dev/`), 엔진(`engine/`), 공용 모듈(`lib/`), 도구(`tools/`), 콘텐츠(`content/`) |
| [CLAUDE.md](CLAUDE.md) | 작업 전 문서 확인 절차, 작업 흐름, 콘텐츠·리소스 규칙 |

기능을 고치기 전에 `docs/README.md`에서 그 기능의 규칙과 분석 문서를 먼저 확인해 주세요.
