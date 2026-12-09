# 브랜치·병합 대기열: 클라우드 세션

[gitFlow.md](../gitFlow.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

## 클라우드 세션 (M20)

Claude Code 클라우드 세션(웹, 환경 변수 `CLAUDE_CODE_REMOTE=true`)은 저장소를 받아 그 폴더 하나에서 혼자 일한다. 로컬 PC의 원래 폴더·`-wt` 워크트리·`.git/gameblog`(잠금, 대기열, 미리 보기 자리)·R2 키가 없으므로 랜딩 에이전트를 쓰지 않고 **GitHub PR로 반영한다** (2026-12-09 사용자 결정: CI 통과 뒤 자동 병합).

### 세션이 하는 일

1. 지금 브랜치가 `main`이면 `git switch -c claude/<주제>`. 클라우드가 만들어 준 `claude/…` 브랜치면 그대로 쓴다.
2. 고치고, 이 작업에서 바꾼 파일만 경로로 골라 커밋한다.
3. `git push -u origin <브랜치>` 뒤 `main`으로 PR을 연다 (`gh pr create`, 없으면 클라우드 화면의 PR 만들기를 사용자에게 부탁한다). 초안(draft)으로 열면 병합하지 않는다.
4. CI 결과를 사용자에게 알린다. 실패하면 고쳐 같은 브랜치에 다시 push한다 (CI가 다시 돈다). `main`과 부딪혀 병합이 실패하면 `git merge origin/main`으로 풀어 push한다.

`npm run task:*`는 클라우드에서 바로 멈추고 이 절차를 알린다 (`tools/git/task.mjs`).

### 워크플로 (`.github/workflows/pr.yml`)

- **check**: `main`으로 가는 모든 PR에서 `npm ci` → `assets:check` → `npm test` → `build` (배포 워크플로와 같은 검사).
- **merge**: check가 통과하고, PR이 이 저장소의 `claude/` 브랜치에서 왔고, 초안이 아니면 `gh pr merge --merge --match-head-commit <검사한 커밋>`으로 병합 커밋을 남긴다 (M2와 같은 꼴). 그 뒤 브랜치를 지우고 `gh workflow run deploy.yml --ref main`으로 배포한다.
- GitHub 자동 병합(auto-merge)·브랜치 보호는 쓰지 않는다. 워크플로 토큰으로 한 병합은 push 이벤트를 만들지 않아 배포 워크플로가 돌지 않기 때문이다. 저장소 설정을 바꿀 필요도 없다.
- 다른 브랜치 이름의 PR(사람이 연 것 등)은 검사만 하고 병합하지 않는다.

### 로컬 랜딩과 함께

로컬 랜딩 에이전트는 반영할 때마다 `origin/main`을 받아 원래 폴더 `main`을 빨리 감기하고(`catchUpMain`), push가 거절되면 되돌린다. 그래서 PR 병합으로 `main`이 움직여도 따로 맞출 것이 없다. 로컬 세션이 클라우드 브랜치와 부딪히면 각자 자기 길(`task:sync`, `git merge origin/main`)에서 푼다.

### 훅

가드 훅(`tools/git/guardTool.mjs`)은 클라우드에서 원래 폴더 규칙(고치기·커밋 금지), `.claude/launch.json` 규칙, 미리 보기 자리를 두지 않는다. 열쇠 변수(`GAMEBLOG_LAND`, `LANDING_AGENT`), `git add -A`, `main`을 향한 push는 그대로 막는다. git 훅(`.githooks`)은 `npm ci`·`npm install`이 켜며, 로컬 `main`·원격 `main`을 바꾸는 것을 막으므로 클라우드에서도 같은 길로 이끈다.

### 클라우드에서 못 하는 것

- 리소스(그림·모델·영상) 확정: R2 키가 로컬에만 있다 ([rules/assets.md](../../rules/assets.md)). 리소스가 드는 작업은 로컬 세션에서 한다.
- 메인 페이지 미리 보기 그림 다시 찍기와 브라우저 미리 보기 확인: 보이는 모습이 바뀌는 작업은 로컬 세션에서 하거나, PR에 "로컬에서 미리 보기 확인·그림 최신화 필요"라고 적고 사용자에게 알린다.
