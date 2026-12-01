# 리소스 목록

텍스처, 모델, 영상, 소리, 원본 파일(`.blend`, 원본 사진)은 git에 넣지 않고 Cloudflare R2에 둔다.
git에는 이 폴더의 `manifest.json`(리소스 이름 → 해시 이름)만 둔다.

- 규칙: [docs/rules/assets.md](../docs/rules/assets.md)
- 저장소 쪽 구조와 편집 과정: [docs/analysis/assets.md](../docs/analysis/assets.md)
- Cloudflare 설정, 하는 일별 절차, 토큰 바꾸기, 비용, 문제 해결: [docs/analysis/r2.md](../docs/analysis/r2.md)
- 계획과 결정의 까닭: [docs/plans/assetStore.md](../docs/plans/assetStore.md), [docs/plans/assetEditing.md](../docs/plans/assetEditing.md)

## 목록 (`manifest.json`)

| 칸 | 뜻 |
|---|---|
| `baseUrl` | 공개 버킷 주소. `/`로 끝난다 |
| `assets.<이름>` | 실행 중에 불러오는 리소스. `file`(`<SHA-256>.<확장자>`), `bytes`, `kind`(`texture`, `model`, `video`, `audio`). 아직 올리지 않은 초안은 `{ "draft": true, "kind", "ext" }` |
| `sources.<이름>` | 원본 파일. 공개하지 않는 버킷에 있다. `file`, `bytes`, `name`(원래 파일 이름) |

이름은 영문 소문자·숫자·`-`이고 `/`로 묶을 수 있다 (예: `character`, `preview/meadow`). 직접 고치지 않고 아래 명령으로 바꾼다. 여러 브랜치가 고친 목록은 병합 드라이버(`tools/assets/mergeManifest.mjs`)가 이름별로 합친다.

## 고치는 과정

고치는 동안에는 R2에 올리지 않는다. **로컬 시험 자리**에서 보고, 마음에 들면 **확정**한다.

```
1. 파일을 로컬 시험 자리에 둔다      D:\AgentD\GameBlog\.assets\local\<이름>.<확장자>
   (Blender에서 바로 내보내기, 편집기 리소스 칸에서 바꾸기·화면 찍기, npm run assets:build)
2. 개발 서버가 R2 대신 그 파일을 쓴다. 파일이 바뀌면 페이지를 다시 불러오고, 화면 왼쪽 아래에 "로컬 리소스"를 띄운다
3. 작업 브랜치 워크트리에서 확정      npm run assets:promote -- <이름>   (편집기 리소스 칸의 "확정"도 같다)
   → R2에 한 번 올리고 assets/manifest.json을 고친다. 이 파일을 커밋한다
4. 병합·푸시 뒤                       npm run assets:status -- --prune   (병합된 로컬 파일 지우기)
```

- 로컬 시험 자리는 원래 저장소 폴더의 `.assets/local/` 하나다. 워크트리에서 돌린 개발 서버와 명령도 같은 곳을 쓴다. 그래서 워크트리를 지워도 고치던 파일이 남고, 어느 개발 서버든 같은 파일을 보여 준다.
- 경로가 리소스 이름이다 (`preview/meadow.jpg` → `preview/meadow`). 확장자는 목록과 달라도 되지만 종류(그림, 모델…)는 같아야 한다.
- 확정은 `main`에서는 안 된다 (원래 폴더의 목록이 커밋 안 된 채 바뀌면 다른 세션의 병합이 멈춘다).
- 새 리소스는 `npm run assets:draft -- <이름> <파일>`로 초안을 만든다. 목록에 이름이 생겨 코드에서 `assetUrl('<이름>')`을 쓸 수 있고, 개발 서버는 로컬 파일을 내준다. 초안이 남아 있으면 테스트와 배포가 막히므로 병합 전에 확정한다.

## 명령

```
npm run assets:status [-- --prune]             로컬 시험 자리의 상태 (--prune: main에 병합된 로컬 파일 지우기)
npm run assets:promote -- <이름> [이름...]      확정: 로컬 파일을 올리고 목록을 고친다 (--all: 고친 것 전부)
npm run assets:draft -- <이름> <파일>           새 리소스 초안 (로컬 자리에 넣고 목록에 초안 항목)
npm run assets:build -- <이름>                  스크립트로 만들어 로컬 자리에 넣기 (tools/assets/builders.mjs)
npm run assets:watch -- <이름>                  입력이 바뀔 때마다 다시 만들기
npm run assets:add -- <이름> <파일>             로컬 시험 없이 바로 올리고 목록 고치기
npm run assets:add -- <이름> <파일> --source    원본 파일 더하기·바꾸기
npm run assets:push                             캐시에는 있는데 R2에 없는 파일 올리기
npm run assets:pull [-- --source]               목록의 파일을 캐시로 받기 (--source: 원본을 .assets/sources/<이름>/에 꺼내기)
npm run assets:check                            공개 주소의 파일·CORS·캐시 헤더, 남은 초안 확인 (CI도 돌린다)
npm run assets:gc [-- --days 30] [-- --yes]     어떤 커밋도 가리키지 않는 오래된 버킷 파일 정리 (--yes 없이는 보여 주기만)
```

- 올리기(`add`, `promote`, `push`, `pull --source`, `gc`)에는 R2 키가 필요하다. 키는 **저장소 밖의 키 파일**에만 둔다 (2026-12-01 사용자 결정, 실수로라도 git에 들어가지 않게). 아래 "키 파일"을 본다.
- `pull`(실행 리소스), `check`, `status`, `draft`, `build`는 키가 필요 없다.
- 개발 서버는 `/__assets/<이름>.<확장자>`로 리소스를 내준다: 로컬 시험 자리 → 캐시(`.assets/<해시>.<확장자>`) → 없으면 R2에서 받아 캐시에 넣고 내준다. 같은 출처라 같은 망의 휴대폰(`npm run dev -- --host`)에서도 보이고, 한 번 받은 뒤에는 인터넷 없이도 돈다.
- 파일을 바꾸면 해시가 바뀌어 새 이름으로 올라간다. 옛 파일은 `assets:gc`가 아무 커밋도 가리키지 않게 된 뒤 30일이 지나야 지운다. 그래서 옛 커밋으로 되돌려도 리소스가 그대로 있다.

## 키 파일

키는 저장소 밖에 두고, 저장소에는 그 **경로만** 적는다. 경로 파일이 실수로 커밋되어도 키는 드러나지 않는다.

1. 저장소 밖에 키 파일을 만든다. 기본 위치는 `C:\Users\<사용자>\.gameblog\r2-keys.env`(`~/.gameblog/r2-keys.env`)다.
   ```
   R2_ACCOUNT_ID=...
   R2_ACCESS_KEY_ID=...
   R2_SECRET_ACCESS_KEY=...
   R2_BUCKET=gameblog-assets
   R2_SOURCE_BUCKET=gameblog-sources
   ```
2. 다른 곳에 두었으면 저장소 폴더에 `r2-keys-path.local`을 만들고 키 파일 경로를 한 줄로 적는다 (`#`로 시작하는 줄은 설명). 폴더를 적으면 그 안의 `r2-keys.env`를 쓴다. 기본 위치에 두었으면 이 파일은 없어도 된다.
   ```
   D:\Secrets\gameblog\r2-keys.env
   ```

도구가 키 파일을 찾는 순서 (`tools/assets/r2.mjs`의 `findKeysFile`):

1. 환경 변수 `GAMEBLOG_R2_KEYS`
2. 이 작업 폴더의 `r2-keys-path.local`
3. 원래 저장소 폴더의 `r2-keys-path.local` (워크트리 `GameBlog-wt/…`에서 돌려도 `D:\AgentD\GameBlog`의 설정을 쓴다)
4. 기본 위치 `~/.gameblog/r2-keys.env`

- 키 파일이 git 작업 폴더 안에 있으면 도구가 거절한다.
- `r2-keys-path.local`과 `.env`, `.env.*`는 `.gitignore`가 무시하고, `tools/assets/secrets.test.mjs`가 검사한다.
- 키 이름에 `VITE_`를 붙이지 않는다. 붙이면 Vite가 값을 배포 번들에 넣는다.

## 코드에서 쓰기

```ts
import { assetUrl } from '../../lib/assets/assetUrl';

const gltf = await new GLTFLoader().loadAsync(assetUrl('character'));
```

이름을 잘못 쓰면 타입 검사가 잡는다. three.js 로더는 CORS로 요청한다. `Image`를 직접 만들면 `crossOrigin = 'anonymous'`를 붙인다.
