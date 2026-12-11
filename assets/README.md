# 리소스 (`assets/`)

그림, 모델, 영상, 소리, 원본 파일은 git에 넣지 않고 Cloudflare R2에 둔다. git에는 이 폴더의 `manifest.json`(리소스 이름 → 해시 이름)만 둔다.

- 규칙: [docs/rules.md](../docs/rules.md)의 리소스 절
- 구조, 명령, 개발 서버, 결정: [docs/tools/assets.md](../docs/tools/assets.md)
- Cloudflare 설정, 절차, 키 파일, 토큰, 비용, 문제 해결: [docs/tools/r2.md](../docs/tools/r2.md)

## 고치는 과정

고치는 동안에는 올리지 않는다. 로컬 시험 자리에서 보고, 마음에 들면 확정한다.

1. 파일을 로컬 시험 자리 `<원래 저장소 폴더>/.assets/local/<이름>.<확장자>`에 둔다 (Blender 내보내기, 편집기 리소스 칸의 "바꾸기", `npm run assets:build -- <이름>`). 모든 워크트리가 원래 폴더의 것을 함께 쓴다.
2. 개발 서버가 R2 대신 그 파일을 쓰고 페이지를 다시 불러온다. 왼쪽 아래에 "로컬 리소스"가 뜬다.
3. 작업 브랜치 워크트리에서 `npm run assets:promote -- <이름>` (편집기 "확정"도 같다). R2에 한 번 올리고 `manifest.json`을 고친다. 이 파일을 커밋한다.
4. 병합 뒤 브랜치 자리는 `task:enqueue`가, 공용 자리는 `npm run assets:status -- --prune`이 치운다.

새 리소스는 `npm run assets:draft -- <이름> <파일>`로 초안을 만든다. 남은 초안은 테스트와 배포가 막으니 병합 전에 확정한다. 이름은 영문 소문자·숫자·`-`, `/`로 묶는다 (예: `preview/meadow`). `manifest.json`은 손으로 고치지 않는다.

## 명령

```
npm run assets:status [-- --prune]            로컬 시험 자리 상태 (--prune: main에 병합된 로컬 파일 지우기)
npm run assets:draft -- <이름> <파일>          새 리소스 초안
npm run assets:promote -- <이름>... | --all    확정: 올리고 목록 고치기               (키)
npm run assets:build -- <이름>                 스크립트로 만들어 로컬 자리에 넣기 (watch: 입력이 바뀔 때마다)
npm run assets:add -- <이름> <파일> [--source] 로컬 시험 없이 바로 올리기, --source는 원본  (키)
npm run assets:push                            캐시에는 있는데 R2에 없는 파일 올리기      (키)
npm run assets:pull [-- --source]              캐시로 받기 (--source는 원본을 .assets/sources/에, 키)
npm run assets:check                           공개 주소의 파일·헤더, 남은 초안 확인 (CI도 돌린다)
npm run assets:gc [-- --yes]                   가리키는 커밋 없고 30일 지난 버킷 파일 정리 (키)
```

`draft`, `promote`, `add`는 작업 브랜치에서만 된다.

## 키 파일

올리기에는 R2 키가 필요하다. 키는 저장소 밖에만 둔다.

1. 키 파일 `~/.gameblog/r2-keys.env`를 만든다 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=gameblog-assets`, `R2_SOURCE_BUCKET=gameblog-sources`).
2. 다른 곳에 두면 저장소 폴더의 `r2-keys-path.local`에 그 경로를 한 줄로 적는다 (git이 무시한다).

키 파일이 git 작업 폴더 안에 있으면 도구가 거절한다. 찾는 차례와 토큰 만들기는 [docs/tools/r2.md](../docs/tools/r2.md)의 "키 파일".

## 코드에서 쓰기

```ts
import { assetUrl } from '../../lib/assets/assetUrl';

const gltf = await new GLTFLoader().loadAsync(assetUrl('sponza/model'));
```

이름을 잘못 쓰면 타입 검사가 잡는다. three.js 로더는 CORS로 요청한다. `Image`를 직접 만들어 캔버스에 그리면 `crossOrigin = 'anonymous'`를 붙인다.
