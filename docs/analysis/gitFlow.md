# 브랜치·병합 대기열 분석

> 기준 커밋: `c9e1e3c` + `feature/merge-queue` + `feature/landing-agent` + `feature/faster-landing` + `feature/land-on-push` + `feature/cloud-pr-merge`
> 규칙: CLAUDE.md "작업 흐름", [rules/assets.md](../rules/assets.md)
> 결정 M1~M20은 맨 아래 "결정"에 있고, 이 문서에서 번호로 부른다.

여러 세션이 같은 저장소에서 동시에 일한다. `main`에서 직접 작업하지 않고 (2026-11-21 사용자 결정), 브랜치 만들기·병합·푸시·정리는 이 도구가 차례대로 한다 (2026-12-02 사용자 요청). 세션마다 브랜치·워크트리로 나뉘고, `main` 반영은 **랜딩 에이전트**(`npm run task:enqueue`)가 잠금 안에서 하나씩 한다: rebase → check → 병합·push (2026-12-05 사용자 요청). push하면 끝이고 배포 뒤 확인은 하지 않는다 (2026-12-09 사용자 결정, M19). 세션은 브랜치를 대기열에 넣기만 하고 main에 push하지 않는다. 훅은 그 길 밖으로 나가는 것을 막는다. 상주 프로세스는 없다 (M1). 클라우드 세션은 이 도구 대신 PR로 반영하고, CI가 통과하면 워크플로가 병합한다 ([gitFlow/cloud.md](gitFlow/cloud.md), M20).

## 나눈 문서

절 이름으로 이 문서를 가리키는 곳(코드 주석, 다른 문서)은 아래 표에서 그 절이 든 문서를 찾는다. 작업에 맞는 문서만 읽는다.

| 문서 | 담은 절 |
|---|---|
| [gitFlow/landing.md](gitFlow/landing.md) | "랜딩 에이전트 (M15~M19)" |
| [gitFlow/preview.md](gitFlow/preview.md) | "미리 보기 자리 (M7, M8)", "서버가 `EACCES`로 안 뜰 때: Windows 포트 예약 (2026-12-04)" |
| [gitFlow/cloud.md](gitFlow/cloud.md) | "클라우드 세션 (M20)" |
| [gitFlow/internals.md](gitFlow/internals.md) | "파일", "세션별 로컬 기록 (M7, M11)", "세션별 자료와 공용 자료", "훅", "켜기와 옛 절차", "테스트" |

## 쓰는 법 (세션)

```
npm run task:start -- feature/<주제>     원래 폴더에서. ../GameBlog-wt/<주제>에 워크트리·브랜치·node_modules 정션
npm run task:preview                     화면을 볼 때 자리 받기. preview_start {name: "preview"}. 남이 쓰면 기다림(종료 코드 75)
npm run task:preview -- --release       자리 돌려주기. preview_stop 하면 훅이 대신 한다
npm run task:overlay -- launch --arg …   이 세션의 미리 보기 실행 설정 (원래 폴더 파일을 고치지 않는다)
… 워크트리에서 고치고 경로를 골라 커밋 …
npm run task:check                       (골라서) 백그라운드로. sync → 바뀐 곳 테스트 → build → 통과 기록. 반영 전 미리 보기용
npm run task:enqueue                     백그라운드로. 랜딩 대기열에 넣고 push까지 기다린다 ([gitFlow/landing.md](gitFlow/landing.md))
npm run task:enqueue -- --no-wait        넣기만 한다 (다른 에이전트가 돌고 있으면 바로 끝남, 종료 코드 75)
npm run task:status                      진행 중인 작업, 랜딩 대기열·에이전트·최근 결과, 자리, 남은 폴더
npm run task:drop -- [브랜치] [--force]  작업 버리기
```

`task:land`는 `task:enqueue`의 옛 이름이다. 명령은 모두 워크트리 안에서 돌린다 (`start`·`status`·`drop`은 원래 폴더에서도 된다). 마무리(커밋 확인 → 시각 변경 확인 → `enqueue` → 보고)는 프로젝트 스킬 `/land`([.claude/skills/land/SKILL.md](../../.claude/skills/land/SKILL.md))로 묶어 두었다. 스킬은 이 도구만 부르고 `git merge`·`push`를 손으로 하지 않는다. 미리 보기 최신화, `contents.json`의 `updated`, 리소스 확정 규칙은 CLAUDE.md "콘텐츠·리소스"이며, 확정 안 한 리소스는 `check`가 막고 `updated`를 빠뜨린 콘텐츠는 `check`가 알린다.

## 명령

**start**: `git fetch origin` → 잠금을 잠깐 잡고 원래 폴더 `main`을 `origin/main`으로 빨리 감기 (푸시 안 한 커밋이 있거나 갈라졌으면 멈춤) → `git worktree add <-wt>/<주제> -b <브랜치> main` → `node_modules` 정션 → 작업 목록에 등록.

**sync**: 커밋 안 한 변경이 있으면 멈춤 → fetch → 최신 `main`(원래 폴더가 뒤처졌으면 `origin/main`)을 브랜치로 병합. 부딪히면 그대로 두고 파일을 알리며 `conflicts.log`에 적는다 (세션이 풀고 커밋한 뒤 다시). 그다음 정션 맞추기(M14), 진행 중인 다른 브랜치와 `merge-tree`로 미리 합쳐 부딪힐 파일을 알린다 (막지 않는다).

**check**: 랜딩 에이전트가 rebase 바로 뒤에 돌린다. 세션이 미리 돌려 두면, rebase가 아무것도 바꾸지 않았을 때(같은 `HEAD`·`main`) 에이전트는 그 통과 기록을 쓰고 테스트·빌드를 다시 돌리지 않는다. `sync` → 바뀐 파일(`main..HEAD`)로 범위 계산 → 반영 안 한 `promote`가 있으면 실패 (M11) → 이 브랜치 리소스 자리에 확정 안 한 파일이 있으면 실패 (사용자가 남기기로 하면 `--allow-local`) → 테스트 → `npm run build`(바뀐 파일이 모두 `.md`면 건너뜀) → 바뀐 게임·콘텐츠 폴더인데 `src/content/home/contents.json`의 그 `updated`가 그대로면 알림 (막지 않는다. 보이는 모습·놀이가 바뀌었는지는 세션이 판단, id는 폴더 `index.ts`의 `id`) → 통과 기록.

테스트는 바뀐 곳만 돌린다 (2026-11-28 사용자 결정, 게임·콘텐츠는 서로 독립이다). 손으로 돌릴 때도 같은 표를 따른다. 이름 목록은 `npm run test:only`가 보여 주고, `test:only`는 저장소 검사(`layers`, `repo`)도 늘 함께 돌린다.

| 바뀐 곳 | 테스트 |
|---|---|
| 게임·콘텐츠 폴더 하나 (+문서) | `test:only <이름>` |
| 함께 쓰는 코드, 폴더 밖 파일, 문서만 | `test:only shared` |
| `tools/git/` (+함께 쓰는 코드·문서) | `test:only gitflow shared` |
| 여러 폴더, 테스트 설정(`vite.config.ts`, `tools/test/`, `package(-lock).json`, `tsconfig*.json`) | `npm test` |

`gitflow` 프로젝트(`tools/git/**/*.test.mjs`)는 임시 저장소에서 git을 많이 돌려 느리다(이 PC에서 2분 남짓, git 한 번에 0.2초). 그래서 `shared`에서 빼서 따로 둔다. 랜딩 에이전트는 `check`를 `serial`로 불러, `gitflow`를 돌릴 때(`gitflow` 또는 `npm test`)만 테스트 뒤에 `-- --no-file-parallelism`을 붙인다 (`test:only`는 `--`로 시작하는 인자를 vitest에 넘긴다). 병렬 부하에서 git을 띄우는 테스트가 시간 초과되던 것을 피한다 (M16). 그 밖에는 병렬로 돌린다.

**enqueue**: [gitFlow/landing.md](gitFlow/landing.md).

**정리** (`enqueue`의 결과가 반영됨일 때·`drop`): 자기 미리 보기 자리의 포트가 열려 있으면 미룬다 ("`preview_stop` 뒤 다시"). 아니면 자리 돌려주기 → 세션별 기록·통과 기록·번호표 지우기 → 리소스 브랜치 자리에서 병합된 파일 지우기(남은 것은 알림) → **정션을 먼저 떼기** → 작업 목록에서 빼기 → `git worktree remove`, `git branch -d`(`drop --force`는 `-D`). Windows는 프로세스의 작업 폴더를 지우지 못하므로, 명령이 그 워크트리 안에서 돌면 `cleanup.mjs`를 따로 띄워 명령이 끝난 뒤 지운다 (최대 60초, `cleanup.log`). 정리가 실패해도 반영은 되돌리지 않는다.

**치우기** (`sweepWorktrees`, 2026-12-09): 세션의 백그라운드 명령이 끝날 때 떨어진 `cleanup.mjs`도 함께 꺼져, 반영된 워크트리가 72개 남아 있었다. 그래서 `start`·`status`가 돌 때마다 남은 것을 치운다. 지우는 것: 작업 목록에 없고, 브랜치가 `main`에 들었고, 커밋 안 한 변경(추적 안 하는 파일 포함)이 없고, 랜딩 대기열·미리 보기 자리에 없고, 명령이 그 안에서 돌지 않는 워크트리. 정션을 먼저 떼고 워크트리·브랜치를 지운다. 못 지우면(다른 프로세스가 쥠) 다음에 다시 한다. 반영 안 된 커밋이나 커밋 안 한 변경이 있는 것은 두고 `status`가 알린다.

**status**: 작업마다 상태(`check 전`·`check 통과`·`check 뒤 커밋 있음`·`폴더 없음`), 랜딩 대기열, 에이전트(잠금 주인과 지금 단계), 최근 랜딩 결과 5개, main의 최근 배포 결론(`gh`), 자리(켜짐·주인 없음), git에 없는 `-wt` 아래 폴더, 작업 목록에 없는데 치우지 못한 워크트리와 까닭, 작업 없는 세션별 기록.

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
| M15 | 랜딩 에이전트는 `task:enqueue`가 잠금을 잡으면 대기열을 비우는 꼴로 돈다. 따로 켜 두는 루프는 두지 않는다 (2026-12-05 사용자 결정). 자기 브랜치를 push한 뒤 다음 차례가 기다리는 명령의 것이면 잠금을 넘긴다 (2026-12-09) |
| M16 | 에이전트의 check는 `gitflow`를 돌릴 때만 테스트 파일을 하나씩 돌린다 (`--no-file-parallelism`). 같은 `HEAD`·`main`의 통과 기록이 있으면 다시 돌리지 않는다 (2026-12-09) |
| M17 | 반영 전에 브랜치를 그 워크트리에서 `main` 위로 rebase 한다. `.md`의 덧붙이기끼리 충돌만 자동으로 풀고, 그 밖은 되돌리고 알린다 |
| M18 | (없앰, 2026-12-09) 배포된 사이트를 Playwright로 확인하고 문제가 보여도 알리기만 하던 규칙. M19로 확인 자체를 없앴다 |
| M19 | 반영은 push에서 끝난다. 배포 기다리기·사이트 스크린샷·랜딩 기록은 두지 않고, 확인은 세션의 로컬 미리 보기, 배포 실패는 CI와 `task:status`·`task:start` 알림으로 본다 (2026-12-09 사용자 결정) |
| M20 | 클라우드 세션(`CLAUDE_CODE_REMOTE=true`)은 `task:*`·랜딩 에이전트를 쓰지 않고 `claude/` 브랜치를 push해 PR을 연다. `pr.yml`이 검사하고 통과하면 병합 커밋으로 병합한 뒤 배포를 부른다. GitHub 자동 병합·브랜치 보호는 쓰지 않는다 (2026-12-09 사용자 결정) |
