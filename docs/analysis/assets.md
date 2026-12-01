# 리소스 저장소 분석

> 기준 커밋: `05b124d` (2026-12-01). 규칙은 [rules/assets.md](../rules/assets.md), 사용법은 [assets/README.md](../../assets/README.md), Cloudflare 쪽 설정과 운영 절차(토큰 바꾸기, 도메인으로 옮기기, 비용, 문제 해결)는 [analysis/r2.md](r2.md)에 있다.

리소스 파일은 Cloudflare R2에 내용 해시 이름(`<SHA-256>.<확장자>`)으로 있고, git에는 이름 → 해시 이름 목록(`assets/manifest.json`)만 있다. 배포본은 목록을 번들에 넣어 R2 공개 주소에서 받는다.

## 흐름

```
assets:add <이름> <파일> ──▶ .assets/<해시>.<확장자> (캐시) ──▶ R2 버킷 (키 필요)
                         └─▶ assets/manifest.json (커밋)

브라우저: assetUrl('<이름>') ─ 배포본 ─▶ baseUrl + <해시 이름>        (R2 공개 주소, CORS)
                              └ 개발 ──▶ /__assets/<해시 이름> ──▶ .assets/ 캐시, 없으면 302로 공개 주소
```

## 파일

| 파일 | 하는 일 |
|---|---|
| `assets/manifest.json` | `baseUrl`, 실행 리소스(`assets`: `file`, `bytes`, `kind`), 원본(`sources`: `file`, `bytes`, `name`) |
| `src/lib/assets/assetUrl.ts` | `assetUrl(id)`(이름을 타입 검사), `findAssetUrl(id)`·`assetEntryOf(id)`(글로 받은 이름), `ASSET_ID_PATTERN` |
| `tools/assets/manifest.mjs` | 목록 형식 검사, 해시 이름, 확장자별 종류·Content-Type, 캐시 경로, 개발 경로 `/__assets/` |
| `tools/assets/cli.mjs` | `assets:add`(올리고 목록 고침), `push`(빠진 파일 올림), `pull`(받아서 해시 확인, `--source`는 `.assets/sources/<이름>/<원래 이름>`으로 꺼냄), `check`(공개 주소의 CORS·캐시·크기·종류) |
| `tools/assets/r2.mjs` | 키 파일 찾기(환경 변수 → 경로 파일 → 원래 저장소의 경로 파일 → `~/.gameblog/r2-keys.env`, 경로가 폴더면 그 안의 `r2-keys.env`), git 안의 키 파일 거절, S3 호환 API(`aws4fetch`) |
| `tools/assets/vitePlugin.mjs` | 개발 서버의 `/__assets/` |
| `tools/assets/*.test.mjs` | 목록 형식, git에 리소스 파일 없음, `index.html`의 `preconnect`, 키 파일 규칙 |

## 리소스 목록 (2026-12-01)

| 이름 | 종류 | 쓰는 곳 |
|---|---|---|
| `character` | glb | `content/common/character/characterGraphics.ts` (`GLTFLoader`) |
| `astronaut-sticker` | png | `content/planet/index.ts` (`loadBillboardImage`, `crossOrigin`) |
| `preview/<콘텐츠>` | jpg, svg | `home/contents.json`의 `preview` → `home/previewMedia.ts`, `home/handheldPage.ts`(픽셀을 읽어 `crossOrigin`) |
| `handheld/boot-shot` | webp | `home/handheldPage.ts` 로딩 화면 정면샷 |
| 원본 `astronaut-source` | png | `tools/sticker/make_astronaut_sticker.py`의 입력 |

## 응답 헤더

`assets:check`가 확인한다. 2026-12-01에 r2.dev 주소와 배포본(`dc608cf`, GitHub Pages)에서 확인한 값이다.

| 헤더 | 값 |
|---|---|
| `Access-Control-Allow-Origin` | 요청 출처가 CORS 정책(`agagtmdtlr.github.io`, `localhost:5173·5174·4173`)에 있으면 그 출처, 아니면 없음 |
| `Cache-Control` | `public, max-age=31536000, immutable` (올릴 때 객체 메타데이터로 붙임) |
| `Content-Type` | 확장자별 (`model/gltf-binary`, `image/png` 등) |
