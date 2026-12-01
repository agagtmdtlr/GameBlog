# 리소스 저장소 분리 개발 계획서

> 기준 커밋: `5b22f93`

로직(스크립트, 셰이더)은 git에 두고, 리소스(텍스처, 모델, 영상, 원본 파일)는 Cloudflare R2에 두어 따로 관리하는 계획이다.

- **상태:** 모든 단계 완료 (2026-12-01). 리소스 10개(처음 9개와 2026-11-30에 더해진 로딩 화면 정면샷)와 원본 1개를 R2로 옮겼다. 현재 구조는 [analysis/assets.md](../analysis/assets.md), Cloudflare 설정과 운영 절차는 [analysis/r2.md](../analysis/r2.md), 규칙은 [rules/assets.md](../rules/assets.md)에 있다. 단계 5: 배포본(`dc608cf`)의 플래닛 장면과 메인 페이지에서 캐릭터 모델·스티커·미리 보기·정면샷이 r2.dev에서 오고, 콘솔 오류가 없고, 응답에 `Cache-Control: public, max-age=31536000, immutable`이 붙는 것을 확인했다. 두 번째 방문의 캐시 적중은 R2가 `Timing-Allow-Origin`을 보내지 않아 성능 기록으로는 확인하지 못했다.
- **지킬 규칙:** [rules/world.md](../rules/world.md)의 "구조", [rules/threejs.md](../rules/threejs.md)
- **브랜치:** `feature/asset-store`

## 1. 사용자 요청 (2026-11-29)

1. 로직(스크립트, 셰이딩)과 리소스(텍스처, 모델 등)를 나누어 관리한다.
2. 리소스까지 GitHub에 넣으면 형상 관리가 무겁고, 파일마다 용량 제한이 있어 퀄리티를 올리기 어렵다.
3. 저장소는 Cloudflare R2로 한다 (2026-11-29 사용자 결정).

## 2. 지금 상태

| 파일 | 크기 | 불러오는 곳 |
|---|---|---|
| `src/content/common/character/character.glb` | 43KB | `characterGraphics.ts`, `?url` + `GLTFLoader` |
| `src/content/planet/assets/astronaut-sticker.png` | 251KB | `planet/index.ts`, `?url` + `Graphics.loadBillboardImage` |
| `src/home/previews/*.jpg` (6개) | 52~86KB | `comicPage.ts`, `import.meta.glob('./previews/*')`, `<img>`·`<video>` |
| `src/home/handheld/bootShot.webp` | 65KB | `handheldPage.ts`, `new URL(..., import.meta.url)`, `<img>`. 로딩 화면 정면샷. R2가 준비되기 전이라 2026-11-30 git에 넣었다 (옮길 대상) |
| `tools/sticker/astronaut-source.png` | 106KB | 실행에 안 씀. 스티커를 만드는 원본 |

- 모두 합쳐 약 830KB이고, 전체 git 이력도 약 7MB다. **이력을 고쳐 쓰지 않는다.** 지금 파일을 옮긴 뒤로 새 리소스를 git에 넣지 않는 것으로 충분하다.
- 배포는 `main`에 푸시하면 GitHub Actions가 `dist`를 GitHub Pages에 올린다 (`.github/workflows/deploy.yml`). GitHub는 파일 하나가 100MB를 넘으면 받지 않고, Pages 사이트 전체는 1GB까지다.
- `billboardRenderer.ts`의 `loadImage`는 `new Image()`에 `crossOrigin`을 붙이지 않는다. 다른 출처의 그림을 아틀라스 캔버스에 그리면 캔버스가 오염(tainted)되어 텍스처를 올릴 때 `SecurityError`가 난다. 그래서 단계 2에서 함께 고친다.

## 3. 원리

```
[브라우저: GitHub Pages의 페이지]
   │  ① 번들 안의 목록에서 리소스 이름 → <해시>.<확장자>
   │  ② GET https://<리소스 도메인>/<해시>.<확장자>   (Origin: 페이지 출처)
   ▼
[Cloudflare 엣지 캐시] ── 있으면 바로 응답
   │ 없으면
   ▼
[R2 버킷] → 응답에 Access-Control-Allow-Origin, Cache-Control: immutable
   ▼
[three.js 로더] → GPU
```

- **공개 주소:** 처음에는 버킷의 공개 개발 URL(`https://pub-<id>.r2.dev/`)을 쓴다 (D1). 무료이고 도메인이 필요 없지만, 요청 수 제한이 있고 CDN 캐시를 거치지 않는다. 방문자가 늘거나 큰 리소스를 더할 때 도메인을 사서 버킷에 연결하고 `baseUrl`만 바꾼다. 그때도 `r2.dev` 주소는 켜 두어 이전 커밋이 돌아가게 한다.
- **CORS:** WebGL은 다른 출처의 픽셀과 바이트를 읽으려면 서버의 허락이 있어야 한다. 버킷의 CORS 정책에 페이지 출처와 개발 서버 출처를 넣는다. 로더는 `crossOrigin = 'anonymous'`로 요청한다.
- **해시 이름:** 파일 이름이 내용의 SHA-256 해시라서, 같은 이름의 내용은 바뀌지 않는다. 그래서 `Cache-Control: public, max-age=31536000, immutable`을 붙인다. 리소스를 고치면 새 이름으로 올라가고 목록만 바뀐다. 이전 커밋과 이전 배포본은 이전 파일을 그대로 가리킨다.
- **키:** 방문자는 읽기만 하므로 키가 필요 없다. 업로드 키는 사용자 PC의 저장소 밖 키 파일에만 두고, 저장소에는 그 경로만 `r2-keys-path.local`에 적는다 (D4, 2026-12-01 사용자 결정. 처음에는 저장소의 `.env.local`이었다). 클라이언트 코드와 git에는 넣지 않는다.

## 4. 폴더와 파일

```
assets/
  manifest.json        git에 넣음. 리소스 이름 → 해시·확장자·크기·종류
  README.md            git에 넣음. 리소스 추가·수정 방법
.assets/               git이 무시. 내려받은 리소스 캐시 (<해시>.<확장자>)
tools/assets/
  manifest.mjs         목록 형식 검사, 해시 이름, 확장자별 종류·Content-Type
  manifest.test.mjs
  r2.mjs               R2(S3 호환 API) 올리기·내려받기 (aws4fetch)
  cli.mjs              assets:add / assets:push / assets:pull / assets:check
  vitePlugin.mjs       개발 서버의 /__assets/
src/lib/assets/
  assetUrl.ts          리소스 이름 → 주소
  assetUrl.test.ts
```

목록 형식의 예다.

```json
{
  "version": 1,
  "baseUrl": "https://<리소스 도메인>/",
  "assets": {
    "character": { "file": "a3f9…e1.glb", "bytes": 43480, "kind": "model" },
    "astronaut-sticker": { "file": "7c02…9b.png", "bytes": 251480, "kind": "texture" },
    "preview/meadow": { "file": "…jpg", "bytes": 79192, "kind": "texture" }
  },
  "sources": {
    "astronaut-source": { "file": "…png", "bytes": 106187, "name": "astronaut-source.png" }
  }
}
```

- 리소스 이름은 `영문 소문자-숫자`이고, `/`로 묶을 수 있다. 코드에서 이름을 잘못 쓰면 타입 검사가 잡는다 (`keyof` 목록).
- `kind`는 확장자로 정한다: `texture`, `model`, `video`, `audio`. 목록에 없는 확장자는 실행 리소스로 올리지 않는다.
- 원본 파일(`.blend`, 원본 사진)은 D2에 따라 공개하지 않는 버킷에 두고, 목록의 `sources`에 적는다.

## 5. 명령

| 명령 | 하는 일 |
|---|---|
| `npm run assets:add -- <이름> <파일> [--source]` | 해시를 계산해 `.assets/`에 복사하고, 목록에 넣고, R2에 올린다. 같은 이름이 있으면 새 해시로 바꾼다 |
| `npm run assets:push` | `.assets/`에는 있는데 R2에는 없는 파일을 올린다 (`add`가 올리다 끊겼을 때) |
| `npm run assets:pull [-- --source]` | 목록에 있는데 `.assets/`에 없는 파일을 내려받는다. 실행 리소스는 공개 주소에서 받아 키가 필요 없고, 원본은 키로 받는다. 받은 내용의 해시를 확인한다 |
| `npm run assets:check` | 목록의 파일이 모두 공개 주소에 있는지, CORS·캐시 헤더가 맞는지 확인한다 |

- 올릴 때 `Content-Type`과 `Cache-Control: public, max-age=31536000, immutable`을 객체 메타데이터로 붙인다.
- 업로드는 R2의 S3 호환 API를 쓴다. 의존성은 개발용(`devDependencies`)으로만 더하고, 번들에는 들어가지 않는다. 라이브러리는 의존성이 없는 `aws4fetch`(MIT)로 정했다 (2026-11-29, 단계 1).
- 해시가 같은 파일은 다시 올리지 않는다. 버킷의 파일은 지우지 않는다. 쓰지 않는 파일 정리는 나중의 일로 둔다.

## 6. 실행 시 주소

```ts
// src/lib/assets/assetUrl.ts
export function assetUrl(id: AssetId): string;
```

- **배포본:** `manifest.baseUrl + file`
- **개발 서버:** Vite 플러그인이 `/__assets/<file>`로 `.assets/`의 파일을 내준다. 캐시에 파일이 없으면 공개 주소로 넘긴다(302). `/@`로 시작하는 경로는 Vite 내부 경로라 피했다. 그래서 `assets:pull`을 안 해도 개발 서버가 돌아간다.
- **테스트:** 리소스 바이트를 읽지 않는다. 목록 형식과 참조만 검사한다.
- 쓰는 곳은 `?url` 가져오기를 `assetUrl('<이름>')`으로 바꾼다. 로더는 그대로 쓴다.
- `index.html`에 리소스 도메인의 `<link rel="preconnect" crossorigin>`을 넣는다.

## 7. 개발 단계

| 단계 | 내용 | 테스트 |
|---|---|---|
| 0 | 사용자 준비 ("8") 확인. `r2.dev` 주소로 시험 파일 하나를 브라우저에서 불러와 CORS·캐시 헤더를 확인한다. **완료 (2026-12-01)** | 수동 |
| 1 | `assets/manifest.json` 형식, `tools/assets/` 명령, `.gitignore`에 `.assets/`, 키 경로 파일과 `.env*`. **완료 (2026-11-29)** | `tools/assets/manifest.test.mjs` (`shared`) |
| 2 | `lib/assets/assetUrl`, 개발 서버 플러그인, `billboardRenderer.loadImage`에 `crossOrigin = 'anonymous'`. **완료 (2026-11-29)** | `shared` |
| 3 | 공개 주소를 목록의 `baseUrl`과 `index.html`의 `preconnect`에 넣는다. 리소스 9개를 R2로 옮기고 쓰는 곳을 바꾼다: `character`, `astronaut-sticker`, 미리 보기 6개(`contents.json`의 `preview` 파일 이름 → 리소스 이름), `comicHome.test.ts`의 `previews/` 검사 → 목록 검사. git에서 원래 파일을 지운다. **완료 (2026-12-01)** | `npm test` |
| 4 | 규칙: git에 그림·모델·영상·소리·원본 파일을 두지 않는다는 검사(`tools/assets/manifest.test.mjs`, 저장소 전체)와 [rules/assets.md](../rules/assets.md). **완료 (2026-12-01)** | `shared` |
| 5 | 배포본 확인: Pages에서 모든 리소스가 R2에서 오는지, 콘솔 오류가 없는지, 두 번째 방문 때 캐시에서 오는지 | 브라우저 |
| 6 | 문서: `analysis/assets.md`, 색인, `PROJECT_OVERVIEW.md`, README의 시작 방법, 리소스를 쓰는 분석 문서(character, astronaut, home)의 경로. **완료 (2026-12-01)** | - |

단계 3까지는 원래 파일을 지우기 전에 배포본에서 R2 리소스가 불러와지는지 확인한다. 문제가 생기면 그 커밋만 되돌리면 된다.

## 8. 사용자가 준비할 것

> 2026-12-01에 모두 준비했다. 지금 설정과 바꾸는 방법은 [analysis/r2.md](../analysis/r2.md)에 있다.

키와 비밀값은 채팅에 붙이지 않는다. 저장소 밖의 키 파일에 직접 넣는다 ([assets/README.md](../../assets/README.md)의 "키 파일").

1. **Cloudflare 계정과 R2 켜기.** R2는 무료 범위 안에서 써도 결제 수단을 등록해야 켜진다. 무료 범위(저장 용량, 요청 수)는 켤 때 요금표에서 확인한다.
2. **버킷 두 개 만들기.** 위치는 자동으로 둔다.
   - `gameblog-assets`: 실행 리소스. 공개한다 (3, 4).
   - `gameblog-sources`: 원본 파일 (D2). 공개하지 않고, r2.dev 주소·도메인·CORS를 붙이지 않는다.
3. **공개 주소** (D1). `gameblog-assets` → 설정 → 공개 개발 URL(r2.dev)을 허용하고 `https://pub-….r2.dev` 주소를 받는다. 도메인은 지금 사지 않는다.
4. **CORS 정책.** 버킷 설정 → CORS 정책에 아래를 붙인다. 출처는 배포 페이지, 개발 서버 두 개(`.claude/launch.json`의 5173·5174), 배포본 미리 보기(4173)다.
   ```json
   [{
     "AllowedOrigins": [
       "https://agagtmdtlr.github.io",
       "http://localhost:5173",
       "http://localhost:5174",
       "http://localhost:4173"
     ],
     "AllowedMethods": ["GET", "HEAD"],
     "AllowedHeaders": ["*"],
     "ExposeHeaders": ["Content-Length", "Content-Range"],
     "MaxAgeSeconds": 86400
   }]
   ```
5. **API 토큰.** R2 → API 토큰 관리 → "객체 읽기 및 쓰기", 위 두 버킷에만. 받은 값을 저장소 밖의 키 파일(기본 `~/.gameblog/r2-keys.env`)에 넣는다. 다른 곳에 두면 저장소 폴더의 `r2-keys-path.local`에 그 경로를 적는다.
   ```
   R2_ACCOUNT_ID=...
   R2_ACCESS_KEY_ID=...
   R2_SECRET_ACCESS_KEY=...
   R2_BUCKET=gameblog-assets
   R2_SOURCE_BUCKET=gameblog-sources
   ```
6. 준비가 끝나면 r2.dev 공개 주소와 버킷 이름만 알려 준다. 그 뒤 시험 파일 하나를 올려 단계 0을 확인한다.

## 9. 결정

모두 제안대로 정했다 (2026-11-29 사용자 결정). D1은 같은 날 `r2.dev`로 바꿨다.

| 번호 | 정할 것 | 결정 | 까닭 |
|---|---|---|---|
| D1 | 공개 주소 | 버킷의 공개 개발 URL(`r2.dev`)로 시작한다 (2026-11-29 사용자 결정, 도메인 구매 비용 때문). 처음 제안은 도메인의 하위 도메인이었다 | 무료이고 바로 쓸 수 있다. 요청 수 제한과 캐시 없음은 방문자가 적은 지금은 괜찮다. 나중에 도메인으로 옮길 때는 `baseUrl`과 `preconnect`만 바꾸고, `r2.dev`는 켜 둔다 |
| D2 | 원본 파일(`.blend`, 원본 사진) | 공개하지 않는 버킷(`gameblog-sources`)을 하나 더 두고, 같은 명령에 `--source`를 붙여 올린다 | 공개 버킷에 두면 누구나 받을 수 있다. git에 두면 큰 원본 때문에 같은 문제가 다시 생긴다 |
| D3 | 옮길 범위 | 리소스 9개 전부 (미리 보기 포함) | 규칙을 "`src/`에 바이너리 없음" 하나로 단순하게 둘 수 있다 |
| D4 | 업로드하는 곳 | 사용자 PC에서만 (저장소 밖 키 파일) | CI는 목록만 있으면 빌드할 수 있어 비밀값이 필요 없다. 키가 퍼질 곳이 줄어든다 |
| D5 | 이전 배포본·이전 커밋의 리소스 | 버킷에서 지우지 않는다 | 해시 이름이라 지우지 않으면 모든 커밋이 그대로 돌아간다. 쌓인 용량이 커지면 그때 정리 명령을 만든다 |

## 10. 이번 범위가 아닌 것

- 텍스처 KTX2(Basis), 모델 Draco·Meshopt 압축 변환. 리소스 저장소가 생긴 뒤 따로 계획한다.
- 쓰지 않는 파일을 버킷에서 정리하는 명령.
- 불러오는 동안 보여 줄 화면. 지금 리소스는 작아서 필요 없다. 큰 리소스를 더할 때 그 씬에서 정한다.
