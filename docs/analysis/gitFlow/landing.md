# 브랜치·병합 대기열: 랜딩 에이전트

[gitFlow.md](../gitFlow.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

## 랜딩 에이전트 (M15~M19)

`npm run task:enqueue`(`tools/git/agent.mjs`의 `enqueueTask`)가 이 워크트리의 브랜치를 랜딩 대기열(`land-queue.json`)에 넣는다. 커밋 안 한 변경이 있거나 `main`과 다른 것이 없으면 거절한다. 그다음:

- 잠금(`lock`)이 비었으면 이 명령이 **에이전트가 되어 대기열을 끝까지 비운다** (자기 것만이 아니라 앞뒤의 다른 브랜치도). 상주 프로세스가 아니다 (M1, M15).
- 자기 브랜치를 push한 뒤 다음 차례가 기다리는 명령(`--no-wait` 아님)의 것이면 거기서 잠금을 놓는다. 그 명령이 5초 안에 잠금을 이어받는다. 넣기만 한 차례는 끝까지 대신 처리한다.
- 다른 명령이 에이전트이면 자기 결과(`results/<브랜치>.json`)가 나올 때까지 5초마다 본다. 그 에이전트가 죽으면 잠금이 풀리고(죽은 pid는 바로, 아니면 30분 안 움직이면) 기다리던 명령이 이어받는다. `--no-wait`이면 넣기만 하고 75로 끝난다.
- 결과가 반영됨(`verified: false`, push까지 끝남)이면 **잠금 밖에서** 아래 5~7단계(반영 확인, `verifyLanding`)를 하고 결과를 고쳐 쓴 뒤 자기 워크트리를 정리한다. `--no-wait`으로 넣은 세션은 나중에 `enqueue`를 다시 치면 이 확인을 한다. 다른 세션의 워크트리는 에이전트가 지우지 않는다 (그 세션 프로세스가 폴더를 쥐고 있을 수 있다). 그 세션이 결과를 보거나 `enqueue`를 다시 치면 정리된다.
- 종료 코드: 반영됨 0, 반영 안 함(`conflict`·`check-failed`·`blocked`) 1, 아직 대기 75.

에이전트는 잠금 안에서 브랜치 하나씩 1~4단계를 하고, 단계마다 잠금의 `at`과 지금 단계를 고쳐 쓴다. 5~7단계는 잠금 밖이다 (M19, 2026-12-09 사용자 결정: push 뒤 단계가 다음 브랜치를 건마다 2분쯤 붙잡았다):

1. **따라잡기:** fetch, 원래 폴더 `main` 빨리 감기. 이미 `main`에 든 브랜치면 `already`.
2. **rebase:** 그 브랜치의 **워크트리에서** `git rebase --empty=drop main` (M17). 세션은 넣은 뒤 그 워크트리를 고치지 않는다.
   - 부딪힌 파일이 모두 `.md`이고, 충돌 덩이마다 공통 조상 쪽이 비었으면(양쪽이 같은 자리에 줄을 덧붙이기만 함) `git merge-file --union`으로 **main 쪽 다음 브랜치 쪽** 차례로 둘 다 살려 풀고 이어 간다. 문서 색인 표에 두 세션이 행을 더한 경우다.
   - 그 밖의 충돌이면 `rebase --abort`로 브랜치를 그대로 돌려 두고, 파일마다 양쪽(공통 조상부터 main 쪽·브랜치 쪽)에서 그 파일을 바꾼 커밋 요약을 결과에 남긴다 (`conflict`). 세션이 `task:sync`로 풀고 다시 넣는다.
3. **check:** `checkTask({ serial: true, reuse: true })`. 같은 `HEAD`·`main`으로 통과한 기록이 있으면(세션이 미리 check를 돌렸고 rebase가 아무것도 안 바꿈) 그것을 쓴다. 테스트는 `gitflow`를 돌릴 때만 하나씩, 문서만 바뀌었으면 빌드를 건너뛴다. 실패하면 `check-failed`, push하지 않는다.
4. **병합·push:** `mergeAndPush`. check 기록이 지금 `HEAD`·`main`의 것인지 보고, `merge-tree`로 충돌 확인, 원래 폴더의 커밋 안 한 변경이 이 병합과 겹치면 멈춤(M3), `git merge --no-ff`(M2), `git push origin main`. 푸시가 거절되면 `reset --keep`으로 되돌린다. 단계마다 종료 코드를 보고 다음으로 간다 (테스트와 push를 한 줄로 잇지 않는다). 여기서 결과(`landed`, `verified: false`, 열어 볼 주소 `pages`)를 쓰고 다음 브랜치로 간다.
5. **배포 (잠금 밖):** `gh run list --workflow deploy.yml --commit <병합 커밋>`으로 워크플로를 찾아(최대 3분) `gh run watch --exit-status`, 결론을 `gh run view`로 읽는다. 배포는 `cancel-in-progress`라 뒤 push에 밀려 `cancelled`가 될 수 있다. 그러면 main의 가장 새 배포(이 커밋을 담는다)를 기다리고 결과에 `supersededBy`를 남긴다. `gh`가 없으면 `skipped`.
6. **사이트 (잠금 밖):** 배포가 `success`면 Playwright(Chromium, 화면 없이, WebGL은 SwiftShader)로 배포된 주소를 1280×800으로 열고 5초 기다려 스크린샷을 `.git/gameblog/landing/`에 찍는다 (M18). 사이트 주소는 `GAMEBLOG_SITE_URL` → `site.json` → `gh api repos/{owner}/{repo}/pages`. 캐시를 피하려고 `landing=<커밋>`을 붙인다. 열어 볼 주소(최대 3개)의 차례:
   - 워크트리의 `.landing.json` (`{ "pages": ["?game=chess", ""] }`, git 무시)
   - 커밋 메시지의 `Landing-Page: ?scene=planet` 줄
   - 바뀐 게임 폴더 `?game=<id>`, 씬 폴더 `?scene=<id>` (id는 `index.ts`의 `id`)
   - 메인 페이지 (`''`)

   문제로 보는 것: 열리지 않음, HTTP 400 이상, 페이지 예외(`pageerror`), 한 가지 색뿐인 화면(64×64로 줄여 색 범위가 8 미만). 콘솔 오류는 경고로만 둔다. **문제가 보여도 main을 되돌리지 않고 결과·기록·명령 출력으로 알린다** (2026-12-05 사용자 결정: 스크린샷으로 "변경이 보이는지"를 기계가 판단하면 잘못 되돌리기 쉽다).
7. **랜딩 기록 (잠금 밖):** git 밖 `.git/gameblog/landing/log.md`에 `| 시각 | 브랜치 | 커밋 | 배포(CI) | 사이트 | 스크린샷 |` 한 줄을 덧붙인다. 커밋·push 하지 않는다 (원래 폴더의 git은 잠금을 쥔 에이전트가 쓰고 있을 수 있다). 2026-12-09 전 기록은 저장소의 `docs/landing-log.md`에 있다.

결과 `status`: `landed`, `already`, `conflict`, `check-failed`, `blocked`(워크트리 없음·커밋 안 한 변경·원래 폴더 문제 등 `TaskError`), `error`(예상 못 한 예외).

**Playwright**: 개발 의존성 `playwright`와 Chromium(`npx playwright install chromium`, 사용자 폴더의 `ms-playwright/`)이 원래 폴더에 있어야 한다. 없으면 사이트 확인은 "확인 못 함"으로 기록한다. CI(`npm ci`)는 브라우저를 받지 않는다.
