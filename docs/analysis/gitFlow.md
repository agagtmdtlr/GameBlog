# 브랜치·병합 대기열 분석

> 기준 커밋: `c9e1e3c` + `feature/merge-queue` + `feature/landing-agent`
> 규칙: CLAUDE.md "작업 흐름", [rules/assets.md](../rules/assets.md)
> 결정 M1~M18은 맨 아래 "결정"에 있고, 이 문서에서 번호로 부른다.

여러 세션이 같은 저장소에서 동시에 일한다. `main`에서 직접 작업하지 않고 (2026-11-21 사용자 결정), 브랜치 만들기·병합·푸시·정리는 이 도구가 차례대로 한다 (2026-12-02 사용자 요청). 세션마다 브랜치·워크트리로 나뉘고, `main` 반영은 **랜딩 에이전트**(`npm run task:enqueue`)가 잠금 안에서 하나씩 한다: rebase → check → 병합·push → 배포 확인 → 사이트 스크린샷 → 랜딩 기록 (2026-12-05 사용자 요청). 세션은 브랜치를 대기열에 넣기만 하고 main에 push하지 않는다. 훅은 그 길 밖으로 나가는 것을 막는다. 상주 프로세스는 없다 (M1).

## 쓰는 법 (세션)

```
npm run task:start -- feature/<주제>     원래 폴더에서. ../GameBlog-wt/<주제>에 워크트리·브랜치·node_modules 정션
npm run task:preview                     화면을 볼 때 자리 받기. preview_start {name: "preview"}. 남이 쓰면 기다림(종료 코드 75)
npm run task:preview -- --release       자리 돌려주기. preview_stop 하면 훅이 대신 한다
npm run task:overlay -- launch --arg …   이 세션의 미리 보기 실행 설정 (원래 폴더 파일을 고치지 않는다)
… 워크트리에서 고치고 경로를 골라 커밋 …
npm run task:check                       (골라서) 백그라운드로. sync → 바뀐 곳 테스트 → build → 통과 기록. 반영 전 미리 보기용
npm run task:enqueue                     백그라운드로. 랜딩 대기열에 넣고 결과까지 기다린다 (아래 "랜딩 에이전트")
npm run task:enqueue -- --no-wait        넣기만 한다 (다른 에이전트가 돌고 있으면 바로 끝남, 종료 코드 75)
npm run task:status                      진행 중인 작업, 랜딩 대기열·에이전트·최근 결과, 자리, 남은 폴더
npm run task:drop -- [브랜치] [--force]  작업 버리기
```

`task:land`는 `task:enqueue`의 옛 이름이다. 명령은 모두 워크트리 안에서 돌린다 (`start`·`status`·`drop`은 원래 폴더에서도 된다). 마무리(커밋 확인 → 시각 변경 확인 → `enqueue` → 보고)는 프로젝트 스킬 `/land`(`.claude/skills/land/SKILL.md`)로 묶어 두었다. 스킬은 이 도구만 부르고 `git merge`·`push`를 손으로 하지 않는다. 미리 보기 최신화, `contents.json`의 `updated`, 리소스 확정 규칙은 CLAUDE.md "콘텐츠·리소스"이며, 확정 안 한 리소스는 `check`가 막고 `updated`를 빠뜨린 콘텐츠는 `check`가 알린다.

## 파일

| 파일 | 역할 |
|---|---|
| `tools/git/task.mjs` | 명령 (`start`, `sync`, `check`, `enqueue`(=`land`), `preview`, `overlay`, `status`, `drop`), 병합·push(`mergeAndPush`), 정리 |
| `tools/git/agent.mjs` | 랜딩 에이전트: 대기열 넣기·비우기(`enqueueTask`), rebase와 `.md` 덧붙이기 충돌 풀기, 배포 기다리기(`gh`), 사이트 스크린샷(Playwright), 랜딩 기록 |
| `docs/landing-log.md` | 랜딩 기록 (반영마다 한 줄, 에이전트가 `[skip ci]` 커밋으로 덧붙인다) |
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

## 명령

**start**: `git fetch origin` → 잠금을 잠깐 잡고 원래 폴더 `main`을 `origin/main`으로 빨리 감기 (푸시 안 한 커밋이 있거나 갈라졌으면 멈춤) → `git worktree add <-wt>/<주제> -b <브랜치> main` → `node_modules` 정션 → 작업 목록에 등록.

**sync**: 커밋 안 한 변경이 있으면 멈춤 → fetch → 최신 `main`(원래 폴더가 뒤처졌으면 `origin/main`)을 브랜치로 병합. 부딪히면 그대로 두고 파일을 알리며 `conflicts.log`에 적는다 (세션이 풀고 커밋한 뒤 다시). 그다음 정션 맞추기(M14), 진행 중인 다른 브랜치와 `merge-tree`로 미리 합쳐 부딪힐 파일을 알린다 (막지 않는다).

**check**: 랜딩 에이전트가 rebase 바로 뒤에 돌린다. 세션이 미리 돌려 볼 수도 있다. `sync` → 바뀐 파일(`main..HEAD`)로 범위 계산 → 반영 안 한 `promote`가 있으면 실패 (M11) → 이 브랜치 리소스 자리에 확정 안 한 파일이 있으면 실패 (사용자가 남기기로 하면 `--allow-local`) → 테스트 → `npm run build` → 바뀐 게임·콘텐츠 폴더인데 `src/home/contents.json`의 그 `updated`가 그대로면 알림 (막지 않는다. 보이는 모습·놀이가 바뀌었는지는 세션이 판단, id는 폴더 `index.ts`의 `id`) → 통과 기록.

테스트는 바뀐 곳만 돌린다 (2026-11-28 사용자 결정, 게임·콘텐츠는 서로 독립이다). 손으로 돌릴 때도 같은 표를 따른다. 이름 목록은 `npm run test:only`가 보여 주고, `test:only`는 저장소 검사(`layers`, `repo`)도 늘 함께 돌린다.

| 바뀐 곳 | 테스트 |
|---|---|
| 게임·콘텐츠 폴더 하나 (+문서) | `test:only <이름>` |
| 함께 쓰는 코드, 폴더 밖 파일, 문서만 | `test:only shared` |
| `tools/git/` (+함께 쓰는 코드·문서) | `test:only gitflow shared` |
| 여러 폴더, 테스트 설정(`vite.config.ts`, `tools/test/`, `package(-lock).json`, `tsconfig*.json`) | `npm test` |

`gitflow` 프로젝트(`tools/git/**/*.test.mjs`)는 임시 저장소에서 git을 많이 돌려 느리다(이 PC에서 2분 남짓, git 한 번에 0.2초). 그래서 `shared`에서 빼서 따로 둔다. 랜딩 에이전트는 `check`를 `serial`로 불러 테스트 뒤에 `-- --no-file-parallelism`을 붙인다 (`test:only`는 `--`로 시작하는 인자를 vitest에 넘긴다). 병렬 부하에서 git을 띄우는 테스트가 시간 초과되던 것을 피한다 (M16).

**enqueue**: 아래 "랜딩 에이전트".

**정리** (`enqueue`의 결과가 반영됨일 때·`drop`): 자기 미리 보기 자리의 포트가 열려 있으면 미룬다 ("`preview_stop` 뒤 다시"). 아니면 자리 돌려주기 → 세션별 기록·통과 기록·번호표 지우기 → 리소스 브랜치 자리에서 병합된 파일 지우기(남은 것은 알림) → **정션을 먼저 떼기** → 작업 목록에서 빼기 → `git worktree remove`, `git branch -d`(`drop --force`는 `-D`). Windows는 프로세스의 작업 폴더를 지우지 못하므로, 명령이 그 워크트리 안에서 돌면 `cleanup.mjs`를 따로 띄워 명령이 끝난 뒤 지운다 (최대 60초, `cleanup.log`). 정리가 실패해도 반영은 되돌리지 않는다.

**status**: 작업마다 상태(`check 전`·`check 통과`·`check 뒤 커밋 있음`·`폴더 없음`), 랜딩 대기열, 에이전트(잠금 주인과 지금 단계), 최근 랜딩 결과 5개, 자리(켜짐·주인 없음), git에 없는 `-wt` 아래 폴더, 작업 없는 세션별 기록.

## 랜딩 에이전트 (M15~M18)

`npm run task:enqueue`(`tools/git/agent.mjs`의 `enqueueTask`)가 이 워크트리의 브랜치를 랜딩 대기열(`land-queue.json`)에 넣는다. 커밋 안 한 변경이 있거나 `main`과 다른 것이 없으면 거절한다. 그다음:

- 잠금(`lock`)이 비었으면 이 명령이 **에이전트가 되어 대기열을 끝까지 비운다** (자기 것만이 아니라 앞뒤의 다른 브랜치도). 상주 프로세스가 아니다 (M1, M15).
- 다른 명령이 에이전트이면 자기 결과(`results/<브랜치>.json`)가 나올 때까지 5초마다 본다. 그 에이전트가 죽으면 잠금이 풀리고(죽은 pid는 바로, 아니면 30분 안 움직이면) 기다리던 명령이 이어받는다. `--no-wait`이면 넣기만 하고 75로 끝난다.
- 결과가 반영됨이면 자기 워크트리를 정리한다. 다른 세션의 워크트리는 에이전트가 지우지 않는다 (그 세션 프로세스가 폴더를 쥐고 있을 수 있다). 그 세션이 결과를 보거나 `enqueue`를 다시 치면 정리된다.
- 종료 코드: 반영됨 0, 반영 안 함(`conflict`·`check-failed`·`blocked`) 1, 아직 대기 75.

에이전트는 잠금 안에서 브랜치 하나씩, 단계마다 잠금의 `at`과 지금 단계를 고쳐 쓴다:

1. **따라잡기:** fetch, 원래 폴더 `main` 빨리 감기. 이미 `main`에 든 브랜치면 `already`.
2. **rebase:** 그 브랜치의 **워크트리에서** `git rebase --empty=drop main` (M17). 세션은 넣은 뒤 그 워크트리를 고치지 않는다.
   - 부딪힌 파일이 모두 `.md`이고, 충돌 덩이마다 공통 조상 쪽이 비었으면(양쪽이 같은 자리에 줄을 덧붙이기만 함) `git merge-file --union`으로 **main 쪽 다음 브랜치 쪽** 차례로 둘 다 살려 풀고 이어 간다. 문서 색인 표에 두 세션이 행을 더한 경우다.
   - 그 밖의 충돌이면 `rebase --abort`로 브랜치를 그대로 돌려 두고, 파일마다 양쪽(공통 조상부터 main 쪽·브랜치 쪽)에서 그 파일을 바꾼 커밋 요약을 결과에 남긴다 (`conflict`). 세션이 `task:sync`로 풀고 다시 넣는다.
3. **check:** `checkTask({ serial: true })`. 실패하면 `check-failed`, push하지 않는다.
4. **병합·push:** `mergeAndPush`. check 기록이 지금 `HEAD`·`main`의 것인지 보고, `merge-tree`로 충돌 확인, 원래 폴더의 커밋 안 한 변경이 이 병합과 겹치면 멈춤(M3), `git merge --no-ff`(M2), `git push origin main`. 푸시가 거절되면 `reset --keep`으로 되돌린다. 단계마다 종료 코드를 보고 다음으로 간다 (테스트와 push를 한 줄로 잇지 않는다).
5. **배포:** `gh run list --workflow deploy.yml --commit <병합 커밋>`으로 워크플로를 찾아(최대 3분) `gh run watch --exit-status`, 결론을 `gh run view`로 읽는다. `gh`가 없으면 `skipped`.
6. **사이트:** 배포가 `success`면 Playwright(Chromium, 화면 없이, WebGL은 SwiftShader)로 배포된 주소를 1280×800으로 열고 5초 기다려 스크린샷을 `.git/gameblog/landing/`에 찍는다 (M18). 사이트 주소는 `GAMEBLOG_SITE_URL` → `site.json` → `gh api repos/{owner}/{repo}/pages`. 캐시를 피하려고 `landing=<커밋>`을 붙인다. 열어 볼 주소(최대 3개)의 차례:
   - 워크트리의 `.landing.json` (`{ "pages": ["?game=chess", ""] }`, git 무시)
   - 커밋 메시지의 `Landing-Page: ?scene=planet` 줄
   - 바뀐 게임 폴더 `?game=<id>`, 씬 폴더 `?scene=<id>` (id는 `index.ts`의 `id`)
   - 메인 페이지 (`''`)

   문제로 보는 것: 열리지 않음, HTTP 400 이상, 페이지 예외(`pageerror`), 한 가지 색뿐인 화면(64×64로 줄여 색 범위가 8 미만). 콘솔 오류는 경고로만 둔다. **문제가 보여도 main을 되돌리지 않고 결과·기록·명령 출력으로 알린다** (2026-12-05 사용자 결정: 스크린샷으로 "변경이 보이는지"를 기계가 판단하면 잘못 되돌리기 쉽다).
7. **랜딩 기록:** 원래 폴더의 `docs/landing-log.md`에 `| 시각 | 브랜치 | 커밋 | 배포(CI) | 사이트 | 스크린샷 |` 한 줄을 덧붙여 `Log landing of <브랜치> [skip ci]`로 커밋·push한다 (그 파일만 커밋한다. `[skip ci]`라 배포를 다시 돌리지 않는다). 원래 폴더에서 그 파일이 고쳐져 있거나 push가 거절되면 되돌리고 알리기만 한다.

결과 `status`: `landed`, `already`, `conflict`, `check-failed`, `blocked`(워크트리 없음·커밋 안 한 변경·원래 폴더 문제 등 `TaskError`), `error`(예상 못 한 예외).

**Playwright**: 개발 의존성 `playwright`와 Chromium(`npx playwright install chromium`, 사용자 폴더의 `ms-playwright/`)이 원래 폴더에 있어야 한다. 없으면 사이트 확인은 "확인 못 함"으로 기록한다. CI(`npm ci`)는 브라우저를 받지 않는다.

## 세션별 로컬 기록 (M7, M11)

원래 폴더에서 읽히는 버전 파일(지금은 `.claude/launch.json`, 앱의 `preview_start`가 읽는다)은 세션이 직접 고치지 않는다. **git 밖 브랜치 자리에 기록 → 실행기가 인자로 찾아 겹쳐 쓰기 → 버전에 남길 것만 병합 전에 반영**.

| 꼴 | 뜻 | 명령 | 병합 때 |
|---|---|---|---|
| `run` | 이 세션 실행에만 쓰는 인자·환경 변수 | `task:overlay -- launch --arg <값> --env <이름=값> [--clear]` (빈 값이면 그 이름을 뺀다) | 버린다 |
| `promote` | 모두가 쓸 `launch.json` 항목 (`{ name, … }` 더하기·바꾸기, `{ name, remove: true }` 빼기) | `task:overlay -- launch --promote '<JSON>'` → `task:overlay -- promote`가 **워크트리의** 파일에 반영 → 경로 골라 커밋 | 반영 안 한 것이 남으면 `check` 실패 |

`task:overlay`만 치면 기록을 보여 준다. 실행 때 값의 차례는 **명령 인자 > 환경 변수 > 브랜치 기록 > 버전 파일**이다. 포트는 자리 하나(25180)로 고정이라 `--port`·`--strictPort`는 받지 않는다. 같은 꼴의 파일이 더 생기면 `overlay.mjs`의 `TARGETS`에 더하고 그 파일을 읽는 실행기가 `effectiveRun`을 따르게 한다.

리소스 흐름과 같은 꼴이다: 시험 자리 ↔ 브랜치 기록, `assets:promote` ↔ `task:overlay -- promote`, 초안이 남으면 테스트가 막음 ↔ `check`가 막음, 목록 병합 드라이버 ↔ `launch.json` 병합 드라이버.

## 미리 보기 자리 (M7, M8)

**자리는 하나, 포트도 하나(25180)다. 다른 브랜치가 쓰고 있으면 기다린다** (2026-12-04 사용자 결정. 그 전에는 세션마다 자리 `wt-1`~`wt-6`, 5181~5186을 작업이 끝날 때까지 쥐었다).

- **받기:** `task:preview`가 `preview.lock`을 잠깐 잡고 `preview/owner.json`을 본다. 비었거나, 이미 내 자리거나, 넘겨받을 수 있으면 받는다. 아니면 미리 보기 번호표(`preview-queue.json`)를 받고 "N번째"를 알린 뒤 종료 코드 75로 끝난다. 조금 뒤 다시 친다 (15분 안 다시 오지 않은 번호표는 버린다). 자리가 나면 번호표 맨 앞 브랜치가 받는다.
- **넘겨받기:** 주인 워크트리가 디스크에 없거나, 주인 서버가 꺼진 채 10분(`PREVIEW_IDLE_MS`)이 지났으면 기다리던 다음 브랜치가 받는다. "꺼진 지 얼마"는 주인 기록의 `seen`(받은 때, 실행기가 서버를 띄운 때, 누군가 `task:preview` 때 서버가 켜진 것을 본 때)으로 잰다.
- **켜짐 확인:** 서버가 떠 있는지는 `task.mjs`의 `portInUse`가 `127.0.0.1`과 `::1`에 차례로 붙어 본다. vite는 `localhost`를 ::1(IPv6)로만 열 수 있어, IPv4만 보면 켜진 서버를 꺼진 것으로 보고 자리를 넘겨주거나 돌려주기를 허락한다 (2026-12-08 고침, `portInUse.test.mjs`).
- **쥐는 동안:** 확인하는 동안만이다. 끝나면 `preview_stop` 한다. `PostToolUse` 훅이 이 세션이 받은 자리면 `--release`와 같이 돌려준다 (손으로는 `task:preview -- --release`, 서버가 켜져 있으면 거절). `land`·`drop`도 돌려주고 번호표를 버린다 (서버가 켜져 있으면 정리를 미룬다).
- **실행:** `preview` 항목은 원래 폴더에서 `node tools/dev/slot.mjs`를 부른다. 실행기는 자리 주인 → 그 브랜치 기록을 따라가, **그 워크트리를 작업 폴더로** 그 워크트리의 `node_modules/vite/bin/vite.js`를 `<기록 인자> <명령 인자> --port 25180 --strictPort`로 띄운다. 환경 변수는 `{ 기록, 지금 환경, GAMEBLOG_BRANCH: <브랜치> }`. 그래서 워크트리의 설정·플러그인이 쓰이고 튜닝 저장·리소스가 그 워크트리·브랜치 자리로 간다. 띄울 때 첫 줄에 `preview: <브랜치> (<워크트리>)`를 찍는다.
- **남의 화면을 보지 않게:** 자리를 넘겨받은 뒤 옛 주인이 `preview_start`만 하면 새 주인의 화면이 뜬다. 그래서 `preview_start` 직전에는 늘 `task:preview`를 친다. `PreToolUse` 훅(`guardPreview.mjs`)이 대화 기록(`transcript_path`)에서 이 세션의 마지막 `task:preview` 명령과 그 폴더(`cd`·`Set-Location`을 따라감)를 찾아, 그것이 받기가 아니거나 지금 자리 주인의 워크트리가 아니면 `preview_start {name: "preview"}`를 막는다. 다른 이름의 `preview_start`(원래 폴더 25173 등)는 두고, 기록을 읽지 못하면 막지 않는다. 빈 자리를 부르면 실행기도 안내하고 끝난다.
- **브라우저 저장소:** 같은 출처(`localhost:25180`)를 여러 브랜치가 차례로 쓰지만, 작업 브랜치 서버는 열쇠에 브랜치 이름 공간을 붙여 섞이지 않는다 (M13).
- 개발 서버 모드만이다. 개발 서버는 리소스를 같은 출처 `/__assets/`로 내주어 R2 CORS를 고칠 필요가 없다. 빌드 결과 미리 보기는 원래 폴더 4173만 쓴다 (4173은 R2 CORS 정책에 있어 옮기지 않았다. 옮기려면 사용자가 R2 CORS에 새 출처를 먼저 더한다).

### 서버가 `EACCES`로 안 뜰 때: Windows 포트 예약 (2026-12-04)

미리 보기 서버가 `listen EACCES: permission denied ::1:<포트>`로 바로 끝나면, 다른 프로그램이 포트를 쓰는 것(`EADDRINUSE`)이 아니라 **Windows가 그 포트를 예약해 둔 것**이다.

- **있었던 일:** 2026-12-03~04 `feature/object-materials`(콘텐츠 편집기 단계 4)에서 `wt-1`(5181)이 뜨지 않았다. 예약 범위가 5041~5340이어서 `wt-1`~`wt-6`(5181~5186)과 원래 폴더의 `gameblog`(5173), `gameblog-dev-alt`(5174)가 모두 막혔다. 브라우저 확인 없이 테스트만으로 반영했다 (사용자 결정).
- **원인:** 이 컴퓨터의 TCP 동적 포트 범위가 Windows 기본값(49152~65535)이 아니라 `1025`부터 13976개(1025~15000)였다. Hyper-V·WSL·Docker 같은 것이 쓰는 Windows NAT(`winnat`)가 동적 범위 안에서 100개씩 묶어 포트를 예약하는데, 범위가 낮은 곳까지 내려와 있어 개발 서버 포트 대역이 걸린다. 예약 자리는 재부팅이나 `winnat` 다시 시작마다 바뀌어, 어느 날은 되고 어느 날은 안 된다.
- **포트를 동적 범위 밖으로 옮겼다 (2026-12-04):** 개발 서버 포트를 25173·25174·25180으로 옮겼다. 15001~49151은 이 PC 설정(1025~15000)에서도, Windows 기본값(49152~65535)에서도 동적 범위 밖이라 winnat이 예약하지 않는다. 옮길 때 25000번대는 어떤 프로그램도 듣고 있지 않았고, 브라우저가 막는 포트(6000, 6665~6669, 10080 등)도 아니다. 4173(`gameblog-production`)은 R2 CORS 때문에 그대로라 아직 막힐 수 있다.
- **알아보기:**

  ```powershell
  netsh interface ipv4 show excludedportrange protocol=tcp
  netsh int ipv4 show dynamicport tcp
  ```

  자리 포트가 예약 범위 안이고 `Start Port`가 1025면 이 문제다.
- **고치기 (관리자 PowerShell, 시스템 설정이라 사용자가 한다):** 동적 범위를 기본값으로 되돌리고 재부팅한다. 이미 잡힌 예약은 재부팅해야 풀린다. 어떤 프로그램이 일부러 범위를 바꿨을 수 있으니 먼저 짐작 가는 것을 확인한다.

  ```powershell
  netsh int ipv4 set dynamic tcp start=49152 num=16384
  netsh int ipv6 set dynamic tcp start=49152 num=16384
  ```

  재부팅 없이 한 번만 풀려면 `net stop winnat` 뒤 `net start winnat`(원인은 남아 다시 막힐 수 있다).
- 세션은 이 설정을 직접 바꾸지 않는다. 막히면 사용자에게 위 내용을 알리고, 고칠지 테스트만으로 반영할지 묻는다. 포트를 옮긴 뒤로는 동적 범위를 고치지 않아도 개발 서버가 뜬다.

## 세션별 자료와 공용 자료

| 자료 | 자리 | 나누는 법 |
|---|---|---|
| 코드·문서·`tuning.json`·`contents.json`·`manifest.json`, `dist/` | 워크트리 | 브랜치 |
| 리소스 캐시 `.assets/<해시>`, `.assets/sources/`, 키 경로, git 설정 | 원래 폴더 하나 | 공용 (내용이 같으면 이름이 같다) |
| 리소스 시험 파일, 스크립트 리소스 중간 결과 (M12) | 원래 폴더 `.assets/local/@<브랜치>/`, `.assets/build/@<브랜치>/` | 브랜치 자리. 사람이 내보내는 공용 자리 `.assets/local/`은 그대로 ([analysis/assets.md](assets.md)) |
| 브라우저 저장소 (M13) | 출처(`localhost:<포트>`)마다 | 작업 브랜치 개발 서버에서만 열쇠에 브랜치 이름 공간 |
| `node_modules` (M14) | 원래 폴더 하나에 정션 | `package-lock.json`이 `main`과 같을 때만 정션 |
| vite 의존성 캐시 (M14) | 각 뿌리 폴더 `.vite/` | `cacheDir: '.vite'` (git 무시) |
| 원래 폴더 25173 서버의 튜닝 저장 (M9) | - | `main`에서는 409로 거절. 작업 워크트리의 자리 서버에서 저장한다 ([analysis/tuningEditor.md](tuningEditor.md)) |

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
| `preview_start` (`name: "preview"`) | 이 세션이 받은 자리가 아닐 때 (위 "미리 보기 자리") |
| `preview_stop` 뒤 (`PostToolUse`) | 막지 않고, 이 세션이 받은 자리면 돌려준다 |

명령은 `&&`·`||`·`;`·`|`·줄바꿈으로 나누고, `cd`·`Set-Location`·`pushd`와 `git -C`로 폴더를 따라간다 (`/d/…`는 `D:/…`로). 문자열을 보고 고르는 방식이라 빠져나갈 수 있다. 실수를 일찍 알리는 장치이고 보장은 git 훅이 한다. 원래 폴더는 훅 입력의 `cwd`에서 `git rev-parse --git-common-dir`로 찾는다.

## 켜기와 옛 절차

- 원래 폴더에서 `node tools/git/setup.mjs`(또는 `npm install`의 `prepare`)를 돌리면 드라이버와 `core.hooksPath`가 들어간다. 설정은 `.git/config`라 워크트리도 함께 쓴다.
- 이 도구가 들어가기 전에 만든 워크트리는 `tasks.json`에 없다. 작업 목록이 없어도 `enqueue`·`drop`은 돈다 (`../GameBlog-wt/<주제>`로 찾는다).
- 랜딩 에이전트 전에 만든 워크트리에서 `task:land`를 치면 그 브랜치의 옛 도구가 돈다. 원래 폴더 `main`을 병합(`task:sync`)해 새 도구를 받은 뒤 `task:enqueue`를 쓴다.
- 가드(`.claude/settings.json`)는 원래 폴더의 `tools/git/guardTool.mjs`를 부르므로, 가드 변경은 `main`에 반영된 뒤부터 걸린다.

## 테스트

`gitflow` 프로젝트: `state.test.mjs`(이름 꼴, 잠금 다툼·죽은 pid·오래된 잠금, 번호표, 자리), `scope.test.mjs`(범위 사례), `overlay.test.mjs`(겹쳐 쓰기 차례, `promote`가 워크트리 파일만 고침), `mergeLaunch.test.mjs`(이름별 병합, git이 부르는 꼴), `guardTool.test.mjs`(막을 것·둘 것 사례 표), `hooks.test.mjs`(임시 저장소에서 두 훅), `task.test.mjs`(임시 저장소 + 맨 원격: start, check 범위·실패, sync 충돌, 원래 폴더 변경 겹침, 도구 밖 커밋 따라잡기, 미리 보기 자리, drop), `agent.test.mjs`(임시 저장소 + 맨 원격, 실행기·`gh`·Playwright는 가짜: 문서 색인에 같은 자리 덧붙이기로 부딪힌 두 브랜치를 자동으로 풀어 차례로 반영, 같은 코드 줄을 바꾼 두 브랜치는 뒤의 것을 되돌리고 양쪽 요약, 잠금을 쥔 에이전트가 있을 때 넣기만 하고 다음 에이전트가 비우기, check 실패면 push 안 함, 사이트 문제는 되돌리지 않고 기록, 직렬 테스트 인자, 배포·사이트 주소, 랜딩 기록 줄). 진짜 `gh`·Playwright 길은 2026-12-05에 배포된 사이트에 읽기만 해서 확인했다. `shared`: `tools/dev/slot.test.mjs`, `tools/dev/namespace.test.mjs`, `src/lib/storage/namespace.test.ts`, `tools/tuning/save.test.mjs`(main 거절).

## 결정

계획서(`plans/mergeQueue.md`)는 끝나서 지웠다 (2026-12-04). 배경과 가설 검증 기록은 git 기록에 있다.

| 번호 | 정한 것 |
|---|---|
| M1 | 상주 데몬 없이 잠금을 쓰는 명령 도구 (랜딩 에이전트도 같다, M15) |
| M2 | 원래 폴더에서 잠금 안에 `git merge --no-ff` (rebase 뒤에도 병합 커밋을 남겨 `--first-parent` 기록을 지킨다) |
| M3 | 원래 폴더의 커밋 안 한 변경은 병합할 파일과 겹칠 때만 멈춘다 |
| M4 | (없앰, 2026-12-05) `check` 뒤 `main`이 움직여도 다시 테스트를 생략하던 규칙. 에이전트가 rebase 바로 뒤에 늘 check를 돌려 필요 없어졌다 |
| M5 | 대기 순서는 번호표, 먼저 온 차례 |
| M6 | 자주 부딪히는 파일 대책은 기록을 모은 뒤 정한다 |
| M7 | 세션마다 바꾸는 설정은 git 밖 `overlay/<브랜치>/`에 적고 실행기가 겹쳐 쓴다. 버전에 남길 것만 `promote`. 원래 폴더의 `launch.json`은 훅이 막는다 |
| M8 | 미리 보기 자리 수·포트 (처음 6자리 5181~5186, 2026-12-04부터 자리 하나 25180) |
| M9 | 원래 폴더 개발 서버의 튜닝 저장은 거절하고 작업 워크트리 서버로 안내한다 |
| M10 | `.claude/launch.json`은 `name`별 병합 드라이버로 합친다 |
| M11 | `promote`는 `check` 전에 반영해 커밋한다. 남으면 `check` 실패. `run` 항목은 `land`·`drop` 때 버린다 |
| M12 | 리소스 시험 자리는 세션별 브랜치 자리 `@<브랜치>/`, 찾는 차례는 브랜치 → 공용 → 캐시 → R2 |
| M13 | 개발 서버에서만 브라우저 저장소에 브랜치 이름 공간을 붙인다 |
| M14 | `package-lock.json`이 `main`과 같을 때만 `node_modules` 정션, 정션 위 설치는 훅이 막는다. vite 캐시는 워크트리마다 |
| M15 | 랜딩 에이전트는 `task:enqueue`가 잠금을 잡으면 대기열을 끝까지 비우는 꼴로 돈다. 따로 켜 두는 루프는 두지 않는다 (2026-12-05 사용자 결정) |
| M16 | 에이전트의 check는 테스트 파일을 하나씩 돌린다 (`--no-file-parallelism`) |
| M17 | 반영 전에 브랜치를 그 워크트리에서 `main` 위로 rebase 한다. `.md`의 덧붙이기끼리 충돌만 자동으로 풀고, 그 밖은 되돌리고 알린다 |
| M18 | 배포된 사이트는 Playwright로 확인하고, 문제가 보여도 자동으로 되돌리지 않고 알리기만 한다 (2026-12-05 사용자 결정) |
