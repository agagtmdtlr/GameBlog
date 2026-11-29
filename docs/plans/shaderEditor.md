# 셰이더 파라미터 편집기 개발 계획서

각 콘텐츠(씬·미니 게임)의 셰이더 파라미터를 실행 중인 화면에서 바꿔 보고, 마음에 들면 저장소 파일에 저장하는 편집 환경의 개발 계획이다.

- **상태:** 계획 (2026-11-29). "9. 결정"의 D1~D7을 사용자가 정해야 단계 1을 시작한다.
- **지킬 규칙:** [rules/world.md](../rules/world.md)의 "컨셉", "구조", [rules/shading.md](../rules/shading.md), [rules/threejs.md](../rules/threejs.md)
- **관련 분석:** [analysis/architecture.md](../analysis/architecture.md)(엔진·콘텐츠 계층, `ShaderSpec`, `RenderLayer`), [analysis/shading.md](../analysis/shading.md)(공용 셰이더), [analysis/meadow.md](../analysis/meadow.md)(셰이더가 가장 많은 씬)
- **이름(제안):** 튜닝 편집기. 공용 모듈 `src/lib/tuning/`, 편집기 화면 `src/editor/`, 저장 파일 `tuning.json`

## 1. 사용자 요청 (2026-11-29)

1. 각 콘텐츠의 셰이더 파라미터를 **수정**할 수 있다.
2. 수정한 값을 **저장**할 수 있다.
3. 이를 위한 편집 환경(에디터)을 만든다.

## 2. 지금 파라미터가 있는 곳 (2026-11-29, 커밋 `7fe10e3`)

셰이더 값은 한곳에 모여 있지 않고 TypeScript 상수에 흩어져 있다. 값이 셰이더에 닿는 길은 네 가지다.

| 길 | 예 | 바꾸면 |
|---|---|---|
| ① 만들 때 uniform에 한 번 넣음 | 잔디 `uSaturation: { value: GRASS_BLADE.saturation }` (`meadow/graphics/grassLayer.ts`) | uniform 값만 바꾸면 바로 보인다 |
| ② 프레임마다 상수를 읽어 uniform을 계산 | 잔디의 먼 잎 색 `fade`가 `GRASS_BLADE.saturation`을 매 프레임 읽음 | 상수 객체를 고치면 다음 프레임에 보인다 |
| ③ GLSL 원문에 상수로 박음 | 하늘 텔레비전 `SCREEN_GLSL`, `STRING_GLSL` (`skyTvLayer.ts`) | 셰이더를 다시 컴파일해야 한다 |
| ④ 지오메트리·개수·텍스처 크기 | 잔디 격자 `GRASS_RINGS`, 줄 `STRING.segments`, 그림자 맵 `SHADOW_SIZE` | 층(레이어)이나 뷰를 다시 만들어야 한다 |

상수와 셰이더가 있는 곳:

| 콘텐츠 | 상수 | 셰이더 |
|---|---|---|
| 초원 (`content/meadow/`) | `objects/`의 `WIND`, `MEADOW`, `SKY_TVS`, `RAIN`, `LIGHTNING`, `GIANTS`, `CAMCORDER`, `graphics/`의 `GRASS_BLADE`, `GRASS_RINGS`, `STRING`, 몸통 색 | 잔디, 땅, 하늘 텔레비전(몸통·빛·줄), 거인, 비, 번개(빛줄기·번짐), 캠코더 HUD, 렌즈 후처리(`uEdge`, `uChroma`, `uBead`) |
| 행성 (`content/planet/`) | `objects/`의 해·비눗방울·지형 수치 | 비눗방울, 엔진 툰·빌보드(값은 `Environment`·`Material`로 받음) |
| 색칠 놀이 (`games/coloring/`) | `houseView.ts`의 `OUTLINE_PX`, `SHADOW_*`, 색 묶음 | 칠하기(`toonShade` 경계·단계), 하늘, 빛줄기, 공용 외곽선 |
| 뱀 (`games/snake/`) | `snakeView.ts`의 `OUTLINE_PX`, 반지름, `BULGE` | 공용 툰·외곽선 |
| 타워 뱀 (`games/towerSnake/`) | `towerSnakeView.ts`의 색(`PAPER`, `TILE_A` …), 카메라 | 공용 툰·외곽선, 사거리 원 |
| 체스 (`games/chess/`) | `chessView.ts`의 색, `OUTLINE` | three.js 내장 `MeshToonMaterial` |
| 2048 (`games/game2048/`) | `tileStyle.ts` | 없음 (DOM) |

그래서 편집기를 붙이려면 먼저 **값을 한곳(파일)에 모으고, 셰이더가 그 값을 따라가게** 바꿔야 한다. 편집기 화면보다 이 정리가 일의 대부분이다.

## 3. 목표와 범위

### 하는 것

- 콘텐츠마다 편집할 값의 **목록(스키마)**을 코드에 두고, **값**은 콘텐츠 폴더의 `tuning.json`에 둔다.
- 개발 서버에서 콘텐츠를 연 채로 편집기를 열면, 그 콘텐츠의 값이 무리별 패널(슬라이더, 색 고르기, 켜고 끄기, 고르기)로 뜬다.
- 값을 바꾸면 **바로** 화면에 보인다 (①②는 즉시, ③④는 그 층만 다시 만들어서).
- **저장**을 누르면 개발 서버가 `tuning.json`을 고쳐 쓴다. git으로 바뀐 값을 보고 커밋한다.
- 되돌리기(직전 값, 저장된 값, 코드 기본값), 바뀐 값 표시.

### 하지 않는 것 (첫 버전)

- 배포된 사이트(GitHub Pages)에서 편집하거나 저장하기. 서버·키·외부 저장소를 더하지 않는다 ([rules/world.md](../rules/world.md)의 "플레이 기록"과 같은 방향).
- GLSL 원문을 편집기 안에서 고치기. 원문은 지금처럼 편집기(VS Code)로 고치고 Vite가 다시 불러온다 (D5).
- 게임 규칙 수치(뱀 빠르기, 적 체력 같은). 보이는 모습을 정하는 값만 다룬다 (D1).
- 사용자 손님(방문자)에게 보이는 조작. 편집기는 개발 도구이고, 컨셉의 "글 없이"는 배포 화면에 대한 규칙이다 (D2).

## 4. 구조

```
src/<콘텐츠>/tuning.ts ──── 스키마 (이름, 종류, 범위, 적용 방식, 기본값)
src/<콘텐츠>/tuning.json ── 값 (저장 대상)
        │ import
        ▼
src/lib/tuning/ ─────────── defineTuning(): 살아 있는 값 객체 + 바뀜 알림 + 등록부
        ▲                                  ▲
        │ 값 읽기·구독                       │ 등록부 읽기, 값 쓰기
콘텐츠 graphics/ (uniform 갱신)        src/editor/ (개발 전용 패널)
                                           │ POST /__tuning/save
                                           ▼
                              tools/tuning/vitePlugin.mjs (개발 서버, 파일 쓰기)
```

### 4.1 공용 모듈 `src/lib/tuning/`

- `defineTuning(id, schema, saved)`: 스키마와 `tuning.json` 값을 합쳐 **살아 있는 값 객체**를 돌려준다. 저장 파일에 없는 값은 스키마 기본값, 범위를 벗어난 값은 잘라 쓰고 개발 콘솔에 알린다.
- 값 종류: `number`(min, max, step), `int`, `bool`, `vec2`/`vec3`/`vec4`, `color`(색공간 `linear` 또는 `srgb`를 밝힘, [rules/world.md](../rules/world.md)의 "색은 선형 RGB"), `select`(고를 것 목록).
- 적용 방식 `apply`: `live`(①②, 값만 바꿈), `rebuild`(③④, 콘텐츠가 준 `rebuild` 함수로 그 층을 다시 만듦), `reload`(다시 만들기 어려운 값, 저장 뒤 페이지를 다시 불러옴).
- `onChange(key, listener)`: 값이 바뀌면 부른다. ①은 여기서 uniform을 고치고, ②는 상수 대신 값 객체를 읽으면 따로 할 일이 없다.
- 등록부: 지금 열린 콘텐츠가 만든 튜닝 묶음 목록. 편집기는 이것만 보고 콘텐츠를 모른다.
- 배포 빌드에서도 값 객체는 그대로 쓴다(그냥 JSON을 읽은 상수). 편집 관련 코드만 빠진다.
- `lib/`이므로 `engine/`, `content/`, `games/`, `home/`을 가져오지 않는다 (`src/layers.test.ts`).

### 4.2 콘텐츠 쪽 바꿀 것

- 상수 객체(`GRASS_BLADE`, `WIND` …) 중 보이는 모습을 정하는 값을 `tuning.ts` 스키마로 옮기고, 코드는 `defineTuning`이 돌려준 객체를 읽는다. 이름과 주석(지금 상수 위의 설명)은 스키마의 `label`, `help`로 옮긴다.
- 상태 코드(`objects/`, `World`)도 같은 값 객체를 읽을 수 있다. 값 객체는 GPU·DOM에 의존하지 않으므로 [rules/world.md](../rules/world.md)의 "`World`와 상태 코드는 GPU와 DOM에 의존하지 않는다"를 지킨다.
- ③ GLSL 상수는 되도록 uniform으로 바꿔 `live`로 만든다. 성능 때문에 상수로 둘 것만 `rebuild`로 둔다.
- `RenderLayer`·뷰에 `rebuild`가 필요한 값을 위해 층 단위의 다시 만들기 함수를 둔다 (`dispose` 후 다시 `addLayer`, 또는 재질 `needsUpdate`).
- 테스트: 콘텐츠마다 "`tuning.json`의 키 = 스키마의 키, 값이 범위 안"을 검사한다 (공용 도우미 하나로).

### 4.3 엔진 씬과 공용 셰이더

- 엔진 툰 셰이더의 값(`Environment`의 해·하늘·땅 색, 안개, 하프톤 칸)은 씬이 `FrameData`로 넘기므로, **씬의 튜닝**으로 다룬다. 엔진은 튜닝을 모른다.
- 공용 셰이더 스타일(`toon`, `outline`, `pbr`)의 옵션(`shadeEdges`, `rim`, `thickness` …)은 이미 `{ value }` 공유 uniform을 받는다 ([analysis/shading.md](../analysis/shading.md)). 튜닝 값 객체의 항목을 그 `{ value }`로 넘기면 `live`가 된다. 공용 스타일에 옵션을 더할 일이 생기면 [rules/shading.md](../rules/shading.md)대로 공용에 더한다.
- 체스의 `MeshToonMaterial`은 색·외곽선 두께만 튜닝한다 (재질 속성을 `onChange`에서 고침).

### 4.4 편집기 화면 `src/editor/`

- **여는 법:** 개발 서버에서 주소에 `&edit`(예: `?scene=meadow&edit`, `?game=snake&edit`)를 붙이거나 단축키(D3). `main.ts`가 `import.meta.env.DEV`일 때만 `import('./editor')`로 불러와 배포 묶음에 들어가지 않는다.
- **패널:** 화면 오른쪽에 접을 수 있는 패널. 튜닝 묶음 → 무리(폴더) → 값. 바뀐 값은 점으로 표시하고, 값마다 "저장된 값으로", "기본값으로"를 둔다. 패널 UI는 D4로 정한다.
- **저장:** 묶음마다 저장 단추. 저장 뒤 "보이는 모습이 바뀌었으니 `updated`와 미리 보기를 고칠 것"을 패널에 알린다 (D6).
- **조작 충돌:** 패널 위에서는 게임 입력(키보드·끌기·휠)을 막는다. 일시 정지 중에도 값을 바꿀 수 있게 한다 (씬은 일시 정지 중에도 `update`를 부른다, [analysis/architecture.md](../analysis/architecture.md)).
- **보기 도움(2차):** 값 비교(A/B 전환), 프리셋 저장, 화면 찍기.
- 가져오기: `src/editor/`는 `lib/`만 가져온다. `src/layers.test.ts`에 규칙을 더한다 (`engine/`, `content/`, `games/`, `home/` 금지, 그리고 `main.ts` 말고는 아무도 `editor/`를 가져오지 않음).

### 4.5 저장 경로 `tools/tuning/vitePlugin.mjs`

- 리소스 저장소 플러그인(`tools/assets/vitePlugin.mjs`)처럼 `apply: 'serve'`인 Vite 플러그인. 개발 서버에만 있다.
- `POST /__tuning/save` `{ file, values }`: `file`은 `src/content/<이름>/tuning.json`, `src/games/<이름>/tuning.json` 꼴만 받는다 (그 밖의 경로, `..`, 절대 경로는 400). 값을 정렬해 들여쓰기 2칸 JSON과 끝 줄바꿈으로 쓴다 (git 차이가 작게).
- 다른 곳(로컬 호스트 밖)에서 오는 요청을 막는다 (`Origin` 확인).
- 파일을 쓴 뒤 Vite가 페이지를 통째로 다시 불러오지 않게 한다 (편집 중 상태 유지). `tuning.json` 모듈은 HMR로 값만 받아들이거나, 플러그인이 방금 쓴 파일의 갱신을 건너뛴다.
- **여러 세션 주의:** 저장은 개발 서버를 띄운 폴더의 파일에 쓴다. 작업 브랜치의 워크트리에서 개발 서버를 띄워 편집해야 그 브랜치에 남는다 ([CLAUDE.md](../../CLAUDE.md)의 "브랜치와 커밋"). 패널에 지금 쓰는 폴더 경로를 보여 준다.

## 5. 한 번의 편집 흐름

```
npm run dev (작업 워크트리에서)
  → http://localhost:5173/?scene=meadow&edit
  → 패널: meadow ▸ 잔디 ▸ 채도 0.70 → 0.62 (화면 즉시 반영)
  → [저장] → src/content/meadow/tuning.json 고쳐 씀
  → 알림: "보이는 모습이 바뀜 → contents.json updated, 미리 보기 다시 찍기"
  → git diff로 확인하고 커밋
```

## 6. 테스트와 확인

| 무엇 | 어디 | 프로젝트 |
|---|---|---|
| `defineTuning`: 기본값 채우기, 범위 자르기, 모르는 키 알림, `onChange` | `src/lib/tuning/tuning.test.ts` | `shared` |
| 저장 플러그인: 받는 경로·거절하는 경로, JSON 형식 | `tools/tuning/*.test.mjs` | `shared` |
| 콘텐츠마다 `tuning.json` = 스키마 | `src/<콘텐츠>/*.test.ts` | 그 콘텐츠 |
| 가져오기 규칙(`editor/`, `lib/tuning/`) | `src/layers.test.ts` | `layers` |
| 배포 묶음에 편집기가 없음 | `npm run build` 뒤 `dist/`에 편집기 코드 문자열이 없는지 | 수동 또는 빌드 검사 |
| 브라우저 | 콘텐츠마다 값 바꾸기 → 화면 반영 → 저장 → 다시 불러와도 유지, `gl.getError()` 0, 콘솔 오류 없음 | 개발 서버 |

**옮기기 전후 같은 화면:** 상수를 튜닝으로 옮기는 단계마다 값은 그대로 두므로 화면이 바뀌면 안 된다. 옮기기 전후 미리 보기 그림을 같은 자리에서 찍어 비교한다. 화면이 같으면 `updated`와 미리 보기는 고치지 않는다 ([rules/world.md](../rules/world.md): "화면이 그대로인 내부 정리는 넣지 않는다").

## 7. 개발 단계

| 단계 | 할 일 | 끝 조건 |
|---|---|---|
| 0 | D1~D7 결정, 이 계획서 고치기 | "9. 결정"이 모두 정해짐 |
| 1 | `lib/tuning/` (스키마·값 객체·등록부·`onChange`), 저장 플러그인, 테스트 | `npm run test:only shared`, `npm run build` 통과 |
| 2 | `src/editor/` 패널과 `main.ts` 개발 전용 불러오기, 계층 규칙 | 빈 묶음 하나로 패널이 뜨고 저장이 파일에 남음 |
| 3 | **초원으로 시범**: 잔디·바람·땅·안개·렌즈·캠코더부터, 다음 하늘 텔레비전·비·번개·거인. ③은 uniform으로 바꾸고 ④는 층 다시 만들기 | 옮기기 전과 같은 화면, 값 바꾸기·저장이 모두 됨 |
| 4 | 행성: 해·하늘·땅 색(`Environment`), 비눗방울, 지형 색 | 같음 |
| 5 | 미니 게임: 색칠 놀이(칠하기·하늘·빛줄기·외곽선), 뱀, 타워 뱀(공용 툰·외곽선 옵션을 공유 uniform으로), 체스(색·외곽선) | 같음 |
| 6 | 편의: A/B 비교, 프리셋, 화면 찍기(미리 보기 최신화와 잇기, D6) | 필요할 때 |
| 7 | 분석 문서 `analysis/tuningEditor.md`로 옮기고, 각 콘텐츠 분석 문서의 "수치" 절을 `tuning.json`을 가리키게 고침 | 이 계획서에 "완료" 표시 |

단계 3에서 초원을 먼저 하는 까닭: 셰이더가 가장 많고 ①~④가 모두 있어서, 여기서 막히는 것이 있으면 구조를 일찍 고칠 수 있다.

단계 3~5는 콘텐츠 폴더가 서로 독립이라 단계 2를 마친 뒤 콘텐츠마다 따로(다른 세션·브랜치로) 진행할 수 있다. 같은 파일을 건드리지 않으면 동시에 해도 된다.

## 8. 위험과 대응

| 위험 | 대응 |
|---|---|
| 상수를 옮기다 화면이 조금씩 달라짐 | 값은 그대로 옮기고 전후 그림을 비교한다. 계산식이 있는 값(`CABINET_CENTER_Y`처럼 다른 값에서 나온 것)은 튜닝하지 않고 계산으로 둔다 |
| 값 객체를 읽는 비용 (프레임마다) | 평범한 객체 속성 읽기라 상수와 같다. `Proxy`는 쓰지 않는다 |
| `rebuild` 값이 많아져 편집이 느림 | 바꿀 때마다가 아니라 손을 뗄 때(슬라이더 `change`) 다시 만든다 |
| 저장 파일이 다른 세션의 변경과 겹침 | 콘텐츠마다 파일이 따로이고, 커밋은 자기 파일만 넣는다 ([CLAUDE.md](../../CLAUDE.md)) |
| 개발 서버가 저장소 파일을 고쳐 씀 | 경로 목록을 좁게(콘텐츠 폴더의 `tuning.json`만) 두고, 로컬 요청만 받는다 |
| 런타임 라이브러리 금지 규칙 | 편집기는 개발 전용이라 배포 묶음에 없다. 그래도 D4에서 정한다 |

## 9. 결정 (사용자 확인 필요)

| | 물을 것 | 제안 |
|---|---|---|
| D1 | 편집 범위: 셰이더 uniform만인가, 셰이더에 닿는 시각 상수(색·크기·개수·카메라 시야)까지인가 | **보이는 모습을 정하는 값 전부**(게임 규칙 수치는 뺌). uniform만 하면 색·개수처럼 자주 고치고 싶은 값이 빠진다 |
| D2 | 편집기가 도는 곳: 개발 서버 전용인가, 배포 사이트에서도 (저장 없이) 열 수 있게 하나 | **개발 서버 전용**. 배포 화면은 컨셉대로 글 없는 화면만 둔다 |
| D3 | 여는 법: 주소 `&edit`, 단축키(예: `` ` ``), 둘 다 | **둘 다**. 주소로 열면 다시 불러와도 열려 있다 |
| D4 | 패널 UI: three.js에 들어 있는 `lil-gui`(`three/addons/libs/lil-gui.module.min.js`, 새 의존성 아님)를 쓰나, DOM으로 직접 만드나 | **`lil-gui`**. 무리·슬라이더·색 고르기가 이미 있고 개발 전용이다. 모자라면 감싸서 더한다 |
| D5 | GLSL 원문 편집도 편집기에 넣나 | **넣지 않음**. 원문은 코드 편집기로 고치고 Vite가 다시 불러온다 |
| D6 | 저장할 때 `contents.json`의 `updated`도 편집기가 고치나, 사람이(Claude가) 커밋할 때 고치나 | **알림만**. 놀이 중 여러 번 저장하므로, 커밋할 때 한 번 고치고 미리 보기를 다시 찍는다 |
| D7 | 저장 단위: 콘텐츠마다 `tuning.json` 하나인가, 셰이더(층)마다 파일인가 | **콘텐츠마다 하나**. 콘텐츠 폴더가 독립이라는 기존 규칙과 맞고 파일이 적다 |

## 10. 정해지면 고칠 문서

- [rules/world.md](../rules/world.md)의 "구조": `lib/tuning/`, `src/editor/`의 가져오기 규칙, "보이는 모습을 정하는 값은 `tuning.json`에 둔다".
- [rules/shading.md](../rules/shading.md): 새 셰이더의 조절 값은 튜닝 스키마로 밝힌다.
- [docs/README.md](../README.md) 색인, [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md)의 명령어·구조.
