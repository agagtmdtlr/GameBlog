# 개발·편집·배포 환경

화면을 띄우고, 값을 고쳐 저장하고, 사이트에 내보내는 환경마다 언제 쓰고 무슨 명령·주소·포트를 쓰는지 모은 안내.

- **기준:** main `7f2c110` (2026-12-12)
- **규칙:** [rules.md](../rules.md)의 "리소스", 작업 흐름은 [CLAUDE.md](../../CLAUDE.md) "작업 흐름"

반영 절차는 [workflow.md](workflow.md), 클라우드 세션은 [cloud.md](cloud.md). 환경을 바꾸면(포트, `npm run` 명령, `.claude/launch.json`, 저장 경로, 배포 워크플로, 앱 창) 같은 변경에서 이 문서의 표를 고친다.

## 한눈에

| 환경 | 언제 | 명령 | 주소 | 저장 |
|---|---|---|---|---|
| 배포 사이트 | 사람들이 보는 결과 | main에 push되면 저절로 | <https://agagtmdtlr.github.io/SlopBlog/> | 없음, 편집기 없음 |
| 원래 폴더 개발 서버 | main을 보기, 값 파일 고치기 | 앱: `preview_start {name: "gameblog"}` | `localhost:25173` | 값 파일만 → 편집기의 main에 반영 (M22) |
| 작업 워크트리 미리 보기 | 작업 브랜치 화면 | 워크트리에서 `npm run task:preview` 뒤 `preview_start {name: "preview"}` | `localhost:25180` | 그 워크트리 파일 |
| 셰이더 편집기 | 셰이더·후처리·재질 값 | 바로가기 `GameBlog 편집`(아래 "원클릭 실행"), `npm run edit`, 또는 주소에 `&edit`, `` ` `` 키 | 개발 서버 + `?content=<id>&edit` (메인 페이지 `?edit`) | 저장 단추 → 콘텐츠 `tuning.json`, 원래 폴더면 main에 반영 단추 |
| 배치 조정 앱 | 오브젝트 자리·메인 카메라 | 바로가기 `GameBlog 편집`, `npm run edit -- --layout` (또는 `npm run edit` 메뉴) | `…/layout.html?content=home` (앱 창) | 저절로 → 콘텐츠 `layout.json`, 원래 폴더면 main에 반영 단추 |
| 빌드 미리 보기 | 배포본과 같은 빌드 | `npm run build` 뒤 앱: `preview_start {name: "gameblog-production"}` | `localhost:4173` | 없음 |
| 리소스 시험 자리 | 그림·모델·영상을 고쳐 볼 때 | `npm run assets:status`, 확정 `assets:promote` | 개발 서버 `/__assets/…` | 로컬 → 확정하면 R2 + `assets/manifest.json` |

자세히: 편집기 [../tools/editor.md](../tools/editor.md), 배치 앱 [../tools/layoutApp.md](../tools/layoutApp.md), 리소스 [../tools/assets.md](../tools/assets.md), R2 [../tools/r2.md](../tools/r2.md), 테스트 명령 [../overview.md](../overview.md).

## 포트

| 포트 | 쓰는 곳 | 정하는 곳 |
|---|---|---|
| 25173 | 원래 폴더 서버 `gameblog`, 원래 폴더의 `npm run edit` | `.claude/launch.json`, `edit.mjs`의 `MAIN_PORT` |
| 25174 | 원래 폴더 서버 하나 더 (`gameblog-dev-alt`) | `.claude/launch.json` |
| 25180 | 미리 보기 자리 하나 (`preview`, M8) | `state.mjs`의 `PREVIEW_PORT` |
| 4173 | 빌드 미리 보기 (`gameblog-production`) | `.claude/launch.json` |

- 25000번대는 Windows 동적 포트 범위 밖이라 예약되지 않는다 ([workflow/preview.md](workflow/preview.md) "포트 예약"). 4173은 R2 CORS 정책에 들어 있어 옮기지 않는다.
- `vite.config.ts`에는 포트가 없다. 인자 없이 `npm run dev`만 치면 vite 기본 5173으로 뜬다. 앱 실행 설정이나 `npm run edit`를 쓴다.

## 폴더 두 가지

- **원래 폴더** (`D:\AgentD\GameBlog`, `main`): 세션은 고치지 않는다(가드가 막는다). 작업 시작·상태와 서버를 쓴다. 사용자가 편집기·배치 앱으로 값 파일만 저장하고 반영한다 (M22). 리소스 시험 자리(`.assets\local\`), R2 키 경로 파일(`r2-keys-path.local`), 병합 대기열 상태(`.git\gameblog\`)가 여기에만 있다.
- **작업 워크트리** (`D:\AgentD\GameBlog-wt\<주제>`): `npm run task:start -- <feature|fix|docs>/<주제>`가 만든다. 고치기·저장·커밋은 모두 여기서 한다. `node_modules`는 원래 폴더로 이어진 정션이다 (M14).

## 원클릭 실행 (바로가기 `GameBlog 편집`)

터미널 없이 아이콘 하나로 연다 (`tools/dev/launch.mjs`, 2026-12-11 사용자 요청).

- **만들기:** 원래 폴더에서 한 번 `npm run launch:shortcut`. 바탕화면과 시작 메뉴에 `GameBlog 편집` 바로가기가 생긴다. 바로가기는 원래 폴더에서 `node tools/dev/launch.mjs`를 부른다 (npm을 거치지 않는다). node 경로가 바뀌면 다시 만든다.
- **쓰기:** 더블클릭 → 묻지 않고 메인 페이지의 셰이더 편집기가 열린다 (2026-12-12 사용자 요청 "질문 없이 바로"). 배치 앱은 편집기 바닥의 **배치 앱으로**, 돌아올 때는 배치 앱의 **셰이더 편집기로** (같은 창, 서버는 그대로). 다른 콘텐츠는 화면에서 그 콘텐츠로 옮겨 가 ⚙로 연다. `npm run launch -- meadow`처럼 이름을 주면 그 콘텐츠로 연다. 원래 폴더 서버로 열리니 저장한 뒤 편집기의 **main에 반영**을 누른다. 터미널에서는 `npm run launch`(배치 앱부터는 `npm run launch -- --layout`). 번호 메뉴가 필요하면 `npm run edit`.
- **끄기:** 창을 닫으면 서버가 꺼지고 미리 보기 자리도 돌려준다 (`edit.mjs`·`slot.mjs`가 SIGHUP을 받아 정리). Ctrl+C도 같다.
- 멈출 일(자리 대기 등)이 생기면 까닭을 보인 채 Enter를 기다려 창이 바로 닫히지 않는다.

## 고르기 메뉴 (`npm run edit`)

콘텐츠 이름 없이 터미널에서 돌리면 번호로 묻는다 (`tools/dev/menu.mjs`, Enter는 1번). 셰이더 편집기와 배치 앱을 이 메뉴 하나에서 고른다 (2026-12-14 사용자 요청 "하나로 합쳐줘", 전에는 배치 앱이 `npm run layout`으로 따로였다).

**무엇을:** 메인 페이지 + `contents.json`에서 `open.content`가 있는 것의 셰이더 편집기, 그리고 배치 앱에 올라간 콘텐츠(`LAYOUT_APP_CONTENTS`, 지금 `home` 하나)는 바로 뒤에 배치 앱 줄이 하나 더 있다 (`startChoices`). 1번은 메인 페이지 셰이더 편집기다. `--layout`을 주면 배치 앱 콘텐츠만 묻는다(하나뿐이라 지금은 묻지 않는다). 작업 자리는 묻지 않는다: 원래 폴더에서 돌리면 원래 폴더 서버로 열어 저장·반영한다 (M22, 2026-12-12에 새 작업·이어서·보기만 고르기를 뺐다).

| 쓰는 법 | 하는 일 |
|---|---|
| `npm run edit -- meadow` | 그 콘텐츠의 셰이더 편집기를 바로 연다 |
| `--layout` | 셰이더 편집기 대신 배치 앱을 연다 (`npm run edit -- home --layout`). 배치 앱에 없는 콘텐츠면 멈춘다 |
| `--topic <주제>` | 원래 폴더에서 `feature/<주제>` 워크트리를 만들거나 있는 것을 쓴다 (코드도 같이 고칠 때) |
| `--no-open` | 브라우저를 열지 않는다 |
| 워크트리 안에서 | 그 워크트리 서버로 (`--topic`은 받지 않음) |
| 터미널이 아님 | 묻지 않고 메인 페이지 (`--layout`이면 배치 앱) |

- 작업 자리면 미리 보기 자리(25180)를 받아 그 워크트리 서버를 띄운다. 못 받으면 순번을 알리고 멈춘다.
- 포트에 서버가 이미 떠 있으면 그대로 쓴다. 이 명령이 띄운 서버는 Ctrl+C로 끄고, 그때 자리도 돌려준다.
- 배치 앱은 Edge(없으면 Chrome)의 `--app` 창, 저장소 밖 프로필 `~/.gameblog/layout-app`으로 연다.

## 이어서 열 때 최신 main 받기

`npm run edit`은 작업 워크트리 서버를 띄우기 전에 최신 main을 받는다 (`tools/dev/resume.mjs`의 `resumeSync`). 다른 세션·클라우드 PR이 바꾼 main 위에서 고치게 하려는 것이다. 미리 보기 자리를 먼저 받는다. 멈추지 않고, 못 받으면 까닭을 알리고 지금 상태로 연다.

| 상태 | 하는 일 |
|---|---|
| 랜딩 대기열에 있음 | 받지 않는다 (에이전트가 이 워크트리에서 rebase한다) |
| 병합·rebase 도중 | 받지 않는다. 마저 풀고 `task:sync` |
| 이 워크트리 서버가 떠 있음 | 받지 않는다. 열린 편집기가 옛 값을 다시 저장해 받은 값을 덮을 수 있다 → Ctrl+C 뒤 다시 |
| 원격을 못 받음 | 원래 폴더 main 기준으로 맞춘다 |
| 이미 최신 | 아무것도 안 한다 |
| 다른 파일도 바뀜 | 받지 않고 뒤처진 커밋 수와 파일을 알린다 → 커밋하거나 되돌린 뒤 `task:sync` |
| 저장 파일(`tuning.json`·`layout.json`)만 바뀜 | 그 경로만 `편집기 자동 저장`으로 커밋하고 병합한다 |
| 바뀐 것 없음 | 최신 main(뒤처졌으면 `origin/main`)을 병합한다 |
| main과 부딪힘 | `merge --abort`로 되돌린다. 저장 파일 커밋은 남는다 → 서버를 끄고 `task:sync` |

- 받은 main에서 `package-lock.json`이 달라져 정션이 떼어지면 서버를 띄우지 않고 그 워크트리에서 `npm ci`를 하라고 알린다.
- 원래 폴더에서 열 때는 `catchUpView`가 main을 `origin/main`으로 빨리 감는다. 잠금이 잡혀 있거나 안 되면(반영 안 한 값 파일이 들어올 main과 겹침 등) 알리고 그대로 연다. 반영할 때 다시 맞춘다.

## 저장과 배포에서 알 것

- 저장(`/__tuning/save`)은 개발 서버에만 붙는다 (`tools/tuning/save.mjs`). 원래 폴더 서버에서 저장한 값은 편집기의 **main에 반영**으로 넣는다 (M22, [../tools/editor.md](../tools/editor.md) "반영"). 작업 브랜치 서버의 리소스는 `.assets\local\@<브랜치>\`에 들어간다 (M12).
- 배포는 `.github/workflows/deploy.yml`: `npm ci` → `assets:check` → `npm test` → `build` → GitHub Pages. 실패하면 사이트가 바뀌지 않는다 (Linux 대소문자, R2에 없는 리소스, 남은 초안이 여기서 걸린다). 반영은 push에서 끝나므로(M19) 보이는 모습은 반영 전에 미리 보기로 보고, 배포된 사이트에서만 드러나는 문제(`/GameBlog/` 경로, 운영 R2 주소)는 사용자가 가끔 사이트를 열어 본다. 열린 사이트가 어느 배포인지는 `?profile`의 버전 줄이나 콘솔로 본다 ([lib/profiler.md](../lib/profiler.md) "버전").
