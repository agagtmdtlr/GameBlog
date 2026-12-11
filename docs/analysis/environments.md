# 개발·편집·배포 환경 안내

> 기준 커밋: `main` `2d92802` 위의 `feature/edit-resume-sync` (2026-12-10)

이 저장소에서 화면을 띄우고, 값을 고쳐 저장하고, 사이트에 내보내는 환경을 한 장에 모은 안내다. 환경마다 언제 쓰는지, 어떤 명령과 주소를 쓰는지, 저장이 되는지만 적는다. 자세한 동작은 각 줄의 문서에 있다.

- **규칙:** CLAUDE.md "작업 흐름"·"콘텐츠·리소스", [rules/assets.md](../rules/assets.md)
- **관리:** 아래 "이 문서 관리"

## 한눈에

| 환경 | 언제 | 명령 | 주소 | 저장 |
|---|---|---|---|---|
| 배포 사이트 | 사람들이 보는 결과 | (main에 push되면 저절로) | <https://agagtmdtlr.github.io/GameBlog/> | 없음. 편집기도 붙지 않는다 |
| 원래 폴더 개발 서버 | main을 보기만 할 때 | 원래 폴더에서 `npm run dev` (앱: `preview_start {name: "gameblog"}`) | `http://localhost:25173/` | 거절 (409, 보기 전용) |
| 작업 워크트리 미리 보기 | 작업 브랜치의 화면을 볼 때 | 워크트리에서 `npm run task:preview` 뒤 `preview_start {name: "preview"}` | `http://localhost:25180/` | 그 워크트리 파일에 저장 |
| 셰이더 편집기 | 셰이더·후처리·재질 값 | `npm run edit` (번호 메뉴) 또는 주소에 `&edit`, `` ` `` 키 | 위 두 개발 서버 주소 + `?content=…&edit` | 저장 단추 → 콘텐츠 `tuning.json` |
| 배치 조정 앱 | 오브젝트 자리·메인 카메라 구도 | `npm run layout` (번호 메뉴) | `…/layout.html?content=home` (앱 창) | 0.5초 뒤 저절로 → 콘텐츠 `layout.json` |
| 빌드 미리 보기 | 배포본과 같은 빌드를 로컬에서 | `npm run build` 뒤 `npm run preview` (앱: `preview_start {name: "gameblog-production"}`) | `http://localhost:4173/` | 없음 |
| 리소스 시험 자리 | 그림·모델·영상을 고쳐 볼 때 | `npm run assets:status`, 확정은 `assets:promote` | 개발 서버의 `/__assets/…` | 로컬 파일 → 확정하면 R2 + `assets/manifest.json` |

포트 25173·25174·25180은 이 PC의 Windows 동적 포트 범위 밖으로 옮긴 것이다 ([gitFlow/preview.md](gitFlow/preview.md)). 25174는 원래 폴더 서버를 하나 더 띄울 때 쓰는 예비(`gameblog-dev-alt`)다.

## 고르기 메뉴 (`npm run edit`·`npm run layout`)

콘텐츠 이름을 외우지 않아도 된다. 이름 없이 터미널에서 돌리면 번호 메뉴가 차례로 묻는다 (`tools/dev/menu.mjs`, 2026-12-09 사용자 요청).

```
PS D:\AgentD\GameBlog> npm run edit
어느 콘텐츠를 열까요?          ← 메인 페이지 + contents.json의 씬·미니 게임 (배치 앱은 앱에 올라간 것만, 하나면 묻지 않음)
  1) 메인 페이지  (home)
  2) 행성 산책  (planet)
  ...
어디서 열까요?                 ← 원래 폴더에서만 묻는다
  1) 새 작업      feature/edit-planet-1209   ← <edit|layout>-<콘텐츠>-<월일>, 워크트리를 만들고 저장 가능
  2) 이어서       feature/desk-props         ← main에 안 들어갔거나 커밋 안 한 변경이 있는 워크트리
  3) 보기만       main (저장 안 됨)
번호 (Enter = 1)>
```

- Enter만 치면 1번이다. 고르면 서버가 뜨고 창이 열린다.
- 이름을 주면 지금처럼 바로 연다: `npm run edit -- meadow`, `--topic <주제>`(그 워크트리), `--view`(보기만). 작업 워크트리 안에서 돌리면 작업 자리는 묻지 않는다.
- 터미널이 아니면(입력을 넘겨받는 실행) 묻지 않고 메인 페이지, 원래 폴더면 보기만이다.
- 반영이 끝나 남은 옛 워크트리는 이어서 목록에 나오지 않는다. 그런 폴더는 `npm run task:status`의 "남은 폴더"에 보인다.

## 이어서 열 때 최신 main 받기

다른 세션·클라우드 PR로 main이 바뀌었으면 그 위에서 고치도록, `npm run edit`·`layout`은 작업 워크트리 서버를 띄우기 전에 최신 main을 받는다 (`tools/dev/resume.mjs`, 2026-12-10 사용자 요청). 새 작업·이어서·워크트리 안에서 돌리기 모두 같다. 멈추지 않고, 못 받으면 까닭을 알리고 지금 상태로 연다.

| 상태 | 하는 일 |
|---|---|
| 이미 최신 main 위 | 아무것도 안 한다 |
| 커밋 안 한 변경이 없음 | origin을 받아 최신 main을 병합한다 (`task:sync`와 같은 기준) |
| 편집기 저장 파일(`tuning.json`·`layout.json`)만 바뀜 | 그 경로만 `편집기 자동 저장`으로 커밋하고 병합한다 |
| 다른 파일도 바뀜 | 받지 않는다. 뒤처진 커밋 수와 파일을 알린다 → 커밋하거나 되돌린 뒤 `task:sync` |
| main과 부딪힘 | 병합을 되돌린다(`merge --abort`, 파일이 충돌 표시로 깨지지 않게). 저장 파일 커밋은 남는다 → 서버를 끄고 `task:sync`로 푼다 |
| 랜딩 대기열에 있음, 병합·rebase 도중 | 받지 않는다. 에이전트가 같은 워크트리에서 rebase한다 |
| 이 워크트리 서버가 이미 떠 있음 | 받지 않는다. 열린 편집기가 옛 값을 다시 저장해 받은 값을 덮을 수 있다 → Ctrl+C로 끄고 다시 |
| 원격을 못 받음(인터넷 없음) | 원래 폴더 main 기준으로 맞춘다 |

- 미리 보기 자리를 먼저 받는다. 못 받으면 받기 전에 멈춘다.
- 받은 main에서 `package-lock.json`이 바뀌어 node_modules 정션이 떼어지면 서버를 띄우지 않고 그 워크트리에서 `npm ci`를 하라고 알린다.
- 원래 폴더에서 보기만 할 때는 main을 origin/main으로 빨리 감는다 (`catchUpMain`). 다른 명령이 잠금을 쥐었거나 빨리 감기가 안 되면 알리고 그대로 본다.

## 폴더 두 가지

- **원래 폴더** `D:\AgentD\GameBlog`: `main`. 여기서는 고치지 않는다. 작업 시작(`task:start`)·상태(`task:status`)와 보기 전용 서버만 쓴다. 리소스 시험 자리(`.assets\local\`)와 R2 키 경로 파일(`r2-keys-path.local`)도 여기에만 있다.
- **작업 워크트리** `D:\AgentD\GameBlog-wt\<주제>`: `npm run task:start -- <feature|fix|docs>/<주제>`가 만든다. 모든 고치기·저장·커밋은 여기서 한다. `node_modules`는 원래 폴더로 이어진 정션이다 (지울 때 먼저 정션을 `rmdir`).

## 편집 환경

### 셰이더 편집기 (`?edit`)

- **열기:** `npm run edit`이 서버 띄우기와 편집기 열기를 한 번에 한다 (위 "고르기 메뉴"). 원래 폴더에서 보기만이면 25173, 작업 자리면 미리 보기 자리(25180). 콘텐츠 이름은 `src/content/home/contents.json`의 `open.content`, 없으면 메인 페이지.
- **바꾸는 것:** 셰이더·후처리 페이지, 오브젝트 모드의 재질. 배치 앱에 없는 콘텐츠(행성·색칠 놀이)는 오브젝트 모드에서 자리도 바꾼다.
- **저장:** 저장 단추로 콘텐츠 폴더의 `tuning.json`(배치 값은 `layout.json`)에 쓴다. 개발 서버에만 붙고 배포본에는 들어가지 않는다.
- **자세히:** [tuningEditor/run.md](tuningEditor/run.md)(열기·저장), [tuningEditor.md](tuningEditor.md)

### 배치 조정 앱 (`npm run layout`)

- **바꾸는 것:** 앱에 올라간 콘텐츠(지금 메인 페이지)의 오브젝트 자리·돌림·크기, 메인 카메라 구도. 이 콘텐츠들은 실제 화면 편집기에서 배치가 꺼지고 재질만 바뀐다 (결정 L8).
- **보는 것:** 큰 작업 화면, 아래에 16:9·폰·태블릿 비율 띠, 평면도·안내선, 실제 보기 창.
- **열기:** `npm run layout` (위 "고르기 메뉴"), 이름을 주면 `npm run layout -- home --topic <주제>`. Edge(없으면 Chrome) 앱 창, 프로필은 `~/.gameblog/layout-app`.
- **자세히:** [layoutApp.md](layoutApp.md), 배치 데이터 [sceneObjects.md](sceneObjects.md)

### 리소스 (그림·모델·영상)

- git에 넣지 않는다. 고치는 동안은 로컬 시험 자리에 두고, 작업 브랜치에서 `npm run assets:promote -- <이름>`으로 R2에 올리고 `assets/manifest.json`만 커밋한다.
- 작업 브랜치의 서버·편집기가 쓰는 파일은 브랜치 자리(`.assets\local\@<브랜치>\`)에 들어간다. 확정 안 한 파일이 남으면 `task:check`가 멈춘다 (사용자에게 확정할지 묻는다).
- 업로드 키는 저장소 밖에만 있다. 저장소에는 키 파일 경로를 적은 `r2-keys-path.local`만 둔다.
- **자세히:** [rules/assets.md](../rules/assets.md), [assets.md](assets.md), R2 운영 [r2.md](r2.md)

## 반영과 배포

```
워크트리에서 고치기 → 바꾼 파일만 경로로 커밋 → npm run task:enqueue (백그라운드)
  → 랜딩 에이전트: main 따라잡기 → rebase → check(바뀐 곳 테스트·build) → main에 병합·push
  → GitHub Actions deploy.yml: npm ci → assets:check → npm test → build → GitHub Pages
```

- 세션은 main에 직접 push하지 않는다. 결과 `landed`면 워크트리가 정리되고, `conflict`·`check-failed`면 워크트리에서 고쳐 다시 넣는다.
- 랜딩은 push에서 끝난다. 배포 사이트를 열어 보는 확인은 하지 않는다 (M19). 보이는 모습은 반영 전에 미리 보기(25180)로 확인하고, 배포 실패는 `task:status`·`task:start`가 알린다.
- 배포 워크플로가 실패하면 사이트가 바뀌지 않는다. Linux 대소문자, R2에 없는 리소스, 남은 초안이 여기서 걸린다.
- 콘텐츠의 보이는 모습이 바뀌면 `src/content/home/contents.json`의 `updated`와 메인 페이지 미리 보기 그림을 함께 고친다 ([home.md](home.md) "미리 보기 최신화").
- **자세히:** [gitFlow.md](gitFlow.md)(명령·결정), [gitFlow/landing.md](gitFlow/landing.md)(랜딩 에이전트·배포)

## 테스트

| 명령 | 돌리는 것 |
|---|---|
| `npm test` | 모든 테스트 프로젝트 (배포 워크플로도 이것) |
| `npm run test:only <이름>` | 게임·콘텐츠 하나와 계층 규칙 |
| `npm run task:check` | 바뀐 곳에 맞는 테스트와 build (랜딩 에이전트도 이것) |
| `npx tsc --noEmit -p .` | 타입 검사 |

테스트 프로젝트 나누기는 [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md)의 "테스트".

## 이 문서 관리

- 환경을 더하거나 바꾸는 변경(포트, `npm run` 명령, 실행 설정 `.claude/launch.json`, 저장 경로, 배포 워크플로, 앱 창)은 같은 변경에서 이 문서의 표와 그 절을 고친다.
- 이 문서에는 "언제·명령·주소·저장"만 둔다. 동작 설명은 각 환경의 분석 문서에 쓰고 여기서는 링크만 건다.
- 명령 목록은 [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md)의 "명령어"와 겹친다. 명령을 바꾸면 둘 다 고친다.
