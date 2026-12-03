# 리소스 git 유입 막기 개발 계획서

> 기준 커밋: `229f805`

리소스 파일(그림, 모델, 영상, 소리, 글꼴, 원본 파일, 큰 데이터)이 지금은 물론 **앞으로도** git에 들어가지 않도록, 막는 시점을 "푸시 뒤"에서 "커밋 전"으로 당기는 계획이다. 리소스를 R2에 두는 구조([analysis/assets.md](../analysis/assets.md))는 그대로 둔다.

- **상태:** 계획. 결정(G1~G5)을 기다린다. 단계 2(늘 도는 `repo` 프로젝트)는 리소스 편집 과정 작업에서 만들었다 (2026-12-01, `tools/assets/repo.test.mjs`). `prepare` 스크립트도 있다(`tools/git/setup.mjs`, 목록 병합 드라이버 등록): 단계 3의 훅 등록은 여기에 더한다.
- **지킬 규칙:** [rules/assets.md](../rules/assets.md), CLAUDE.md의 "브랜치와 커밋"
- **브랜치:** `feature/asset-guard`

## 1. 사용자 요청 (2026-12-01)

1. 리소스(앞으로 추가될 것도 포함)가 git에 들어가지 않도록 조치되어 있는지 검토한다.
2. 구조적 개편이 필요하면 계획을 세운다.

## 2. 지금 상태

### 막는 장치

| 장치 | 언제 | 막는 것 |
|---|---|---|
| `.gitignore` | `git add` | `.assets/`(내려받은 캐시, 빌드 결과 `.assets/build/`), 키 경로 파일, `.env*`. **리소스 확장자는 막지 않는다** |
| `tools/assets/manifest.test.mjs` "git에 리소스 파일이 없다" | 테스트 (`npm test`, `test:only shared`) | `git ls-files`에서 실행 리소스 확장자(png, jpg, webp, glb, mp4, mp3 …)와 blend, fbx, obj, psd, tga, tif |
| GitHub Actions (`deploy.yml`) | `main` 푸시 뒤 | `npm test`가 실패하면 배포만 멈춘다 |
| 규칙 문서·CLAUDE.md | 사람·에이전트가 읽을 때 | 강제력 없음 |

지금 git에 든 파일은 코드·셰이더·문서·JSON뿐이고, 가장 큰 파일은 `package-lock.json`(52KB)이다. 옮기기 전 리소스는 이력에 남아 있다 (약 7MB, 이력은 고쳐 쓰지 않기로 했다. [analysis/assets.md](../analysis/assets.md)의 "결정").

### 실험 (2026-12-01, 버린 워크트리에서)

`src/games/snake/big.png`(3MB), `src/x.ttf`(2KB), `src/huge.json`(base64 5MB)을 커밋해 보았다.

| 단계 | 결과 |
|---|---|
| `git add`, `git commit` | 그대로 됨 (훅 없음) |
| `npm run test:only snake` (CLAUDE.md가 게임 하나만 바꿨을 때 돌리라는 테스트) | **통과**. 저장소 검사는 `shared`에만 있다 |
| `manifest.test.mjs` | `big.png`만 잡음. `x.ttf`, 5MB `huge.json`은 통과 |

### 빈틈

1. **막는 시점이 늦다.** 커밋을 막는 장치가 없고, 테스트가 실패해도 CI는 푸시 뒤에 돈다. 그때는 리소스가 이미 GitHub 이력에 올라가 있다. 이력에서 빼려면 이력을 고쳐 써야 한다.
2. **게임·콘텐츠 하나만 바꾼 작업은 저장소 검사를 안 돈다.** `test:only <이름>`은 그 프로젝트와 `layers`만 돌린다. 새 리소스는 대개 게임·콘텐츠 작업에서 생긴다.
3. **확장자 목록이 닫혀 있다.** 글꼴(ttf, otf, woff, woff2), bmp, ico, mov, m4a, flac, aac, zip, pdf, ktx, basis, dds, usdz, dae, stl, ply, abc 같은 것은 통과한다. 목록에 없는 새 형식도 통과한다.
4. **크기와 내용을 보지 않는다.** 큰 JSON, 데이터 파일, 코드 안의 base64 data URL은 리소스와 같은 문제(이력이 무거워짐)를 만들지만 통과한다.
5. **`.gitignore`가 리소스 확장자를 무시하지 않는다.** `git add <폴더>`가 그 안의 그림을 함께 넣는다.

### 결론

리소스를 R2에 두는 구조는 바꿀 필요가 없다. 바꿀 것은 **검사를 한곳에 모으고, 그 검사를 커밋 전·테스트·CI 세 곳에서 같이 쓰는 것**이다. 지금 검사는 테스트 안에만 있어 다른 곳에서 부를 수 없다.

## 3. 구조

```
tools/assets/guard.mjs        검사 하나: 경로·크기·내용 → 위반 목록 (명령으로도 실행)
   ├─ .githooks/pre-commit    커밋 전: 스테이징한 파일 (node tools/assets/guard.mjs --staged)
   ├─ tools/assets/guard.test.mjs   테스트: git의 모든 파일. test:only를 써도 늘 돈다
   └─ deploy.yml              CI: 빌드 앞 단계 (node tools/assets/guard.mjs --tracked)
.gitignore                    리소스 확장자 무시 (git add 단계에서 먼저 걸러짐)
```

### 검사 기준 (`guard.mjs`)

파일 하나가 아래 중 하나라도 맞으면 위반이다. 위반 메시지는 "`npm run assets:add -- <이름> <파일>`로 R2에 올린다"를 함께 알린다.

| 기준 | 내용 | 잡는 것 |
|---|---|---|
| 확장자 | `FILE_TYPES`(실행 리소스) + 원본·글꼴·압축·문서 형식 목록 (빈틈 3의 확장자 포함) | 알려진 리소스 |
| 내용 | 앞 8KB에 NUL 바이트가 있으면 바이너리 (git의 판단 방식과 같다) | 목록에 없는 새 바이너리 형식 |
| 크기 | 파일 하나가 한도(G2)를 넘음. `package-lock.json`은 예외 | 큰 데이터·텍스트 |
| 인라인 | 코드·HTML·CSS 안에 길이가 한도를 넘는 `data:…;base64,` | 코드에 박아 넣은 그림 |

- 확장자 목록과 `.gitignore`의 패턴은 `guard.mjs`가 기준이고, 테스트가 둘이 맞는지 검사한다.
- 예외가 꼭 필요한 파일(예: 아주 작은 아이콘)은 `guard.mjs`의 예외 목록에 경로와 까닭을 적는다. 예외를 더하는 것도 커밋으로 남는다.

### 커밋 전 훅

- 훅 파일은 저장소의 `.githooks/`에 두고, `package.json`의 `prepare` 스크립트가 `git config core.hooksPath .githooks`를 설정한다. `npm ci`/`npm install`을 하면 켜지고, 워크트리도 같은 설정을 쓴다.
- 훅은 스테이징한 내용(작업 폴더가 아니라 인덱스의 내용)을 검사한다.
- `git commit --no-verify`로 건너뛸 수 있다. 그래서 테스트와 CI에서 한 번 더 막는다.

### 테스트와 CI

- `guard.test.mjs`는 `layers`처럼 `test:only`가 늘 함께 돌리는 프로젝트(`repo`)에 둔다. 지금 `manifest.test.mjs`의 "git에 리소스 파일이 없다"는 여기로 옮긴다.
- `deploy.yml`의 `npm ci` 바로 뒤에 `node tools/assets/guard.mjs --tracked`를 둔다. 빠르게 실패하고 원인이 로그 첫머리에 보인다.

## 4. 개발 단계

| 단계 | 내용 | 테스트 |
|---|---|---|
| 1 | `tools/assets/guard.mjs` (기준 네 가지, `--staged`/`--tracked`/경로 인자), `guard.test.mjs` (기준별 사례, 지금 저장소 통과) | `shared` |
| 2 | `repo` 테스트 프로젝트를 만들어 `test:only`가 늘 돌리게 하고, 저장소 검사를 옮긴다 (`tools/test/only.mjs`, `vite.config.ts`) | `npm test`, `test:only snake`로 확인 |
| 3 | `.githooks/pre-commit`, `prepare` 스크립트. 버린 워크트리에서 png·글꼴·큰 JSON 커밋이 막히는지, 보통 커밋은 되는지 확인 | 수동 (위 실험 다시) |
| 4 | `.gitignore`에 리소스 확장자 (G3) | `guard.test.mjs`가 목록 일치 검사 |
| 5 | `deploy.yml`에 검사 단계 | CI 한 번 |
| 6 | 문서: [rules/assets.md](../rules/assets.md)(검사 기준, 예외 넣는 법), [analysis/assets.md](../analysis/assets.md), [analysis/r2.md](../analysis/r2.md) 문제 해결, CLAUDE.md의 테스트 문단(`repo`가 늘 돈다), 색인 | - |
| 7 | (G4) GitHub 푸시 규칙 설정 확인 | 수동 |

## 5. 결정

| 번호 | 정할 것 | 제안 | 까닭 |
|---|---|---|---|
| G1 | 커밋 전 훅을 둘지 | 둔다 (`.githooks/` + `prepare`) | 이력에 들어가기 전에 막는 유일한 단계다. 의존성(husky 등)을 더하지 않아도 된다 |
| G2 | 파일 하나의 크기 한도와 base64 한도 | 파일 256KB, base64 8KB | 지금 가장 큰 코드·문서는 52KB다. 넘는 텍스트는 대개 데이터라 R2에 둘 감이다. 한도는 상수 하나라 나중에 바꾸기 쉽다 |
| G3 | `.gitignore`에 리소스 확장자를 넣을지 | 넣는다 | `git add <폴더>`가 처음부터 리소스를 건너뛴다. 대신 `git status`에 안 보이므로 `assets:add`를 잊기 쉬운데, 쓰는 코드가 `assetUrl`의 타입 검사에 걸려 알 수 있다 |
| G4 | GitHub 서버 쪽 푸시 규칙(파일 확장자·크기 제한 룰셋) | 쓸 수 있으면 켠다. 사용자가 저장소 설정 → Rules → Rulesets에서 "push ruleset"이 보이는지 확인 | 훅을 건너뛰어도 서버가 받지 않는다. 요금제·저장소 종류에 따라 없을 수 있어 확인이 필요하다 |
| G5 | 이미 이력에 있는 리소스(약 7MB) | 그대로 둔다 (이전 결정 유지) | 이력을 고쳐 쓰면 여러 세션·워크트리가 모두 다시 받아야 한다. 7MB는 부담이 작다 |

## 6. 이번 범위가 아닌 것

- 코드가 리소스를 `?url`·`new URL(…, import.meta.url)`로 부르는 것을 막는 검사. 파일이 git에 없으면 CI 빌드가 실패해 이미 드러나고, 리소스가 git에 들어가지는 않는다.
- 쓰지 않는 R2 파일 정리 ([analysis/assets.md](../analysis/assets.md)의 `assets:gc`).
