# 리소스 저장소 분석

> 기준 커밋: `6129172` + `feature/asset-editing` (2026-12-01). 규칙은 [rules/assets.md](../rules/assets.md), 사용법은 [assets/README.md](../../assets/README.md), Cloudflare 쪽 설정과 운영 절차(토큰 바꾸기, 도메인으로 옮기기, 비용, 문제 해결)는 [analysis/r2.md](r2.md)에 있다. 결정 D1~D5(저장소 분리, 2026-11-29)와 E1~E8(편집 과정, 2026-12-01)은 맨 아래 "결정"에 있다.

리소스 파일은 Cloudflare R2에 내용 해시 이름(`<SHA-256>.<확장자>`)으로 있고, git에는 이름 → 해시 이름 목록(`assets/manifest.json`)만 있다. 배포본은 목록을 번들에 넣어 R2 공개 주소에서 받는다. 고치는 동안에는 올리지 않고 원래 저장소 폴더의 로컬 시험 자리(`.assets/local/`)에서 개발 서버로 확인한 뒤, 확정할 때 한 번 올린다.

## 흐름

```
고치기:     Blender·편집기·assets:build ──▶ <원래 폴더>/.assets/local/<이름>.<확장자>   (올리지 않음)
확정:       assets:promote <이름> (작업 브랜치) ──▶ .assets/<해시>.<확장자> (캐시) ──▶ R2 버킷 (키 필요)
                                              └─▶ assets/manifest.json (커밋)
새 리소스:  assets:draft <이름> <파일> ──▶ 로컬 자리 + 목록에 { draft, kind, ext }  (병합 전에 확정)
바로 올리기: assets:add <이름> <파일> ──▶ 캐시 + R2 + 목록

브라우저: assetUrl('<이름>') ─ 배포본 ─▶ baseUrl + <해시 이름>        (R2 공개 주소, CORS, 초안이면 오류)
                              └ 개발 ──▶ /__assets/<이름>.<확장자>
                                          ├ 로컬 자리에 있으면 그 파일      (no-store, X-Asset-Source: local)
                                          ├ 캐시에 있으면 그 파일           (no-cache, X-Asset-Source: cache)
                                          └ 없으면 R2에서 받아 해시 확인 → 캐시에 넣고 내줌
```

## 파일

| 파일 | 하는 일 |
|---|---|
| `assets/manifest.json` | `baseUrl`, 실행 리소스(`assets`: `file`, `bytes`, `kind`. 초안은 `draft`, `kind`, `ext`), 원본(`sources`: `file`, `bytes`, `name`) |
| `.gitattributes` | `assets/manifest.json merge=asset-manifest` (병합 드라이버) |
| `src/lib/assets/assetUrl.ts` | `assetUrl(id)`(이름을 타입 검사), `findAssetUrl(id)`·`assetEntryOf(id)`(글로 받은 이름), `assetExtension`, `ASSET_ID_PATTERN`. 개발에서는 `/__assets/<이름>.<확장자>`를 주고, 쓴 이름을 `usedAssetIds()`에 모은다 |
| `src/lib/assets/devBadge.ts` | 개발 화면 왼쪽 아래 "로컬 리소스" 표시 (`/__assets/_status`로 이 페이지가 쓰는 로컬 파일을 본다). `main.ts`가 개발에서만 불러온다 |
| `src/editor/assetsSection.ts` | 편집기 아래쪽 "리소스" 칸: 이 페이지가 쓰는 리소스, 바꾸기(파일 고르기·끌어 놓기)·되돌리기·확정 버튼. `main`에서는 확정을 끈다 |
| `tools/assets/paths.mjs` | `REPO_ROOT`, `mainCheckoutRoot`, `currentBranch`, `assertWorkBranch`(`main`·브랜치 아님 거절), `assetHome`(원래 폴더의 `.assets`, 환경 변수 `GAMEBLOG_ASSET_HOME`) |
| `tools/assets/manifest.mjs` | 목록 형식 검사(초안 포함), 해시 이름, 확장자별 종류·Content-Type, `draftEntry`·`draftIds`, `formatManifest`, 개발 경로 `/__assets/` |
| `tools/assets/local.mjs` | 로컬 시험 자리 읽고 쓰기(`listLocal`, `findLocal`, `writeLocal`(임시 파일 → 이름 바꾸기), `removeLocal`), 상태 `localState` |
| `tools/assets/cli.mjs` | `add`, `draft`, `promote`, `status [--prune]`, `push`, `pull [--source]`, `check`(초안이 있으면 실패), `gc`, `build`, `watch` |
| `tools/assets/gc.mjs` | 모든 커밋(`git log --all --reflog`)과 모든 워크트리의 목록이 가리키는 파일을 모으고, 그 밖의 오래된 버킷 파일을 고른다 |
| `tools/assets/mergeManifest.mjs` | 병합 드라이버. 이름별 3방향 병합, 같은 이름을 양쪽이 다르게 바꾸면 충돌 |
| `tools/assets/builders.mjs` | 스크립트로 만드는 리소스: `character`(Blender, `tools/blender/build_character.py --out`), `astronaut-sticker`(Python, 원본 `astronaut-source`). `.assets/build/`에서 만들어 로컬 자리에 쓴다 |
| `tools/assets/r2.mjs` | 키 파일 찾기(환경 변수 → 경로 파일 → 원래 저장소의 경로 파일 → `~/.gameblog/r2-keys.env`, 경로가 폴더면 그 안의 `r2-keys.env`), git 안의 키 파일 거절, S3 호환 API(`aws4fetch`: `put`, `head`, `get`, `list`, `remove`) |
| `tools/assets/vitePlugin.mjs` | 개발 서버의 `/__assets/` (아래 "개발 서버") |
| `tools/git/setup.mjs` | 병합 드라이버를 git 설정에 등록한다. `npm install`의 `prepare`가 돌린다 |
| `tools/assets/repo.test.mjs` | 테스트 프로젝트 `repo` (`test:only`도 늘 돌린다): git에 리소스 파일 없음, 남은 초안 없음, `index.html`의 `preconnect` |
| `tools/assets/*.test.mjs` | 목록 형식, 로컬 자리, 개발 서버(실제 http 서버), CLI(임시 git 저장소, 가짜 저장소), gc, 병합 드라이버(실제 `git merge`), 키 파일 규칙 |

## 리소스 폴더 `.assets/`

원래 저장소 폴더(`D:\AgentD\GameBlog\.assets`) 하나를 모든 워크트리가 함께 쓴다 (E1). git이 무시한다.

| 자리 | 담는 것 |
|---|---|
| `.assets/<해시>.<확장자>` | R2에서 받았거나 올린 파일의 캐시. 받을 때 해시를 확인한다 |
| `.assets/local/<이름>.<확장자>` | 공용 시험 자리. 사람이 내보내는 곳. 이름 하나에 확장자 하나만 둔다 |
| `.assets/local/@<브랜치>/<이름>.<확장자>` | 브랜치 자리 (M12). 작업 브랜치의 세션·서버가 쓴다. 서버는 브랜치 → 공용 → 캐시 → R2 차례로 찾는다 (`X-Asset-Source: local-branch`) |
| `.assets/sources/<이름>/<원래 이름>` | `pull --source`로 꺼낸 원본 |
| `.assets/build/@<브랜치>/<이름>/` | 빌더가 만드는 중간 파일 (브랜치마다) |

워크트리에 `.assets`를 정션으로 걸지 않는다. 도구가 `git rev-parse --git-common-dir`로 원래 폴더를 찾는다. 정션을 걸면 `git worktree remove`가 그 안을 지운다.

## 로컬 상태 (`assets:status`)

| 상태 | 뜻 |
|---|---|
| `unlisted` | 목록에 없는 이름. `assets:draft`로 목록에 넣는다 |
| `draft` | 목록에 초안으로 있다. 확정 전 |
| `changed` | 목록의 파일과 내용이 다르다. 확정하면 올라간다 |
| `promoted` | 목록의 파일과 같다 (확정했다). `merged`이면 `main`의 목록도 같아 `--prune`이 지운다 |

`--prune`은 `main`의 목록(`git show main:assets/manifest.json`)과 같은 로컬 파일만 지운다. 아직 병합하지 않은 작업의 파일은 남는다. 상태는 자리(`[브랜치]`·`[공용]`), 다른 브랜치 자리 수, 이름 꼴이 아닌 모르는 파일을 함께 보여 준다. `task:enqueue`(반영됨)·`task:drop`이 그 브랜치 자리의 병합된 파일을 지우고(`pruneBranchAssets`), `task:check`는 확정 안 한 파일이 있으면 멈춘다(`branchAssetsPending`). 구조는 [analysis/gitFlow.md](gitFlow.md).

## 개발 서버

`vite.config.ts`의 `assetStore()` 플러그인. 배포본에는 들어가지 않는다.

| 요청 | 하는 일 |
|---|---|
| `GET /__assets/<이름>.<확장자>` | 로컬 자리 → 캐시 → R2에서 받아 캐시에 넣고 내준다 (E6). 같은 출처라 CORS가 필요 없고 휴대폰(`--host`)에서도 된다. 로컬 파일이 목록의 종류와 다르면 409 |
| `GET /__assets/_status` | 로컬 파일 목록과 상태, 지금 브랜치 |
| `PUT /__assets/_local/<이름>.<확장자>` | 편집기가 바꾼 파일을 로컬 자리에 쓴다 (200MB까지, 목록에 있는 이름만) |
| `DELETE /__assets/_local/<이름>` | 로컬 파일을 지워 목록의 버전으로 돌아간다 |
| `POST /__assets/_promote/<이름>` | 확정 (`assets:promote`와 같다, 작업 브랜치에서만) |

- 쓰는 요청(`PUT`, `DELETE`, `POST`)은 로컬 페이지의 요청만 받는다 (`tools/tuning/save.mjs`의 `isLocalRequest`).
- 로컬 자리가 바뀌면 페이지를 다시 불러온다. 편집기가 쓴 파일은 2초 동안 무시하고(편집기가 알아서 다시 불러온다), `.tmp`와 폴더 생김·지움도 무시한다.

## 병합 드라이버

`assets/manifest.json`을 두 브랜치가 고치면 git의 줄 단위 병합 대신 `tools/assets/mergeManifest.mjs`가 이름별로 합친다 (E7).

- 한쪽만 바꾼 이름은 그쪽을, 양쪽이 같게 바꾼 이름은 그대로 쓴다.
- 양쪽이 같은 이름을 다르게 바꾸면 충돌로 멈춘다. 하나를 고르고 `assets:promote`를 다시 한다. 두 파일 모두 버킷에 남는다.
- 등록은 `npm install`(`prepare` → `tools/git/setup.mjs`)이 한다. 설정은 저장소의 `.git/config`에 있어 워크트리도 함께 쓴다.

## 정리 (`assets:gc`)

버킷 파일을 지우는 유일한 명령이다 (E5, 예전 D5 "지우지 않는다"를 바꿈).

1. `git fetch`로 원격 브랜치를 받는다.
2. 모든 커밋(`--all --reflog`)의 목록과 모든 워크트리의 지금 목록 파일이 가리키는 파일을 모은다.
3. 두 버킷에서 그 밖의 파일 중 마지막으로 바뀐 지 `--days`(기본 30)일 지난 것을 고른다.
4. `--yes`가 없으면 목록만 보여 준다.

## 리소스 목록 (2026-12-01)

| 이름 | 종류 | 쓰는 곳 | 만드는 법 |
|---|---|---|---|
| `character` | glb | `content/common/character/characterGraphics.ts` (`GLTFLoader`) | `assets:build -- character` (Blender) |
| `astronaut-sticker` | png | `content/planet/index.ts` (`loadBillboardImage`, `crossOrigin`) | `assets:build -- astronaut-sticker` |
| `preview/<콘텐츠>` | jpg, svg | `home/contents.json`의 `preview` → `home/previewMedia.ts`, `home/handheldPage.ts`(픽셀을 읽어 `crossOrigin`) | 편집기 "미리 보기 자리에" |
| `handheld/boot-shot` | webp | `home/handheldPage.ts` 로딩 화면 정면샷 | 직접 |
| `sponza/model` | glb | `content/sponza/graphics/sponzaLayer.ts` (`GLTFLoader`) | `assets:build -- sponza/model` (원본 `sponza-source`, [sponza.md](sponza.md)) |
| 원본 `sponza-source` | zip | `tools/sponza/pack_sponza.py`의 입력 (Khronos glTF Sponza 폴더) | 직접 |
| 원본 `astronaut-source` | png | `tools/sticker/make_astronaut_sticker.py`의 입력 | 직접 |

## 응답 헤더

`assets:check`가 확인한다. 2026-12-01에 r2.dev 주소와 배포본(`dc608cf`, GitHub Pages)에서 확인한 값이다.

| 헤더 | 값 |
|---|---|
| `Access-Control-Allow-Origin` | 요청 출처가 CORS 정책(`agagtmdtlr.github.io`, `localhost:5173·5174·4173`)에 있으면 그 출처, 아니면 없음 |
| `Cache-Control` | `public, max-age=31536000, immutable` (올릴 때 객체 메타데이터로 붙임) |
| `Content-Type` | 확장자별 (`model/gltf-binary`, `image/png` 등) |

## 결정

계획서(저장소 분리 `plans/assetStore.md`, 편집 과정 `plans/assetEditing.md`)는 끝나서 지웠다 (2026-12-04). 코드 주석이 부르는 번호만 남긴다. 배경은 git 기록에 있다.

| 번호 | 정한 것 |
|---|---|
| D1 | 공개 주소는 버킷의 `r2.dev`로 시작한다 (도메인 비용). 옮길 때는 `baseUrl`과 `preconnect`만 바꾼다 |
| D2 | 원본 파일은 공개하지 않는 버킷 `gameblog-sources`에 `--source`로 올린다 |
| D3 | 리소스는 미리 보기까지 모두 R2로 옮긴다. `src/`에 바이너리를 두지 않는다 |
| D4 | 업로드는 사용자 PC에서만(저장소 밖 키 파일). CI는 목록만으로 빌드한다 |
| D5 | 이전 커밋의 리소스는 지우지 않는다. E5가 `assets:gc`로 바꿈 |
| E1 | 로컬 시험 자리·캐시는 원래 폴더의 `.assets/` 하나를 모든 워크트리가 함께 쓴다. 세션이 쓰는 파일은 브랜치 자리 `@<브랜치>/` ([gitFlow.md](gitFlow.md) M12) |
| E2 | 새 리소스는 목록의 `draft` 항목으로 먼저 쓰고, 테스트·`assets:check`가 남은 초안을 막는다 |
| E3 | 확정한 로컬 파일은 병합 뒤 `assets:status --prune`이 `main` 목록과 같은 것만 지운다 |
| E4 | 편집기 "확정" 버튼은 개발 서버가 바로 올린다 (로컬 요청만) |
| E5 | 버킷 파일 지우기는 `assets:gc`로만: 어느 커밋도 가리키지 않고 30일 지난 것, 먼저 보여 준 뒤 `--yes` |
| E6 | 개발 서버는 R2 리소스를 받아서 같은 출처로 내준다 (휴대폰 확인, 오프라인) |
| E7 | `manifest.json`은 이름별 병합 드라이버로 합친다 (`prepare`가 등록) |
| E8 | CI는 빌드 전에 `assets:check`를 돌린다 |
