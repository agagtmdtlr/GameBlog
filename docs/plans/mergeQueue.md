# 병합 대기열 개발 계획서

> 기준 커밋: `18e6524`

여러 세션이 동시에 일할 때 `main`에 반영하는 과정(병합·푸시·정리)을 각 세션이 손으로 하지 않고, **도구 하나가 차례대로** 하도록 바꾸는 계획이다. 훅은 정해진 길 밖으로 나가는 것을 막는다. 세션마다 브랜치·워크트리로 나뉘는 구조는 그대로 둔다.

- **상태:** 계획. 결정(M1~M7)을 기다린다.
- **지킬 규칙:** CLAUDE.md의 "브랜치와 커밋", [rules/assets.md](../rules/assets.md)
- **함께 볼 계획:** [plans/assetGuard.md](assetGuard.md) (커밋 전 훅. `.githooks/`와 `core.hooksPath` 설정을 함께 쓴다)
- **브랜치:** `feature/merge-queue`

## 1. 사용자 요청 (2026-12-02)

1. CLAUDE.md "브랜치와 커밋"의 절차를 훅과 도구로 해결한다.
2. 세션은 브랜치로 나누고, 서로 부딪힐 수 있는 파일은 도구가 관리한다.
3. 까닭: 병렬로 도는 세션들이 아무 파일이나 함께 검사하고 고치면 동시에 겹쳐 처리될 수 있다 (위험이 매우 큰 경우). 그래서 별도 프로세스가 병합·병렬·충돌을 맡아 순서를 정하고, 줄 세우고, 기다리게 한다.

검토 결과 (같은 날): 방향은 맞다. 다만 상주 프로세스(데몬)보다 **잠금을 쓰는 명령 도구**로 시작하고, 충돌을 푸는 일은 도구가 아니라 **그 브랜치의 세션이 자기 워크트리에서** 한다.

## 2. 지금 상태

### 절차 (CLAUDE.md "브랜치와 커밋")

1. `git worktree add ../GameBlog-wt/<주제> -b <브랜치> main`, node_modules 정션은 손으로 건다.
2. 워크트리에서 고치고 경로를 골라 커밋한다.
3. 바뀐 곳의 테스트(`test:only <이름>`/`shared`/`npm test`)와 `npm run build`, `assets:status`를 돌린다.
4. 원래 폴더(`D:\AgentD\GameBlog`, `main`)에서 `git merge --no-ff <브랜치>`, `git push origin main`.
5. 정션을 먼저 지우고 `git worktree remove`, 브랜치 지우기, 필요하면 `assets:status -- --prune`.

모든 단계를 세션이 손으로 하며, 막는 장치는 문서뿐이다.

### 함께 쓰는 자리

겹침은 워크트리 안이 아니라 **모든 세션이 함께 쓰는 자리**에서 생긴다. git은 `index.lock`과 참조 잠금으로 저장소가 깨지는 것은 막지만, 실패하거나 반쯤 된 상태가 남고 그것을 다른 세션이 본다.

| 자리 | 생길 수 있는 일 |
|---|---|
| 원래 폴더(`main` 체크아웃) | 세션 A가 병합하다 충돌로 멈춘 사이에 세션 B가 `git status`·테스트·병합을 한다. B가 A의 반쯤 병합된 파일을 보거나 함께 커밋한다 |
| `main` 참조와 `origin/main` | 두 세션이 거의 같은 때에 병합·푸시하면 한쪽 푸시가 거절된다. 되살리는 방법이 세션마다 다르다 |
| 테스트한 것과 반영한 것 | 각 브랜치는 따로 통과했지만 **합친 결과는 테스트하지 않은 채** `main`에 들어간다 (뜻이 부딪히는 충돌) |
| `node_modules` 정션 | 정션을 먼저 지우지 않고 `git worktree remove`를 하면 원래 폴더의 `node_modules`가 비워진다 (2026-11-30에 겪음) |
| `.assets/local/` | 모든 워크트리가 함께 쓴다 ([plans/assetEditing.md](assetEditing.md) E1). 확정은 작업 브랜치에서만 한다 |
| `.claude/launch.json` | 워크트리 미리 보기를 위해 세션이 잠깐 항목을 더했다가 되돌린다. 되돌리지 못하면 원래 폴더에 남는다 |

### 관찰한 사실 (2026-12-02)

- 원래 폴더에 커밋하지 않은 `M .claude/launch.json`이 남아 있다. 어느 세션이 남긴 것인지 알 수 없다.
- `D:\AgentD\GameBlog-wt\` 아래에 git에 등록되지 않은 폴더 6개가 남아 있다 (`dreamy-terrain`, `more-npcs`, `npc-greeting`, `npc-shapes`, `screen-pass-meadow`, `wandering-npc`). 비었거나 `.vite`만 들었다. 정리가 중간에 멈춘 흔적이다 (개발 서버가 폴더를 쥔 채 지우는 경우 등).
- 2026-11-20 뒤로 `main`에 병합 커밋이 169개 들어갔다.
- 2026-11-15 뒤로 가장 자주 고친 파일: `docs/README.md` 112번, `docs/PROJECT_OVERVIEW.md` 106번, `docs/analysis/home.md` 57번, `docs/rules/world.md` 54번, `src/home/contents.json` 23번. 차례를 지켜도 이 파일들은 글자 단위로 부딪힌다 ("5").

## 3. 구조

두 겹이다. **도구**는 정해진 길을 안전하게 만들고, **훅**은 그 길 밖으로 나가는 것을 막는다.

```
tools/git/task.mjs              병합 대기열 도구 (npm run task:<명령>)
   ├─ start   원래 폴더에서: 최신 main으로 워크트리·브랜치·정션 만들기, 작업 목록에 등록
   ├─ sync    워크트리에서: 최신 main을 브랜치로 병합 (충돌은 여기서 세션이 푼다), 겹칠 파일 미리 알림
   ├─ check   워크트리에서: sync → 바뀐 곳 테스트 → build → assets:status → 통과 기록
   ├─ land    워크트리에서: 잠금 → 확인 → main에 --no-ff 병합 → push → 잠금 풀기 → 정리
   ├─ status  진행 중인 작업, 대기 순서, 잠금, 남은 폴더
   └─ drop    작업 버리기 (워크트리·브랜치·기록 지우기)

<git 공용 폴더>/gameblog/       모든 워크트리가 함께 보는 상태 (git rev-parse --git-common-dir, git이 무시)
   ├─ lock                      land 잠금 (pid, 브랜치, 시각)
   ├─ queue.json                대기 번호표
   ├─ tasks.json                진행 중인 작업 (브랜치, 경로, 시작 시각)
   ├─ checks/<브랜치>.json      check 통과 기록
   └─ conflicts.log             sync·land에서 부딪힌 파일 기록 ("5")

.githooks/reference-transaction  git 훅: refs/heads/main은 land만 바꾼다 (사람에게도 적용)
.claude/settings.json            Claude Code 훅: 손으로 병합·푸시하기, 원래 폴더 고치기를 막는다 (에이전트만)
tools/git/guardTool.mjs          위 Claude Code 훅이 부르는 검사
```

### 도구: 명령별 동작

**start** (`npm run task:start -- feature/<주제>`, 원래 폴더에서)

1. `git fetch origin`. 로컬 `main`이 `origin/main`보다 앞서 있으면(푸시 안 한 남의 커밋) 멈추고 사용자에게 알린다.
2. `git worktree add ../GameBlog-wt/<주제> -b <브랜치> main`.
3. `node_modules` 정션을 건다 (`fs.symlinkSync(…, 'junction')`). 정션이 원래 폴더의 `node_modules/three`를 보는지 확인한다.
4. `tasks.json`에 등록한다. 주제 이름이 이미 있거나 폴더가 남아 있으면 멈춘다.

**sync** (워크트리에서)

1. `git fetch origin`, 최신 `main`을 브랜치로 병합한다 (`git merge main`). 충돌하면 그대로 두고, 충돌 파일을 보여 주며 `conflicts.log`에 적는다. 세션이 풀고 커밋한 뒤 다시 `sync`한다.
2. 진행 중인 다른 작업 브랜치마다 `git merge-tree --write-tree --name-only`로 미리 합쳐 본다. 부딪힐 파일과 그 브랜치를 알려 준다 (막지는 않는다).

**check** (워크트리에서)

1. `sync`를 먼저 한다. 충돌이 남으면 멈춘다.
2. 커밋 안 한 변경이 있으면 멈춘다 (기록과 실제가 어긋나지 않게).
3. `git diff --name-only main...HEAD`로 테스트 범위를 정한다. CLAUDE.md 규칙 그대로다: 게임·콘텐츠 폴더 하나면 `test:only <이름>`, 함께 쓰는 코드나 폴더 밖 파일이면 `shared`, 여러 곳이면 `npm test`. 범위 계산은 `tools/test/projects.mjs`를 다시 쓴다.
4. `npm run build`.
5. `npm run assets:status`로 이 작업의 리소스가 로컬에 남았는지 본다. 남았으면 실패하고 "사용자에게 확정할지 묻는다"를 알린다. 사용자가 정한 뒤 `--allow-local`로 넘길 수 있다.
6. 통과하면 `checks/<브랜치>.json`에 `{ head, main, scopes, at }`을 적는다. `main`은 이 테스트가 올라선 `main` 커밋이다.

테스트와 빌드는 2분을 넘길 수 있다. 세션은 `check`를 백그라운드로 돌린다.

**land** (워크트리에서)

1. 잠금 밖에서: 통과 기록의 `head`가 지금 `HEAD`와 같은지 본다. 다르면 "check를 다시"라고 알리고 멈춘다.
2. 번호표를 받고 잠금을 잡는다. 앞 번호가 살아 있으면 잡지 않고 "N번째, 앞은 <브랜치>"를 알리고 바로 끝난다 (기다리며 막혀 있지 않는다. 세션의 명령 시간 제한 때문이다). 세션은 조금 뒤 다시 `land`한다.
3. 잠금 안에서:
   1. `git fetch origin`. 로컬 `main`과 `origin/main`이 다르면 멈추고 사용자에게 알린다 (도구 밖에서 반영된 커밋).
   2. 기록의 `main`이 지금 `main`과 다르면(그 사이 다른 작업이 들어옴) 다시 테스트 생략 규칙(M4)을 따른다. 생략할 수 없으면 "sync와 check를 다시"를 알리고 잠금을 푼다.
   3. `git merge-tree --write-tree main <브랜치>`로 충돌이 없는지 원래 폴더를 건드리기 전에 확인한다.
   4. 원래 폴더의 커밋 안 한 변경을 본다 (M3). 병합할 파일과 겹치면 멈추고, 겹치지 않으면 목록만 알린다.
   5. 원래 폴더에서 `GAMEBLOG_LAND=1 git merge --no-ff <브랜치>`.
   6. `git push origin main`. 거절되면 `GAMEBLOG_LAND=1 git reset --keep <병합 전 커밋>`으로 되돌리고 멈춘다.
   7. 잠금을 풀고 번호표를 지운다.
4. 잠금 밖에서 정리: 원래 폴더로 옮겨 정션을 먼저 지우고(원래 `node_modules/three`가 남았는지 확인), `git worktree remove`, `git branch -d`, 기록 지우기, 리소스를 확정했으면 `assets:status -- --prune`. 정리가 실패해도(개발 서버가 폴더를 쥐는 등) 반영은 되돌리지 않는다. 남은 것은 `status`가 보여 주고 `drop`으로 지운다.

잠금 안에서는 오래 걸리는 일(테스트·빌드)을 하지 않는다. 가장 느린 일은 `push`이며, 잠금은 몇 초만 잡힌다. 그래서 대기가 짧고 데몬이 필요 없다 (M1).

### 잠금과 번호표

- 잠금은 `<git 공용 폴더>/gameblog/lock`을 `wx`(있으면 실패)로 만든다. 내용은 `{ pid, branch, at }`.
- 잠금을 잡은 프로세스가 죽었거나(`process.kill(pid, 0)` 실패) 10분을 넘겼으면 오래된 잠금으로 보고 치운다.
- 번호표(`queue.json`)는 먼저 온 차례대로 준다. 15분 동안 다시 오지 않은 번호표는 지운다. 번호표를 고치는 동안에는 짧은 잠금을 따로 잡는다.

### 다시 테스트 생략 규칙 (M4)

`check` 뒤에 `main`이 움직였을 때, 아래 둘 다 맞으면 다시 테스트하지 않고 반영한다.

- 이 브랜치가 바꾼 곳과 그 사이 `main`에 들어온 변경이 서로 다른 게임·콘텐츠 폴더(`src/games/<이름>/`, `src/content/<이름>/`)이거나, 한쪽이 문서(`docs/`)만 바꿨다.
- 어느 쪽도 함께 쓰는 코드(`engine/`, `lib/`, `home/`, `content/common/`, 테스트 설정, `package.json`)를 바꾸지 않았다.

2026-11-28 결정("게임·콘텐츠는 서로 독립이다")에 기댄다. 맞지 않으면 `sync`와 `check`를 다시 한다.

### 훅: git (`reference-transaction`)

- `prepared` 단계에서 바뀌는 참조 목록에 `refs/heads/main`이 있고 `GAMEBLOG_LAND=1`이 없으면 거절한다. 원래 폴더에서 손으로 `merge`·`commit`·`pull`·`reset`을 해도 `main`이 움직이지 않는다. 이것이 **실제로 강제되는** 장치다.
- `refs/remotes/origin/main`(fetch)과 작업 브랜치는 건드리지 않는다.
- 모든 참조 변경마다 돌므로 node를 부르지 않는 짧은 sh 스크립트로 쓴다 (Git for Windows의 sh).
- `.githooks/`에 두고 `tools/git/setup.mjs`(`prepare`)가 `core.hooksPath`를 설정한다. [plans/assetGuard.md](assetGuard.md)의 커밋 전 훅과 같은 폴더·설정이다. 먼저 하는 작업이 설정을 넣는다.
- 사람이 꼭 손으로 해야 할 때는 `GAMEBLOG_LAND=1`을 붙인다. 문서에 적는다.

### 훅: Claude Code (`PreToolUse`)

`.claude/settings.json`에 `Bash`와 `Edit|Write|NotebookEdit`에 거는 훅을 두고, `node tools/git/guardTool.mjs`가 입력 JSON을 보고 판단한다. 막을 때는 종료 코드 2와 함께 쓸 명령을 알린다.

| 도구 | 막는 것 | 알리는 길 |
|---|---|---|
| Bash | `git add -A`, `git add --all`, `git add .` | 경로를 골라 `git add <경로>` |
| Bash | 원래 폴더에서 `git checkout <브랜치>`, `switch`, `merge`, `rebase`, `reset`, `commit`, `pull`, `push`, `stash` | `task:start`, `task:land` |
| Bash | 명령 안의 `GAMEBLOG_LAND=` | 사람만 쓴다 |
| Edit·Write·NotebookEdit | 원래 폴더 안의 파일 (예외: M7) | 워크트리 경로에서 고치기 |

- "원래 폴더에서"는 명령 앞의 `cd <경로> &&`/`git -C <경로>`를 보고, 없으면 훅 입력의 `cwd`를 본다.
- 명령 문자열을 보고 고르는 방식이라 빠져나갈 수 있다. 실수를 일찍 알려 주는 장치이고, 보장은 git 훅이 한다.

## 4. 바뀌는 CLAUDE.md "브랜치와 커밋"

1~5단계가 명령 넷으로 준다.

```
npm run task:start -- feature/<주제>     (원래 폴더에서)
… 워크트리에서 고치고 경로를 골라 커밋 …
npm run task:check                       (백그라운드로)
npm run task:land                        ("N번째"면 조금 뒤 다시)
```

미리 보기 최신화, `contents.json`의 `updated`, 리소스 확정 규칙은 그대로 둔다. `check`가 `assets:status`를 대신 본다.

## 5. 자주 부딪히는 파일

대기열은 충돌을 **안전하게 드러낼** 뿐 **줄이지는** 못한다. 줄이는 방법은 파일마다 다르므로 데이터를 모은 뒤 정한다 (M6).

1. `sync`·`land`가 부딪힌 파일을 `conflicts.log`에 적는다.
2. 몇 주 모은 뒤 자주 부딪힌 파일에 대책을 둔다. 후보:
   - `src/home/contents.json`: `assets/manifest.json`처럼 콘텐츠 이름별로 합치는 병합 드라이버.
   - `docs/README.md` 색인 표: 첫 칸(기능 이름)을 열쇠로 줄마다 합치는 드라이버. 같은 줄을 둘이 고쳤을 때만 충돌로 남긴다.
   - `docs/PROJECT_OVERVIEW.md`: 기능 색인과 겹치는 내용을 줄여 고칠 일 자체를 줄인다.

## 6. 개발 단계

훅이 옛 절차를 막기 전에 새 절차가 있어야 한다. 진행 중인 세션은 옛 CLAUDE.md를 읽고 있으므로 **도구 → 문서 → 막기** 순서로 내보낸다.

| 단계 | 내용 | 테스트 |
|---|---|---|
| 1 | `tools/git/task.mjs` 바탕: 원래 폴더·공용 폴더 찾기, 잠금(오래된 잠금 치우기), 번호표, 기록 | `shared` (임시 디렉터리에서 두 프로세스가 잠금 다투기, 죽은 pid 잠금) |
| 2 | `start`, `sync`, `check`, `status`, `drop`, 테스트 범위 계산 (`projects.mjs` 다시 쓰기) | `shared` (임시 저장소: 정션, 범위 계산 사례 표, 미리 합쳐 보기) |
| 3 | `land`와 정리 | `shared` (임시 저장소 + 임시 bare 원격: 깨끗한 반영, `main`이 움직였을 때 생략·거절, 충돌 미리 확인, 푸시 거절 되돌리기, 동시에 두 `land` 중 하나만, 정리 실패해도 반영 유지) |
| 4 | 문서: CLAUDE.md "브랜치와 커밋", `analysis/gitFlow.md`(새), 색인, 메모리(branch-workflow, worktree-node-modules-junction) | - |
| 5 | `.githooks/reference-transaction`, `setup.mjs`의 `core.hooksPath` | `shared` (임시 저장소: 손 병합 거절, `GAMEBLOG_LAND=1` 통과, fetch·브랜치 커밋 통과) |
| 6 | `.claude/settings.json` 훅, `tools/git/guardTool.mjs` | `shared` (명령 문자열 사례 표: 막을 것·통과할 것) |
| 7 | 남은 빈 워크트리 폴더 정리 (`status`가 보여 준 것) | 수동 |
| 8 | (나중) `conflicts.log`를 보고 병합 드라이버 ("5") | 별도 계획 |

## 7. 결정

| 번호 | 정할 것 | 제안 | 까닭 |
|---|---|---|---|
| M1 | 별도 프로세스의 꼴 | 잠금을 쓰는 명령 도구. 상주 데몬은 두지 않는다 | 잠금 안의 일이 몇 초라 대기가 짧다. 데몬은 누가 띄우고, 죽으면 어떻게 하고, 상태가 어긋나면 어떻게 할지를 새로 떠안는다. 명령 모양을 그대로 두고 나중에 뒤를 데몬으로 바꿀 수 있다 |
| M2 | 병합하는 자리 | 원래 폴더에서 `git merge --no-ff` (잠금 안) | 사용자가 보는 원래 폴더 개발 서버(5173)에 바로 반영된다. `merge-tree` + `update-ref`로 참조만 옮기면 원래 폴더의 파일이 뒤처진다 |
| M3 | 원래 폴더에 커밋 안 한 변경이 있을 때 | 병합할 파일과 겹치면 멈추고, 아니면 목록만 알린다 (git 기본 동작) | 하나라도 있으면 멈추게 하면, 지금 남은 `launch.json` 하나로 모든 반영이 막힌다. 겹치지 않는 변경은 병합 커밋에 섞이지 않는다 |
| M4 | `check` 뒤 `main`이 움직였을 때 | 다시 테스트 생략 규칙을 둔다 ("3") | 세션 여럿이 돌면 매번 다시 테스트하느라 반영이 밀린다. 게임·콘텐츠는 서로 독립이라는 결정에 맞다 |
| M5 | 대기 순서 | 번호표, 먼저 온 차례 | 먼저 잡는 쪽이 이기게 하면 다시 시도하는 때가 늦은 세션이 계속 밀릴 수 있다 |
| M6 | 자주 부딪히는 파일 대책 | 기록부터 모으고 나중에 정한다 | 고친 횟수가 많다고 충돌이 많은 것은 아니다. 드라이버는 파일마다 따로 만들어야 한다 |
| M7 | 원래 폴더의 `.claude/launch.json` 고치기 | 훅의 예외로 둔다. `land`는 이 파일을 병합할 파일과 겹칠 때만 따진다 | 워크트리 미리 보기는 원래 폴더의 `launch.json` 항목이 있어야 열린다. 항목을 고정으로 두는 방법은 나중에 따로 본다 |

## 8. 이번 범위가 아닌 것

- 충돌을 자동으로 푸는 일. 맥락을 아는 세션이 자기 워크트리에서 푼다.
- GitHub 쪽 브랜치 보호 규칙·PR 기반 병합 대기열. 지금은 로컬에서 `main`으로 바로 푸시하는 방식을 유지한다.
- 워크트리마다 고정 미리 보기 항목 두기 (M7).
