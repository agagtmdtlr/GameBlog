# 작업 흐름: 파일·상태·훅·테스트

병합 대기열 도구를 고칠 때 보는 파일, git 밖 상태 폴더, 세션별 로컬 기록, 세션별·공용 자료, 훅, 테스트.

- **기준:** main `e391414` (2026-12-11)

[workflow.md](../workflow.md)의 한 부분이다. 결정 번호는 그 문서에 있다.

## 파일

`tools/git/`: `task.mjs`(명령, `mergeAndPush`, 정리·치우기, 최근 배포, 클라우드에서 멈추기), `agent.mjs`(랜딩 에이전트), `state.mjs`(경로·잠금·번호표·작업 목록·기록·자리), `scope.mjs`(테스트 범위, `updated` 알림), `overlay.mjs`(세션별 로컬 기록), `runLog.mjs`(랜딩 기록, M25), `progress.mjs`(랜딩 진행·병목 보고, M27), `mergeLaunch.mjs`(`launch.json` 병합 드라이버, M10), `mergeDocs.mjs`·`mergeContents.mjs`(문서 덧붙이기·콘텐츠 목록 병합 드라이버, M29), `hotspots.mjs`(핫스팟 알림·충돌 순위, M29), `cleanup.mjs`(떨어진 정리), `guardTool.mjs`·`guardPreview.mjs`(가드), `setup.mjs`(git 설정). 그 밖: `.githooks/`, `.claude/settings.json`(가드 걸기), `.claude/launch.json`(고정 항목 `gameblog`·`gameblog-dev-alt`·`gameblog-production`·`preview`), `tools/dev/`(자리 실행기 `slot.mjs`, 이름 공간 `namespace.mjs`, 편집기 실행기들).

## 상태 폴더

상태는 git 밖, 모든 워크트리가 함께 보는 `<git 공용 폴더>/gameblog/`(원래 폴더의 `.git/gameblog/`)에 둔다. `<브랜치>`가 파일·폴더 이름일 때는 `/`를 `--`로 바꾼다 (`feature/desk-clock` → `feature--desk-clock`).

| 자리 | 담는 것 |
|---|---|
| `lock` | 랜딩 잠금 `{ pid, branch, at }`. 에이전트가 단계마다 고친다. 죽은 pid나 30분 안 움직인 잠금은 치운다 |
| `land-queue.json` | 랜딩 대기열 `[{ branch, path, wait, since, seen }]`. 시간이 지나도 버리지 않는다 |
| `results/<브랜치>.json` | 랜딩 결과 `{ branch, status, message, merge, resolved, retries, at }` (브랜치마다 덮어씀) |
| `land.log` | 랜딩 결과를 한 줄씩 쌓은 기록. 단계별 걸린 시간 `took` 포함 (실패·지연 분석용, M21·M23) |
| `progress/<브랜치>.json` | 진행 중인 랜딩의 지금 단계와 지난 단계 ("랜딩 진행", M27) |
| `runs/` | 끝났지만 아직 형상에 안 실린 랜딩 기록, 한 파일에 한 랜딩 ("랜딩 기록", M25) |
| `tasks.json` | 진행 중인 작업 `{ <브랜치>: { path, startedAt } }` |
| `checks/<브랜치>.json` | check 통과 기록 `{ head, main, files, plan, at }` |
| `preview/owner.json`, `preview-queue.json` | 미리 보기 자리 주인 `{ branch, worktree, at, seen }`, 순번 (15분 안 본 것은 버림) |
| `overlay/<브랜치>/<대상>.json` | 세션별 로컬 기록 |
| `conflicts.log` | `sync`에서 부딪힌 파일 (M6) |
| `cleanup.log` | 떨어진 정리와 치우기의 결과 |

옛 도구가 남긴 `landing/`(배포 사이트 스크린샷)과 `site.json`은 지금 코드가 쓰지 않아 지워도 된다. 옛 `queue.json`도 그렇다 (정리 `cleanupTask`는 `land-queue.json`의 번호표를 지운다).

## 랜딩 기록

랜딩 시스템을 최적화할 자료로, 랜딩 한 번마다 단계별 기록 한 줄을 **형상(git)에** 쌓는다 (M25, `tools/git/runLog.mjs`).

- 자리: `logs/landing/<YYYY-MM>.jsonl` (끝난 시각의 UTC 달). 줄 끝 LF (`.gitattributes`).
- 싣는 법: 끝난 기록은 `.git/gameblog/runs/`에 두고, 다음 랜딩이 병합 커밋을 지을 때 그 트리에 덧붙인다(`treeWithRuns`, 임시 색인). 따로 커밋하지 않는다. push가 되면 실은 파일을 지운다. 그래서 자기 랜딩의 기록은 다음 랜딩 커밋에 실린다 (push 시간까지 다 잰 뒤라서). 편집기 반영(M22)과 클라우드 PR은 기록하지 않는다.
- 남기는 것: 반영(`landed`)과 실패(`conflict`·`check-failed`·`blocked`·`error`) 모두. 미리 check에서 실패해 줄에 서지 않은 것도 남긴다(`queued: null`, `steps: []`).
- 테스트 범위·check 이어 쓰기에서 이 파일은 `log` 자리라 어디에도 닿지 않는다 (`areaOf`). 코드는 읽지 않는다.

한 줄의 칸 (`v: 1`):

| 칸 | 뜻 |
|---|---|
| `id`, `branch`, `status`, `retries`, `message` | 랜딩 하나, 결과, main이 움직여 다시 한 횟수, 메시지 첫 줄 |
| `queued`, `started`, `ended`, `waitMs`, `totalMs` | 줄에 선 때, 에이전트가 집은 때, 끝난 때 (ISO), 줄 대기와 처리 시간 (ms) |
| `merge` | 반영한 병합 커밋 |
| `precheck` | 미리 check: `mode`(`ran`·`reused`·`skipped`·`off`), `reason`(`conflict`·`queued`), `plan`, `ms`, `tests`, `build`, `failed` |
| `steps[]` | 에이전트 단계 차례대로: `step`(`fetch`·`sync`·`rebase`·`check`·`merge`·`push`), `attempt`, `ms`, 단계별 자세히 |
| `files`, `resolved` | 충돌 파일, 자동으로 푼 문서 |

단계별 자세히: `sync`의 `ok`(원래 폴더 main을 맞췄는지), `rebase`의 `base`·`conflict`·`resolved`, `check`의 `mode`(`ran`·`reused`·`carried`)·`plan`·`tests`·`build`·`failed`, `merge`의 `moved`(main이 움직여 다시 함), `push`의 `runs`(함께 실은 기록 수).

## 랜딩 진행

진행 중인 랜딩이 어느 단계에 있고 평소보다 늦은지·멈췄는지 보는 자리 (M27, `tools/git/progress.mjs`).

- **적는 쪽** (`progressTracker`): `enqueue`한 세션이 미리 check(`precheck`: `sync`→`tests`→`build`)와 대기(`queue`: `wait`)를, 에이전트가 이어받아 `agent`: `fetch`→`sync`→`rebase`→`check`→`merge`→`push`를 적는다. 단계를 바꿀 때 앞 단계를 `history`에 닫는다. 에이전트의 check는 `detail`에 지금 도는 명령(`tests: npm run test:only home`)을 적는다 (`checkTask`의 `onStep`). 결과를 쓰면, 미리 check가 실패하면, 정리(`cleanupTask`) 때 지운다. 이미 줄에 선 브랜치를 다시 넣을 때는 에이전트가 적는 중일 수 있어 건드리지 않는다.
- **꼴:** `{ branch, pid, phase, step, detail, since, began, history: [{ phase, step, ms }] }`.
- **평소 시간** (`stepStats`): 형상의 랜딩 기록(origin/main의 `logs/landing/`과 아직 안 실린 `runs/`)에서 `단계:세부`마다 건수·중앙값·p90·최대. 미리 check의 `sync`는 `ms - tests - build`다.
- **경고** (`progressReport`): 늦음은 3건 넘게 모였으면 p90의 두 배와 p90+30초 중 큰 것을 넘을 때, 아니면 10분. 멈춤은 `precheck`·`agent`인데 적던 pid가 죽었을 때. 대기열에 없는데 `queue`라 적힌 기록은 10초가 지나면 남은 것으로 보고 `status`가 지운다 (번호표 받기 직전에 적으므로).
- **보는 곳:** `task:status`의 "랜딩 진행"·"랜딩 경고", `task:watch`(2초마다 새로 그림), `task:report [-- --last N]`(단계별 건수·중앙값·p90·최대·몫, 세션 시간의 병목, 잠금 안 병목, 오래 걸린 건).

## 핫스팟과 병합 드라이버

여러 세션이 함께 고쳐 자주 부딪히는 곳을 다루는 장치 (M29, 규칙은 [rules.md](../../rules.md) "병렬 작업").

- **병합 드라이버** (`.gitattributes`, 설정은 `setup.mjs`가 넣는다): git 병합이라 로컬 `task:sync`, 랜딩 에이전트의 rebase, CI의 병합에서 같게 돈다.
  - `*.md merge=docs-append` (`mergeDocs.mjs`): `git merge-file --diff3`로 합쳐 충돌 덩이마다 공통 조상 쪽이 비었으면(`additionsOnly`, 덧붙이기끼리) `--union`으로 이쪽 다음 저쪽을 둘 다 살린다. 그 밖은 diff3 표시를 남기고 충돌. 랜딩 에이전트의 `resolveMarkdown`(M17)과 같은 판정이다.
  - `contents.json merge=home-contents` (`mergeContents.mjs`): 항목을 `open.content`(없으면 `title`)별·칸별로 3방향 병합. 같은 항목의 `updated`를 양쪽이 고쳤으면 늦은 시각. 다른 칸을 서로 다르게 바꿨을 때만 충돌(이쪽 값). 저장소의 꼴(항목마다 칸 한 줄, 칸 안 객체는 한 줄)로 다시 쓴다 (`formatContents`).
- **핫스팟 알림** (`hotspots.mjs`의 `HOTSPOTS`, check가 부른다): 이 브랜치가 고친 핫스팟마다 쓰는 법, 덧붙이기만 해야 할 문서에서 지우거나 고친 줄(`diff --numstat base...HEAD`), 같은 핫스팟을 고치는 진행 중 브랜치(작업 목록의 브랜치를 `base...브랜치`로 본다)를 알린다. 막지 않는다.
- **충돌 순위** (`conflictRanking`): `conflicts.log`의 sync 충돌과 랜딩 기록의 `files`를 모아 `task:report` 끝에 보여 준다. 핫스팟 목록을 고칠 때 이것을 본다.
- **가드** (`guardTool.mjs`): 로컬 세션의 `git worktree add`·`move`·`remove`, 워크트리 폴더나 `-wt` 폴더를 통째로 지우는 `rm -r`·`Remove-Item -Recurse`·`rmdir`(`cmd /c` 안도 본다), `gh pr merge`를 막는다. 안의 파일·폴더를 지우는 것(`rm -rf dist`)은 둔다.

## 세션별 로컬 기록

원래 폴더에서 읽히는 버전 파일(지금은 `.claude/launch.json`, 앱의 `preview_start`가 읽는다)은 세션이 직접 고치지 않는다 (M7). **git 밖 브랜치 자리에 기록 → 실행기가 겹쳐 쓰기 → 버전에 남길 것만 병합 전에 반영** (M11).

| 꼴 | 뜻 | 명령 | 병합 때 |
|---|---|---|---|
| `run` | 이 세션 실행에만 쓰는 인자·환경 변수 | `task:overlay -- launch --arg <값> --env <이름=값> [--clear]` (빈 값이면 그 이름을 뺀다) | 정리 때 버린다 |
| `promote` | 모두가 쓸 `launch.json` 항목 (`{ name, … }` 더하기·바꾸기, `{ name, remove: true }` 빼기) | `task:overlay -- launch --promote '<JSON>'` → `task:overlay -- promote`가 **워크트리의** 파일에 반영 → 경로 골라 커밋 | 남으면 `check` 실패 |

- `task:overlay`만 치면 기록을 보여 준다. 실행 때 값의 차례는 **명령 인자 > 환경 변수 > 브랜치 기록 > 버전 파일**. 포트는 고정이라 `--port`·`--strictPort`는 받지 않는다.
- 같은 꼴의 파일이 더 생기면 `overlay.mjs`의 `TARGETS`에 더하고, 그 파일을 읽는 실행기가 `effectiveRun`을 따르게 한다.
- 리소스 흐름과 같은 꼴이다: 시험 자리 ↔ 브랜치 기록, `assets:promote` ↔ `task:overlay -- promote`, 목록 병합 드라이버 ↔ `launch.json` 병합 드라이버.

## 세션별 자료와 공용 자료

| 자료 | 자리 | 나누는 법 |
|---|---|---|
| 코드·문서·`tuning.json`·`layout.json`·`contents.json`·`manifest.json`, `dist/` | 워크트리 | 브랜치 |
| 리소스 캐시 `.assets/<해시>`, `.assets/sources/`, 키 경로, git 설정 | 원래 폴더 하나 | 공용 (내용이 같으면 이름이 같다) |
| 리소스 시험 파일, 스크립트 리소스 중간 결과 (M12) | 원래 폴더 `.assets/local/@<브랜치>/`, `.assets/build/@<브랜치>/` | 브랜치 자리 ([../../tools/assets.md](../../tools/assets.md)) |
| 브라우저 저장소 (M13) | 출처(`localhost:<포트>`)마다 | 작업 브랜치 개발 서버에서만 열쇠에 브랜치 이름 공간 |
| `node_modules`, vite 캐시 (M14) | 원래 폴더 하나에 정션, 캐시는 각 뿌리 `.vite/` | 정션은 `package-lock.json`이 main과 같을 때만 |

**브라우저 저장소 이름 공간 (M13).** `tools/dev/namespace.mjs`가 개발 서버(테스트 아님)에서 `VITE_GAMEBLOG_NAMESPACE`를 브랜치 이름(`GAMEBLOG_BRANCH`, 없으면 서버 뿌리의 브랜치, main이면 빈 문자열)으로 정한다. `src/lib/storage/namespace.ts`가 `storageKey('gameblog.<열쇠>')` → `gameblog.@<브랜치>.<열쇠>`, `databaseName('gameblog')` → `gameblog@<브랜치>`로 바꾼다. 브라우저 저장소에 새 열쇠를 둘 때는 이 둘을 거친다. 배포본과 원래 폴더 서버는 열쇠가 그대로다.

**의존성 (M14).** `start`가 정션을 걸고, `sync`는 브랜치의 `package-lock.json`이 main과 달라지면 정션을 떼고 "이 워크트리에서 `npm ci`"를 알린다 (같아지면 다시 건다). 의존성을 더하려면 먼저 정션을 떼고(`cmd /c rmdir node_modules`) 설치한다.

## 훅

git 훅(`.githooks/`, sh, 줄 끝 LF)이 **실제로 강제하는 장치**다. 에이전트는 두 변수를 함께 붙인다 (`LAND_ENV`). `core.hooksPath`가 상대 경로라 워크트리마다 자기 브랜치의 `.githooks/`를 쓴다.

| 훅 | 막는 것 |
|---|---|
| `reference-transaction` | `GAMEBLOG_LAND=1` 없이 `refs/heads/main`을 바꾸는 것 (커밋·병합·리셋·`branch -f`). fetch와 작업 브랜치, 받아 온 `origin/main`으로 빨리 감기(`git pull`, M23)는 둔다. git은 이 훅보다 먼저 작업 파일·색인을 바꾸므로, 막는 빨리 감기는 반쪽 상태를 남긴다 |
| `pre-push` | `LANDING_AGENT=1` 없이 원격 `refs/heads/main`으로 가는 push (`x:main`, `--all`, 지우기). 로컬 main을 거치지 않는 `git push origin HEAD:main`을 여기서 막는다 |

**Claude Code 가드** (`guardTool.mjs`, 막을 때 종료 코드 2와 이유):

| 도구 | 막는 것 |
|---|---|
| Bash·PowerShell | `git add -A`·`--all`·`.`·`:/`·`-u` |
| Bash·PowerShell | 원래 폴더에서 `git checkout`·`switch`·`restore`·`merge`·`rebase`·`reset`·`commit`·`pull`·`push`·`stash`(`list`·`show`는 둠)·`cherry-pick`·`revert` |
| Bash·PowerShell | `GAMEBLOG_LAND=`, `$env:GAMEBLOG_LAND`, `LANDING_AGENT=`, `$env:LANDING_AGENT` |
| Bash·PowerShell | 어디서든 원격 main으로 가는 `git push` (`HEAD:main`, `x:refs/heads/main`, `+main`, `:main`, `--all`, `--mirror`). 세션 환경에 `LANDING_AGENT=1`이 있을 때만 둔다 |
| Bash·PowerShell | 정션이 걸린 워크트리에서 `npm`·`pnpm`·`yarn`의 `install`·`i`·`add`·`ci`·`uninstall`·`remove`·`update` 등 |
| Bash·PowerShell | 정션이 걸린 워크트리의 `git worktree remove` (원래 폴더 `node_modules`가 지워진다. `task:drop`을 쓴다) |
| Edit·Write·MultiEdit·NotebookEdit | 원래 폴더 안의 파일 (`.assets/local/@<브랜치>/`만 예외) |
| Edit·Write·MultiEdit·NotebookEdit | 어느 워크트리에서든 `.claude/launch.json` (`task:overlay`를 쓴다) |
| `preview_start` (`name: "preview"`) | 이 세션이 받은 자리가 아닐 때 ([preview.md](preview.md)) |
| `preview_stop` 뒤 | 막지 않고, 이 세션이 받은 자리면 돌려준다 |

- 명령을 `&&`·`||`·`;`·`|`·줄바꿈으로 나누고 `cd`·`Set-Location`·`pushd`·`git -C`로 폴더를 따라가는 문자열 검사라 빠져나갈 수 있다. 실수를 일찍 알리는 장치이고 보장은 git 훅이 한다.
- 클라우드 세션에서는 원래 폴더·`launch.json`·미리 보기 자리 규칙을 두지 않는다 ([../cloud.md](../cloud.md)).
- 가드는 원래 폴더의 `tools/git/guardTool.mjs`를 부른다 (`$CLAUDE_PROJECT_DIR`). 가드 변경은 main에 반영된 뒤부터 걸린다.

## 켜기

- 원래 폴더에서 `node tools/git/setup.mjs`(또는 `npm install`·`npm ci`의 `prepare`)를 돌리면 병합 드라이버와 `core.hooksPath`가 들어간다. 설정은 `.git/config`라 워크트리도 함께 쓴다. 여러 번 돌려도 같다.
- `.gitattributes`가 `assets/manifest.json`·`.claude/launch.json`에 드라이버를 걸고, `.githooks/*`를 LF로 둔다 (CRLF면 sh가 읽지 못한다).
- 작업 목록(`tasks.json`)에 없는 워크트리도 `enqueue`·`drop`은 돈다 (`../GameBlog-wt/<주제>`로 찾는다).

## 테스트

`gitflow` 프로젝트(`tools/git/**/*.test.mjs`, 시간 한도 60초)가 모듈마다 있다. `task`·`agent`·`hooks`는 임시 저장소와 맨 원격으로 실제 git을 돌린다 (start, check, sync 충돌, 자리, drop, 치우기, 문서 충돌 자동 풀기, 코드 충돌 되돌리기, check 재사용, 잠금 넘기기, 랜딩 진행 기록). `guardTool` 테스트는 막을 것·둘 것 사례 표와 클라우드 세션을 본다. `shared`에 드는 것: `tools/dev/*.test.mjs`, `src/lib/storage/namespace.test.ts`, `tools/tuning/save.test.mjs`·`publish.test.mjs`(값 파일 반영).

**걸리는 시간 (2026-12-12 잼):** git 프로세스 하나가 Windows에서 85~100ms이고 테스트 하나가 150~200개를 띄워, `agent.test.mjs` 약 3분, `task.test.mjs` 약 1분 40초, gitflow 전체 약 3분(파일끼리 병렬)이다. 다른 세션의 랜딩이 테스트를 돌리는 동안은 더 늘어난다. 고치는 동안에는 바꾼 테스트만 `npx vitest run tools/git/<파일> -t "<이름 일부>"`(20~35초)로 돌리고, 전체는 커밋 전에 한 번, 2분을 넘을 수 있으니 백그라운드로 돌린다. 2026-12-12에 전체를 고칠 때마다 되풀이해 한 단계가 15분 걸렸다.
