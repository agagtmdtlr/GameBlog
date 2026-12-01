# GameBlog

three.js로 렌더링하는 3D 플레이 공간 형태의 블로그다.

## 작업 전 문서 확인

1. [docs/README.md](docs/README.md) 색인에서 작업에 해당하는 기능을 찾는다.
2. 있으면 연결된 규칙을 따르고 분석 문서를 활용한다. 코드는 작업에 필요한 파일만 읽는다.
3. 없으면 코드를 분석하고, 결과를 색인 안내에 따라 문서로 남긴다.

코드와 문서가 다르면 코드를 기준으로 판단하고, 같은 변경에서 문서를 고친다.

## 브랜치와 커밋

여러 세션이 이 폴더를 함께 쓴다. `main`에서 직접 작업하지 않는다 (2026-11-21 사용자 결정).

1. 작업을 시작할 때 최신 `main`에서 작업 브랜치를 만든다. 이름은 `feature/<주제>`, `fix/<주제>`, `docs/<주제>` 꼴로 짓는다.
2. 이 폴더에서 브랜치를 바꾸면 다른 세션의 파일이 바뀌므로, 작업 브랜치는 `git worktree add ../GameBlog-wt/<주제> -b <브랜치> main`으로 따로 체크아웃해서 작업한다.
3. 커밋에는 이 작업에서 바꾼 파일만 경로로 골라 넣는다. `git add -A`, `git add .`는 쓰지 않는다. 모르는 변경이 보이면 커밋하지 말고 사용자에게 알린다.
4. 작업이 끝나면 작업 브랜치에서 테스트와 `npm run build`를 통과시킨 뒤, 이 폴더(`main`)에서 `git merge --no-ff <브랜치>`로 병합하고 `git push origin main`으로 푸시한다.
   - 콘텐츠(씬·미니 게임)의 보이는 모습이 바뀌면 같은 작업에서 메인 페이지 미리 보기 그림(리소스 `preview/<콘텐츠>`)을 최신 화면으로 다시 찍어(편집기 "미리 보기 자리에") 작업 브랜치에서 `npm run assets:promote`로 R2에 확정한다 (2026-11-29 사용자 요청). 그림·모델·영상 같은 리소스 파일은 git에 넣지 않는다 ([docs/rules/assets.md](docs/rules/assets.md)). 절차는 [docs/analysis/home.md](docs/analysis/home.md)의 "미리 보기 최신화"에 있다.
   - 콘텐츠의 보이는 모습이나 놀이가 바뀌면 `src/home/contents.json`의 그 콘텐츠 `updated`를 작업한 때(`YYYY-MM-DDTHH:mm`)로 고친다. 메인 페이지는 최근에 최신화한 콘텐츠부터 놓는다 (2026-11-29 사용자 요청).
   - 리소스는 로컬 시험 자리(`D:\AgentD\GameBlog\.assets\local\`)에서 고치고, 확정(`assets:promote`·`assets:draft`·`assets:add`)은 작업 브랜치 워크트리에서만 한다 (2026-12-01 사용자 결정). 병합 전에 `npm run assets:status`로 이 작업의 리소스가 로컬에 남았는지 보고, 남았으면 사용자에게 확정할지 묻는다. 초안이 남으면 테스트가 막는다.
   - 테스트는 바꾼 곳만 돌린다 (2026-11-28 사용자 결정, 게임·콘텐츠는 서로 독립이다). 게임·콘텐츠 폴더 하나(`src/games/<이름>/`, `src/content/<이름>/`)만 바꿨으면 `npm run test:only <이름>`, 함께 쓰는 코드(`engine/`, `lib/`, `home/`, `content/common/`, 폴더 밖 파일)를 바꿨으면 `npm run test:only shared`, 여러 곳에 걸치거나 테스트 설정을 바꿨으면 `npm test`(전부). 이름 목록은 `npm run test:only`가 보여 준다. `test:only`는 저장소 검사(`layers`, `repo`)도 늘 함께 돌린다.
5. 병합하고 푸시한 뒤에는 `git worktree remove`로 작업 폴더를 지우고 작업 브랜치를 삭제한다. 리소스를 확정했으면 이 폴더에서 `npm run assets:status -- --prune`으로 병합된 로컬 파일을 지운다.
