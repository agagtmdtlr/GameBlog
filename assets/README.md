# 리소스 목록

텍스처, 모델, 영상, 소리, 원본 파일(`.blend`, 원본 사진)은 git에 넣지 않고 Cloudflare R2에 둔다.
git에는 이 폴더의 `manifest.json`(리소스 이름 → 해시 이름)만 둔다. 계획과 원리는 [docs/plans/assetStore.md](../docs/plans/assetStore.md)에 있다.

## 목록 (`manifest.json`)

| 칸 | 뜻 |
|---|---|
| `baseUrl` | 공개 버킷 주소. `/`로 끝난다 |
| `assets.<이름>` | 실행 중에 불러오는 리소스. `file`(`<SHA-256>.<확장자>`), `bytes`, `kind`(`texture`, `model`, `video`, `audio`) |
| `sources.<이름>` | 원본 파일. 공개하지 않는 버킷에 있다. `file`, `bytes`, `name`(원래 파일 이름) |

이름은 영문 소문자·숫자·`-`이고 `/`로 묶을 수 있다 (예: `character`, `preview/meadow`). 직접 고치지 않고 아래 명령으로 바꾼다.

## 명령

```
npm run assets:add -- <이름> <파일>            실행 리소스 더하기·바꾸기 (R2에 올리고 목록을 고친다)
npm run assets:add -- <이름> <파일> --source   원본 파일 더하기·바꾸기
npm run assets:push                            .assets/에는 있는데 R2에 없는 파일 올리기
npm run assets:pull [-- --source]              목록의 파일을 .assets/로 내려받기
npm run assets:check                           공개 주소의 파일·CORS·캐시 헤더 확인
```

- 올리기(`add`, `push`, `pull --source`)에는 저장소 폴더의 `.env.local`이 있어야 한다: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, 원본 파일은 `R2_SOURCE_BUCKET`.
- **키 파일(`.env`, `.env.*`)은 절대 커밋하지 않는다** (2026-12-01 사용자 요청). `.gitignore`가 무시하고 `tools/assets/secrets.test.mjs`가 검사한다. 키 이름에 `VITE_`를 붙이지 않는다. 붙이면 Vite가 값을 배포 번들에 넣는다.
- `pull`(실행 리소스)과 `check`는 공개 주소에서 받아 키가 필요 없다.
- 개발 서버는 `/__assets/<파일>`을 `.assets/`에서 내주고, 없으면 공개 주소로 넘긴다. 그래서 `pull`을 안 해도 돌아간다.
- 파일을 바꾸면 해시가 바뀌어 새 이름으로 올라간다. 버킷의 이전 파일은 지우지 않는다. 이전 커밋은 이전 파일을 그대로 가리킨다.

## 코드에서 쓰기

```ts
import { assetUrl } from '../../lib/assets/assetUrl';

const gltf = await new GLTFLoader().loadAsync(assetUrl('character'));
```

이름을 잘못 쓰면 타입 검사가 잡는다. three.js 로더는 CORS로 요청한다. `Image`를 직접 만들면 `crossOrigin = 'anonymous'`를 붙인다.
