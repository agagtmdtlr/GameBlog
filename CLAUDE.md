# GameBlog

three.js로 렌더링하는 3D 플레이 공간 형태의 블로그다.

## 작업 전 문서 확인

1. [docs/README.md](docs/README.md) 색인에서 작업에 해당하는 기능을 찾는다.
2. 있으면 연결된 규칙을 따르고 분석 문서를 활용한다. 코드는 작업에 필요한 파일만 읽는다.
3. 없으면 코드를 분석하고, 결과를 색인 안내에 따라 문서로 남긴다.

코드와 문서가 다르면 코드를 기준으로 판단하고, 같은 변경에서 문서를 고친다.

## 브랜치와 커밋

여러 세션이 이 폴더를 함께 쓴다. `main`에서 직접 작업하지 않는다 (2026-11-21 사용자 결정). 브랜치 만들기·병합·푸시·정리는 병합 대기열 도구(`npm run task:*`)가 차례대로 한다 (2026-12-02 사용자 요청). 구조와 명령은 [docs/analysis/gitFlow.md](docs/analysis/gitFlow.md)에 있다. 훅이 옛 손 절차(원래 폴더에서 `git merge`·`commit`·`push`, 원래 폴더 파일 고치기, `git add -A`)를 막는다.

1. 이 폴더에서 `npm run task:start -- <feature|fix|docs>/<주제>`로 최신 `main`에서 워크트리(`../GameBlog-wt/<주제>`)와 브랜치를 만든다. 이후 모든 일은 그 워크트리 경로에서 한다.
2. 화면을 볼 때는 `preview_start` 직전에 늘 워크트리에서 `npm run task:preview`로 미리 보기 자리를 받고 `preview_start {name: "preview"}`한다. 자리는 하나(포트 25180)라 다른 세션이 쓰고 있으면 "N번째"로 끝나니 조금 뒤 다시 한다 (2026-12-04 사용자 결정). 확인이 끝나면 `preview_stop` 뒤 `npm run task:preview -- --release`로 바로 돌려준다. `.claude/launch.json`은 고치지 않는다. 이 세션만의 실행 설정은 `npm run task:overlay -- launch --arg <값> --env <이름=값>`으로 적고, 모두가 쓸 항목은 `--promote`로 적은 뒤 `task:overlay -- promote`로 워크트리 파일에 반영해 커밋한다.
3. 커밋에는 이 작업에서 바꾼 파일만 경로로 골라 넣는다. 모르는 변경이 보이면 커밋하지 말고 사용자에게 알린다.
4. 다 했으면 워크트리에서 `npm run task:check`(백그라운드로)를 돌린다. 최신 `main`을 병합하고(부딪히면 이 워크트리에서 풀고 커밋한 뒤 다시), 바꾼 곳의 테스트와 `npm run build`를 돌리고 통과를 기록한다. 그다음 `npm run task:land`가 차례를 지켜 `main`에 `--no-ff`로 병합하고 푸시하고 워크트리·브랜치·정션을 정리한다. "N번째 차례"·"반영하는 중"이면 조금 뒤 다시 `task:land`한다. land 전에 자기 미리 보기 서버를 `preview_stop`한다.
   - 콘텐츠(씬·미니 게임)의 보이는 모습이 바뀌면 같은 작업에서 메인 페이지 미리 보기 그림(리소스 `preview/<콘텐츠>`)을 최신 화면으로 다시 찍어(편집기 "미리 보기 자리에") 작업 브랜치에서 `npm run assets:promote`로 R2에 확정한다 (2026-11-29 사용자 요청). 그림·모델·영상 같은 리소스 파일은 git에 넣지 않는다 ([docs/rules/assets.md](docs/rules/assets.md)). 절차는 [docs/analysis/home.md](docs/analysis/home.md)의 "미리 보기 최신화"에 있다.
   - 콘텐츠의 보이는 모습이나 놀이가 바뀌면 `src/home/contents.json`의 그 콘텐츠 `updated`를 작업한 때(`YYYY-MM-DDTHH:mm`)로 고친다. 메인 페이지는 최근에 최신화한 콘텐츠부터 놓는다 (2026-11-29 사용자 요청).
   - 리소스는 로컬 시험 자리(`D:\AgentD\GameBlog\.assets\local\`)에서 고치고, 확정(`assets:promote`·`assets:draft`·`assets:add`)은 작업 브랜치 워크트리에서만 한다 (2026-12-01 사용자 결정). 작업 브랜치의 세션과 그 서버가 쓰는 파일은 그 브랜치 자리(`.assets\local\@<브랜치>\`)에 들어간다. 이 브랜치 자리에 확정 안 한 파일이 남으면 `task:check`가 멈춘다. 그때 사용자에게 확정할지 묻고, 남기기로 하면 `task:check -- --allow-local`. 초안이 남으면 테스트가 막는다.
   - 테스트는 바꾼 곳만 돌린다 (2026-11-28 사용자 결정, 게임·콘텐츠는 서로 독립이다). `task:check`가 바뀐 파일로 고른다: 게임·콘텐츠 폴더 하나면 `test:only <이름>`, 함께 쓰는 코드(`engine/`, `lib/`, `home/`, `content/common/`, 폴더 밖 파일)나 문서만이면 `test:only shared`, 병합 대기열 도구(`tools/git/`)면 `test:only gitflow shared`, 여러 곳이나 테스트 설정이면 `npm test`. 손으로 돌릴 때도 같다. 이름 목록은 `npm run test:only`가 보여 준다. `test:only`는 저장소 검사(`layers`, `repo`)도 늘 함께 돌린다.
5. 작업을 버릴 때는 `npm run task:drop -- [브랜치] [--force]`. 남은 작업·대기·자리·폴더는 `npm run task:status`로 본다. 도구가 멈추며 "사용자에게 알린다"고 하면(원래 폴더의 푸시 안 한 커밋, 원래 폴더의 커밋 안 한 변경이 병합과 겹침 등) 손대지 말고 사용자에게 알린다.
