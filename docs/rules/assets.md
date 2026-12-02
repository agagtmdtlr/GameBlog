# 리소스 저장소 규칙

로직(코드, 셰이더)은 git에, 리소스(그림, 모델, 영상, 소리, 원본 파일)는 Cloudflare R2에 둔다 (2026-11-29 사용자 요청). 고치는 동안에는 올리지 않고 로컬 시험 자리에서 확인하고, 확정할 때 한 번만 올린다 (2026-12-01 사용자 결정, [plans/assetEditing.md](../plans/assetEditing.md)).

- **관련 분석:** [analysis/assets.md](../analysis/assets.md) (저장소 쪽 구조와 편집 과정), [analysis/r2.md](../analysis/r2.md) (Cloudflare 설정과 운영 절차)
- **사용법:** [assets/README.md](../../assets/README.md)
- **계획과 결정:** [plans/assetStore.md](../plans/assetStore.md), [plans/assetEditing.md](../plans/assetEditing.md)
- **색인:** [docs/README.md](../README.md)

## 규칙

- 리소스 파일을 git에 넣지 않는다. R2에 올리고 바뀐 `assets/manifest.json`만 커밋한다. `tools/assets/repo.test.mjs`(테스트 프로젝트 `repo`, `test:only`도 늘 돌린다)가 git의 리소스 확장자 파일을 막는다.
- 코드는 리소스를 `lib/assets/assetUrl`의 `assetUrl('<이름>')`(글로 받은 이름은 `findAssetUrl`)로 부른다. `?url` 가져오기나 `new URL(…, import.meta.url)`로 리소스를 번들에 넣지 않는다.
- 리소스는 다른 출처(R2)에서 온다. 픽셀이나 바이트를 읽는 곳(텍스처, 캔버스에 그리기)은 `crossOrigin = 'anonymous'`로 불러온다. three.js 로더는 기본값이 그렇다.
- 공개 버킷(`gameblog-assets`)에는 공개해도 되는 결과물만 올린다. `.blend`, 원본 사진 같은 원본은 `--source`로 비공개 버킷(`gameblog-sources`)에 올린다.
- **고치는 동안에는 올리지 않는다.** 파일을 로컬 시험 자리 `D:\AgentD\GameBlog\.assets\local\<이름>.<확장자>`(원래 저장소 폴더 하나를 모든 워크트리가 함께 쓴다)에 두거나 편집기 리소스 칸에서 바꿔 개발 화면에서 보고, 마음에 들면 확정(`npm run assets:promote -- <이름>`)한다.
- **확정·초안·`assets:add`는 작업 브랜치에서만 한다.** 도구가 `main`에서는 거절한다. 원래 폴더(`main`)의 목록이 커밋 안 된 채 바뀌면 다른 세션의 병합이 멈춘다.
- 새 리소스는 `npm run assets:draft -- <이름> <파일>`로 초안을 만들어 코드에서 쓰고, 병합 전에 확정한다. 남은 초안은 테스트(`repo`)와 CI의 `assets:check`가 막는다.
- 사람이 내보내는 공용 시험 자리(`.assets\local\`)는 모든 세션이 함께 본다. 작업 브랜치의 세션·서버(편집기 바꾸기, 화면 찍기, `assets:build`)는 그 브랜치 자리 `.assets\local\@<브랜치>\`에 쓰고, 서버는 브랜치 자리 → 공용 자리 → 캐시 → R2 차례로 찾는다. 공용 자리 파일을 확정하면 그 브랜치 자리로 옮겨진다 ([analysis/gitFlow.md](../analysis/gitFlow.md) M12).
- 병합 전에 이 브랜치 자리에 확정 안 한 파일이 남으면 `task:check`가 멈춘다. 사용자에게 확정할지 묻는다. 병합 뒤 `task:land`가 브랜치 자리의 병합된 파일을 지운다. 공용 자리는 `npm run assets:status -- --prune`으로 지운다.
- 워크트리에 `.assets`를 정션·링크로 걸지 않는다. 도구가 원래 저장소 폴더의 것을 찾아 쓰고, `git worktree remove`는 링크를 따라가 지운다.
- 버킷의 파일은 `npm run assets:gc`로만 지운다 (2026-12-01 사용자 결정, D5를 바꿈). 어떤 커밋·워크트리의 목록도 가리키지 않고 30일 지난 파일만 지우고, 먼저 목록을 보여 준 뒤 `--yes`로 지운다. 이름은 바꾸지 않는다.
- 리소스는 도구(`assets:add`, `assets:promote`)로만 올린다. 대시보드에서 직접 올리면 `Cache-Control`이 붙지 않고 목록과 어긋난다.
- 색·밝기·크기처럼 자주 바꾸는 값은 텍스처에 굽지 않고 `tuning.json`이나 셰이더 값으로 둔다.
- 스크립트로 만드는 리소스는 `tools/assets/builders.mjs`에 등록하고 결과를 로컬 시험 자리에 쓴다 (`assets:build`, `assets:watch`).
- **업로드 키는 저장소 밖에만 둔다** (2026-12-01 사용자 결정). 저장소에는 키 파일 경로를 적은 `r2-keys-path.local`만 두고, 키를 채팅·문서·코드에 쓰지 않는다. 키 이름에 `VITE_`를 붙이지 않는다. `tools/assets/secrets.test.mjs`가 검사한다.
- 공개 주소(`baseUrl`)는 처음에는 r2.dev 개발 주소다 (D1). 도메인으로 옮기면 `baseUrl`과 `index.html`의 `preconnect`를 함께 바꾸고, r2.dev 주소는 켜 둔다.
- 버킷 설정(CORS 출처, 공개 주소, 토큰 범위)을 바꾸면 [analysis/r2.md](../analysis/r2.md)의 "지금 설정"도 고친다.
