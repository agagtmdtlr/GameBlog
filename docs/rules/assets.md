# 리소스 저장소 규칙

로직(코드, 셰이더)은 git에, 리소스(그림, 모델, 영상, 소리, 원본 파일)는 Cloudflare R2에 둔다 (2026-11-29 사용자 요청).

- **관련 분석:** [analysis/assets.md](../analysis/assets.md) (저장소 쪽 구조), [analysis/r2.md](../analysis/r2.md) (Cloudflare 설정과 운영 절차)
- **사용법:** [assets/README.md](../../assets/README.md)
- **계획과 결정:** [plans/assetStore.md](../plans/assetStore.md)
- **색인:** [docs/README.md](../README.md)

## 규칙

- 리소스 파일을 git에 넣지 않는다. `npm run assets:add -- <이름> <파일>`로 R2에 올리고, 바뀐 `assets/manifest.json`만 커밋한다. `tools/assets/manifest.test.mjs`가 git의 리소스 확장자 파일을 막는다.
- 코드는 리소스를 `lib/assets/assetUrl`의 `assetUrl('<이름>')`(글로 받은 이름은 `findAssetUrl`)로 부른다. `?url` 가져오기나 `new URL(…, import.meta.url)`로 리소스를 번들에 넣지 않는다.
- 리소스는 다른 출처(R2)에서 온다. 픽셀이나 바이트를 읽는 곳(텍스처, 캔버스에 그리기)은 `crossOrigin = 'anonymous'`로 불러온다. three.js 로더는 기본값이 그렇다.
- 공개 버킷(`gameblog-assets`)에는 공개해도 되는 결과물만 올린다. `.blend`, 원본 사진 같은 원본은 `--source`로 비공개 버킷(`gameblog-sources`)에 올린다.
- 버킷의 파일을 지우거나 이름을 바꾸지 않는다. 이전 커밋과 배포본이 그 파일을 가리킨다.
- **업로드 키는 저장소 밖에만 둔다** (2026-12-01 사용자 결정). 저장소에는 키 파일 경로를 적은 `r2-keys-path.local`만 두고, 키를 채팅·문서·코드에 쓰지 않는다. 키 이름에 `VITE_`를 붙이지 않는다. `tools/assets/secrets.test.mjs`가 검사한다.
- 공개 주소(`baseUrl`)는 처음에는 r2.dev 개발 주소다 (D1). 도메인으로 옮기면 `baseUrl`과 `index.html`의 `preconnect`를 함께 바꾸고, r2.dev 주소는 켜 둔다.
- 리소스는 `assets:add`로만 올린다. 대시보드에서 직접 올리면 `Cache-Control`이 붙지 않고 목록과 어긋난다.
- 버킷 설정(CORS 출처, 공개 주소, 토큰 범위)을 바꾸면 [analysis/r2.md](../analysis/r2.md)의 "지금 설정"도 고친다.
