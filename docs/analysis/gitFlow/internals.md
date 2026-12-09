# 브랜치·병합 대기열: 파일·자료·훅·테스트

[gitFlow.md](../gitFlow.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

## 파일

| 파일 | 역할 |
|---|---|
| `tools/git/task.mjs` | 명령 (`start`, `sync`, `check`, `enqueue`(=`land`), `preview`, `overlay`, `status`, `drop`), 병합·push(`mergeAndPush`), 정리 |
| `tools/git/agent.mjs` | 랜딩 에이전트: 대기열 넣기·비우기(`enqueueTask`), rebase와 `.md` 덧붙이기 충돌 풀기, 배포 기다리기(`gh`), 사이트 스크린샷(Playwright), 잠금 밖 반영 확인(`verifyLanding`), git 밖 랜딩 기록 |
| `docs/landing-log.md` | 2026-12-09까지의 랜딩 기록 (더는 덧붙이지 않는다. 그 뒤는 `.git/gameblog/landing/log.md`) |
| `tools/git/state.mjs` | 경로(원래 폴더, 공용 폴더, `-wt` 폴더), 브랜치 이름 꼴(`feature\|fix\|docs/<소문자-숫자>`), 잠금, 번호표, 작업 목록, 통과 기록, 미리 보기 자리 |
| `tools/git/scope.mjs` | 바뀐 파일 → 테스트 범위, 다시 테스트 생략 규칙 (M4) |
| `tools/git/overlay.mjs` | 세션별 로컬 기록 (`run`, `promote`), 대상 표(`TARGETS`, 지금은 `launch`) |
| `tools/git/mergeLaunch.mjs` | `.claude/launch.json` 병합 드라이버 (설정 이름별 3방향, M10) |
| `tools/git/cleanup.mjs` | 따로 떨어진 정리 프로세스 (명령이 워크트리 안에서 돌 때) |
| `tools/git/guardTool.mjs` | Claude Code `PreToolUse` 가드 (미리 보기 도구는 `PostToolUse`도) |
| `tools/git/guardPreview.mjs` | 미리 보기 자리 훅: `preview_start` 앞 확인, `preview_stop` 뒤 돌려주기 |
| `tools/git/setup.mjs` | git 설정 (`prepare`): 병합 드라이버 둘, `core.hooksPath=.githooks` |
| `.githooks/reference-transaction` | git 훅: `refs/heads/main`은 `GAMEBLOG_LAND=1`인 git만 바꾼다 |
| `.githooks/pre-push` | git 훅: 원격 `refs/heads/main`으로 가는 push는 `LANDING_AGENT=1`인 git만 한다 |
| `.claude/settings.json` | 가드를 `Bash`·`PowerShell`·`Edit`·`Write`·`MultiEdit`·`NotebookEdit`·`preview_start` 앞에, `preview_stop` 뒤에 건다 |
| `.claude/launch.json` | 고정 항목: `gameblog`(25173), `gameblog-dev-alt`(25174), `gameblog-production`(4173), `preview`(25180) |
| `tools/dev/slot.mjs` | 미리 보기 자리 실행기 |
| `tools/dev/namespace.mjs`, `src/lib/storage/namespace.ts` | 브라우저 저장소 이름 공간 (M13) |

상태는 git 밖, 모든 워크트리가 함께 보는 `<git 공용 폴더>/gameblog/`(원래 폴더의 `.git/gameblog/`)에 둔다.

```
lock                  랜딩 에이전트 잠금 { pid, branch, at }. 에이전트가 단계마다 at을 고친다. 죽은 pid·30분 안 움직인 잠금은 치운다
land-queue.json       랜딩 대기열 [{ branch, path, since, seen }]. 시간이 지나도 버리지 않는다
results/<브랜치>.json 랜딩 결과 { branch, status, message, merge, deploy, site, pages, screenshots, resolved, at }
landing/              배포된 사이트 스크린샷 <브랜치>-<병합 커밋>.png
site.json             배포된 사이트 주소 (gh api로 한 번 묻고 둔다)
tasks.json            진행 중인 작업 { <브랜치>: { path, startedAt } }
checks/<브랜치>.json  check 통과 기록 { head, main, files, plan, at }
preview/owner.json    미리 보기 자리 주인 { branch, worktree, at, seen }. seen은 받았거나 서버가 켜진 것을 마지막으로 본 때
preview-queue.json    미리 보기 번호표 [{ branch, since, seen }]. 15분 안 본 번호표는 버린다
overlay/<브랜치>/     세션별 로컬 기록 (<대상>.json)
conflicts.log         sync에서 부딪힌 파일 (M6: 모아 보고 나중에 드라이버를 정한다)
cleanup.log           따로 떨어진 정리의 결과
```

`<브랜치>`가 폴더·열쇠 이름일 때는 `/`를 `--`로 바꾼다 (`feature/desk-clock` → `feature--desk-clock`).

## 세션별 로컬 기록 (M7, M11)

원래 폴더에서 읽히는 버전 파일(지금은 `.claude/launch.json`, 앱의 `preview_start`가 읽는다)은 세션이 직접 고치지 않는다. **git 밖 브랜치 자리에 기록 → 실행기가 인자로 찾아 겹쳐 쓰기 → 버전에 남길 것만 병합 전에 반영**.

| 꼴 | 뜻 | 명령 | 병합 때 |
|---|---|---|---|
| `run` | 이 세션 실행에만 쓰는 인자·환경 변수 | `task:overlay -- launch --arg <값> --env <이름=값> [--clear]` (빈 값이면 그 이름을 뺀다) | 버린다 |
| `promote` | 모두가 쓸 `launch.json` 항목 (`{ name, … }` 더하기·바꾸기, `{ name, remove: true }` 빼기) | `task:overlay -- launch --promote '<JSON>'` → `task:overlay -- promote`가 **워크트리의** 파일에 반영 → 경로 골라 커밋 | 반영 안 한 것이 남으면 `check` 실패 |

`task:overlay`만 치면 기록을 보여 준다. 실행 때 값의 차례는 **명령 인자 > 환경 변수 > 브랜치 기록 > 버전 파일**이다. 포트는 자리 하나(25180)로 고정이라 `--port`·`--strictPort`는 받지 않는다. 같은 꼴의 파일이 더 생기면 `overlay.mjs`의 `TARGETS`에 더하고 그 파일을 읽는 실행기가 `effectiveRun`을 따르게 한다.

리소스 흐름과 같은 꼴이다: 시험 자리 ↔ 브랜치 기록, `assets:promote` ↔ `task:overlay -- promote`, 초안이 남으면 테스트가 막음 ↔ `check`가 막음, 목록 병합 드라이버 ↔ `launch.json` 병합 드라이버.

## 세션별 자료와 공용 자료

| 자료 | 자리 | 나누는 법 |
|---|---|---|
| 코드·문서·`tuning.json`·`contents.json`·`manifest.json`, `dist/` | 워크트리 | 브랜치 |
| 리소스 캐시 `.assets/<해시>`, `.assets/sources/`, 키 경로, git 설정 | 원래 폴더 하나 | 공용 (내용이 같으면 이름이 같다) |
| 리소스 시험 파일, 스크립트 리소스 중간 결과 (M12) | 원래 폴더 `.assets/local/@<브랜치>/`, `.assets/build/@<브랜치>/` | 브랜치 자리. 사람이 내보내는 공용 자리 `.assets/local/`은 그대로 ([analysis/assets.md](../assets.md)) |
| 브라우저 저장소 (M13) | 출처(`localhost:<포트>`)마다 | 작업 브랜치 개발 서버에서만 열쇠에 브랜치 이름 공간 |
| `node_modules` (M14) | 원래 폴더 하나에 정션 | `package-lock.json`이 `main`과 같을 때만 정션 |
| vite 의존성 캐시 (M14) | 각 뿌리 폴더 `.vite/` | `cacheDir: '.vite'` (git 무시) |
| 원래 폴더 25173 서버의 튜닝 저장 (M9) | - | `main`에서는 409로 거절. 작업 워크트리의 자리 서버에서 저장한다 ([analysis/tuningEditor.md](../tuningEditor.md)) |

**브라우저 저장소 이름 공간 (M13).** `tools/dev/namespace.mjs`가 개발 서버(`serve`, 테스트 아님)에서 `import.meta.env.VITE_GAMEBLOG_NAMESPACE`를 브랜치 이름(`GAMEBLOG_BRANCH`, 없으면 서버 뿌리의 브랜치. `main`이면 빈 문자열)으로 정한다. `src/lib/storage/namespace.ts`의 `storageKey('gameblog.<열쇠>')` → `gameblog.@<브랜치>.<열쇠>`, `databaseName('gameblog')` → `gameblog@<브랜치>`. 쓰는 곳: 플레이 기록 DB(`lib/save/backend.ts`), 메인 페이지 보기·넘긴 위치(`home/homePage.ts`, `cardListPage.ts`, `handheldPage.ts`), 편집기 너비·프리셋(`editor/index.ts`, `editor/tools.ts`). 배포본·원래 폴더 서버는 열쇠가 그대로다. 2048의 옛 최고 점수 열쇠(`gameblog.2048.best`)는 배포본에서 옮겨 오는 열쇠라 붙이지 않는다. 개발 서버의 튜닝 값은 브라우저가 아니라 `tuning.json`에 저장되므로, 새던 것은 기록·프리셋·편집기 너비·보기·넘긴 위치였다.

**의존성 (M14).** `start`가 정션을 걸고, `sync`가 브랜치의 `package-lock.json`이 `main`과 달라지면 정션을 떼고 "이 워크트리에서 `npm ci`"를 알린다 (같아지면 다시 건다). 의존성을 더하려면 먼저 정션을 떼고(`cmd /c rmdir node_modules`) 설치한다. 정션 위의 설치 명령은 가드가 막는다.

## 훅

**git `reference-transaction`** (`.githooks/`, sh, 줄 끝 LF): `prepared` 단계에서 `refs/heads/main`이 바뀌는데 `GAMEBLOG_LAND=1`이 없으면 거절한다. 손 커밋·병합·리셋·pull·`branch -f`가 원래 폴더에서도 `main`을 못 움직인다. fetch(`refs/remotes/`)와 작업 브랜치는 둔다. **실제로 강제하는 장치**다. 사람이 꼭 손으로 해야 하면 `GAMEBLOG_LAND=1`을 붙인다. `core.hooksPath`가 상대 경로라 각 워크트리는 자기 브랜치의 `.githooks/`를 쓴다 (이 훅이 없는 옛 브랜치 워크트리에는 훅이 없다).

**git `pre-push`** (`.githooks/`, sh, 줄 끝 LF): 원격 `refs/heads/main`으로 가는 push(`x:main`, `--all`, 지우기)는 `LANDING_AGENT=1`이 없으면 거절한다. `reference-transaction`은 로컬 `main`만 지키므로, 작업 워크트리에서 `git push origin HEAD:main`처럼 로컬 `main`을 거치지 않고 원격 `main`을 바꾸는 길을 여기서 막는다. 에이전트는 `GAMEBLOG_LAND=1`과 `LANDING_AGENT=1`을 함께 붙인다(`LAND_ENV`).

**Claude Code `PreToolUse`** (`guardTool.mjs`, 종료 코드 2와 이유):

| 도구 | 막는 것 |
|---|---|
| Bash·PowerShell | `git add -A`·`--all`·`.`·`:/`·`-u` |
| Bash·PowerShell | 원래 폴더에서 `git checkout`·`switch`·`restore`·`merge`·`rebase`·`reset`·`commit`·`pull`·`push`·`stash`(`list`·`show`는 둠)·`cherry-pick`·`revert` |
| Bash·PowerShell | `GAMEBLOG_LAND=`, `$env:GAMEBLOG_LAND`, `LANDING_AGENT=`, `$env:LANDING_AGENT` |
| Bash·PowerShell | 어디서든 원격 `main`으로 가는 `git push` (`HEAD:main`, `x:refs/heads/main`, `+main`, `:main`, `--all`, `--mirror`). 세션 환경 변수에 `LANDING_AGENT=1`이 있을 때만 둔다 (`task:enqueue`로 안내) |
| Bash·PowerShell | 정션이 걸린 워크트리에서 `npm`·`pnpm`·`yarn`의 `install`·`i`·`add`·`ci`·`uninstall`·`remove`·`update` 등 |
| Bash·PowerShell | 정션이 걸린 워크트리의 `git worktree remove` (원래 폴더의 `node_modules`가 지워진다. `task:drop`을 쓴다) |
| Edit·Write·MultiEdit·NotebookEdit | 원래 폴더 안의 파일 (`.assets/local/@<브랜치>/`만 예외) |
| Edit·Write·MultiEdit·NotebookEdit | 어느 워크트리에서든 `.claude/launch.json` (`task:overlay`를 쓴다) |
| `preview_start` (`name: "preview"`) | 이 세션이 받은 자리가 아닐 때 ([preview.md](preview.md)) |
| `preview_stop` 뒤 (`PostToolUse`) | 막지 않고, 이 세션이 받은 자리면 돌려준다 |

명령은 `&&`·`||`·`;`·`|`·줄바꿈으로 나누고, `cd`·`Set-Location`·`pushd`와 `git -C`로 폴더를 따라간다 (`/d/…`는 `D:/…`로). 문자열을 보고 고르는 방식이라 빠져나갈 수 있다. 실수를 일찍 알리는 장치이고 보장은 git 훅이 한다. 원래 폴더는 훅 입력의 `cwd`에서 `git rev-parse --git-common-dir`로 찾는다.

## 켜기와 옛 절차

- 원래 폴더에서 `node tools/git/setup.mjs`(또는 `npm install`의 `prepare`)를 돌리면 드라이버와 `core.hooksPath`가 들어간다. 설정은 `.git/config`라 워크트리도 함께 쓴다.
- 이 도구가 들어가기 전에 만든 워크트리는 `tasks.json`에 없다. 작업 목록이 없어도 `enqueue`·`drop`은 돈다 (`../GameBlog-wt/<주제>`로 찾는다).
- 랜딩 에이전트 전에 만든 워크트리에서 `task:land`를 치면 그 브랜치의 옛 도구가 돈다. 원래 폴더 `main`을 병합(`task:sync`)해 새 도구를 받은 뒤 `task:enqueue`를 쓴다.
- 가드(`.claude/settings.json`)는 원래 폴더의 `tools/git/guardTool.mjs`를 부르므로, 가드 변경은 `main`에 반영된 뒤부터 걸린다.

## 테스트

`gitflow` 프로젝트: `state.test.mjs`(이름 꼴, 잠금 다툼·죽은 pid·오래된 잠금, 번호표, 자리), `scope.test.mjs`(범위 사례), `overlay.test.mjs`(겹쳐 쓰기 차례, `promote`가 워크트리 파일만 고침), `mergeLaunch.test.mjs`(이름별 병합, git이 부르는 꼴), `guardTool.test.mjs`(막을 것·둘 것 사례 표), `hooks.test.mjs`(임시 저장소에서 두 훅), `task.test.mjs`(임시 저장소 + 맨 원격: start, check 범위·실패, sync 충돌, 원래 폴더 변경 겹침, 도구 밖 커밋 따라잡기, 미리 보기 자리, drop), `agent.test.mjs`(임시 저장소 + 맨 원격, 실행기·`gh`·Playwright는 가짜: 문서 색인에 같은 자리 덧붙이기로 부딪힌 두 브랜치를 자동으로 풀어 차례로 반영, 같은 코드 줄을 바꾼 두 브랜치는 뒤의 것을 되돌리고 양쪽 요약, 잠금을 쥔 에이전트가 있을 때 넣기만 하고 다음 에이전트가 비우기, check 실패면 push 안 함, 사이트 문제는 되돌리지 않고 기록, 직렬 테스트 인자, 배포·사이트 주소, 랜딩 기록 줄). 진짜 `gh`·Playwright 길은 2026-12-05에 배포된 사이트에 읽기만 해서 확인했다. `shared`: `tools/dev/slot.test.mjs`, `tools/dev/namespace.test.mjs`, `src/lib/storage/namespace.test.ts`, `tools/tuning/save.test.mjs`(main 거절).
