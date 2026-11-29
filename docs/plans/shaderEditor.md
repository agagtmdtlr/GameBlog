# 셰이더 파라미터 편집기 개발 계획서

각 콘텐츠(씬·미니 게임)의 셰이더 파라미터를 실행 중인 화면에서 바꿔 보고, 마음에 들면 저장소 파일에 저장하는 편집 환경의 개발 계획이다.

- **상태:** 설계 확정 (2026-11-29). 화면 구상(왼쪽 콘텐츠, 오른쪽 셰이더 한 장씩 넘기는 패널)을 반영했고, "9. 결정"의 D1~D9를 사용자가 제안대로 정했다 (2026-11-29). 단계 0~3을 마쳤고 다음은 단계 4(행성)이다 (단계 1: 2026-11-29, `lib/tuning/`, `tools/tuning/` / 단계 2: 2026-11-29, `src/editor/` / 단계 3: 2026-11-29, 초원).
- **지킬 규칙:** [rules/world.md](../rules/world.md)의 "컨셉", "구조", [rules/shading.md](../rules/shading.md), [rules/threejs.md](../rules/threejs.md)
- **관련 분석:** [analysis/architecture.md](../analysis/architecture.md)(엔진·콘텐츠 계층, `ShaderSpec`, `RenderLayer`), [analysis/shading.md](../analysis/shading.md)(공용 셰이더), [analysis/meadow.md](../analysis/meadow.md)(셰이더가 가장 많은 씬)
- **이름(제안):** 튜닝 편집기. 공용 모듈 `src/lib/tuning/`, 편집기 화면 `src/editor/`, 저장 파일 `tuning.json`

## 1. 사용자 요청 (2026-11-29)

1. 각 콘텐츠의 셰이더 파라미터를 **수정**할 수 있다.
2. 수정한 값을 **저장**할 수 있다.
3. 이를 위한 편집 환경(에디터)을 만든다.

### 화면 구상 (2026-11-29 사용자 요청)

4. **왼쪽**에는 실제 콘텐츠 화면이 돌아가고, **오른쪽**에는 셰이더에서 바꿀 수 있는 변수를 보여 주고 조정하는 패널이 있다.
5. 패널에는 **한 번에 셰이더 하나만** 보여 준다.
6. 패널을 **넘기면서** 이 콘텐츠에 적용된 셰이더를 하나씩 확인한다.

그래서 편집 값의 묶음 단위는 콘텐츠가 아니라 **셰이더**다 ("4.1", "4.4").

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
src/lib/tuning/ ─────────── defineTuning(): 셰이더 페이지마다 살아 있는 값 객체 + 바뀜 알림 + 등록부
        ▲                                  ▲
        │ 값 읽기·구독                       │ 등록부 읽기, 값 쓰기
콘텐츠 graphics/ (uniform 갱신)        src/editor/ (개발 전용 패널)
                                           │ POST /__tuning/save
                                           ▼
                              tools/tuning/vitePlugin.mjs (개발 서버, 파일 쓰기)
```

### 4.1 공용 모듈 `src/lib/tuning/`

- **셰이더 페이지:** 편집 값은 셰이더마다 한 묶음(페이지)이다. 페이지는 `id`(예: `grass`), 이름, 셰이더 원문 파일 목록(예: `shaders/grass.vert`, `grass.frag`), 값 스키마를 가진다. 콘텐츠의 `tuning.ts`는 페이지를 **보여 줄 순서대로** 늘어놓는다.
- `defineTuning(content, pages, saved)`: 스키마와 `tuning.json` 값을 합쳐 페이지마다 **살아 있는 값 객체**를 돌려준다 (`tuning.grass.saturation`). 저장 파일에 없는 값은 스키마 기본값, 범위를 벗어난 값은 잘라 쓰고 개발 콘솔에 알린다.
- 값 종류: `number`(min, max, step), `int`, `bool`, `vec2`/`vec3`/`vec4`, `color`(색공간 `linear` 또는 `srgb`를 밝힘, [rules/world.md](../rules/world.md)의 "색은 선형 RGB"), `select`(고를 것 목록).
- 적용 방식 `apply`: `live`(①②, 값만 바꿈), `rebuild`(③④, 콘텐츠가 준 `rebuild` 함수로 그 층을 다시 만듦), `reload`(다시 만들기 어려운 값, 저장 뒤 페이지를 다시 불러옴).
- `onChange(key, listener)`: 값이 바뀌면 부른다. ①은 여기서 uniform을 고치고, ②는 상수 대신 값 객체를 읽으면 따로 할 일이 없다.
- 등록부: 지금 열린 콘텐츠와 그 셰이더 페이지 목록(순서 그대로). 편집기는 이것만 보고 콘텐츠를 모른다. 페이지가 지금 화면에 쓰이고 있는지(층이 켜졌는지)도 알려 줄 수 있게 `active` 표시를 둔다 (예: 비가 그친 동안의 비 셰이더).
- 배포 빌드에서도 값 객체는 그대로 쓴다(그냥 JSON을 읽은 상수). 편집 관련 코드만 빠진다.
- `lib/`이므로 `engine/`, `content/`, `games/`, `home/`을 가져오지 않는다 (`src/layers.test.ts`).

### 4.2 콘텐츠 쪽 바꿀 것

- 값마다 **그 값이 닿는 셰이더의 페이지**에 넣는다. 잔디 채도는 잔디 페이지, 바람 세기는 잔디(잎 휘기)가 읽으므로 잔디 페이지다. 여러 셰이더가 함께 읽는 값(해 방향·색, 안개)과 셰이더에 닿지 않는 값(카메라 시야)은 D8대로 둔다.
- 공용 스타일을 여러 쓰임이 쓰면(뱀의 몸·열매·판이 모두 `toon`) 페이지는 셰이더 하나(`toon`)로 두고, 그 안을 쓰임별 무리로 나눈다 (D9).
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

화면을 둘로 나눈다. **왼쪽은 실제 콘텐츠**, **오른쪽은 셰이더 한 장을 보여 주는 패널**이다 (2026-11-29 사용자 요청).

```
┌──────────────────────────────────────────┬───────────────────────────┐
│                                          │ ◀  잔디  3 / 9  ▶    [▾]  │ ← 머리줄: 넘기기, 번호, 바로 가기 목록
│                                          │ grass.vert · grass.frag   │ ← 이 셰이더의 원문 파일
│                                          ├───────────────────────────┤
│                                          │ ▸ 잎                      │
│          실제 콘텐츠 화면                │   높이      ━━━●━━  0.90  │
│     (씬·미니 게임이 그대로 돈다,          │   채도      ━━●━━━  0.70 •│ ← •: 저장된 값과 다름
│      조작도 그대로 된다)                 │ ▸ 바람                    │
│                                          │   세기      ━●━━━━  0.12  │
│                                          │ ▸ 안개 (공용 값 → 환경)    │
│                                          ├───────────────────────────┤
│                                          │ [되돌리기] [기본값] [저장] │ ← 이 콘텐츠의 tuning.json
└──────────────────────────────────────────┴───────────────────────────┘
                                            ↔ 경계를 끌어 패널 폭 조절
```

- **여는 법:** 개발 서버에서 주소에 `&edit`(예: `?scene=meadow&edit`, `?game=snake&edit`)를 붙이거나 단축키(D3). `main.ts`가 `import.meta.env.DEV`일 때만 `import('./editor')`로 불러와 배포 묶음에 들어가지 않는다.
- **나눈 화면:** 편집기가 `<html>`에 `is-editing`을 붙이면 CSS가 콘텐츠 영역(엔진의 `#game`·`#video-layer`·`#screen`·`#joystick`, 미니 게임의 `#play`)을 왼쪽 칸으로 좁히고 오른쪽에 패널을 둔다. 콘텐츠 코드는 바꾸지 않아도 된다: 엔진 렌더러는 프레임마다 캔버스의 `clientWidth`를 읽고(`renderer.resizeToDisplay`), 미니 게임은 `ResizeObserver`로 셸 크기를 따른다. 가상 조이스틱의 왼쪽·오른쪽 판단(`engine/input.ts`의 `window.innerWidth / 2`)만 캔버스 폭 기준으로 고친다 (단계 2에서 고침). 캔버스는 `width: auto`면 그리기 버퍼 크기로 늘어나므로 폭을 `calc(100% - 패널 폭)`으로 준다. 패널 폭은 경계를 끌어 바꾸고 이 브라우저에 기억한다(`localStorage`).
- **한 장씩 넘기기:** 패널은 한 번에 셰이더 페이지 하나만 보여 준다. 머리줄의 ◀ ▶(또는 패널에 포커스가 있을 때 `[` `]`, `PageUp`·`PageDown`)로 이 콘텐츠에 적용된 셰이더를 차례로 넘긴다. 번호(`3 / 9`)와 바로 가기 목록(▾)으로 원하는 셰이더로 건너뛴다. 마지막으로 본 페이지는 주소(`&shader=grass`)에 남겨 다시 불러와도 같은 페이지가 뜬다.
- **페이지 안:** 셰이더 이름, 원문 파일(누르면 개발 서버의 `/__open-in-editor`로 코드 편집기에서 열기, 2차), 쓰임(무리)별 값. 지금 화면에 안 쓰이는 셰이더(`active`가 꺼진)는 머리줄에 흐리게 표시한다. 값 조절 칸은 D4로 정한다.
- **바뀐 값:** 저장된 값과 다른 값은 점(•)으로, 그 값이 있는 페이지는 바로 가기 목록에서 표시한다. 값마다 "저장된 값으로", "기본값으로"를 둔다.
- **저장:** 콘텐츠 하나에 `tuning.json` 하나이므로(D7) 저장은 모든 페이지의 값을 한 번에 쓴다. 저장 뒤 "보이는 모습이 바뀌었으니 `updated`와 미리 보기를 고칠 것"을 알린다 (D6).
- **이 셰이더가 그리는 것 보기(2차):** 머리줄의 단추를 누르는 동안 지금 페이지의 셰이더가 그리는 것만 남기거나 깜빡여, 어떤 셰이더가 화면의 어디인지 알 수 있게 한다 (D9 아래 메모).
- **조작 충돌:** 패널 위에서는 게임 입력(키보드·끌기·휠)을 막고, 왼쪽 콘텐츠 화면은 그대로 조작된다. 일시 정지 중에도 값을 바꿀 수 있게 한다 (씬은 일시 정지 중에도 `update`를 부른다, [analysis/architecture.md](../analysis/architecture.md)).
- **보기 도움(2차):** 값 비교(A/B 전환), 프리셋 저장, 왼쪽 화면 찍기.
- 가져오기: `src/editor/`는 `lib/`만 가져온다. `src/layers.test.ts`에 규칙을 더한다 (`engine/`, `content/`, `games/`, `home/` 금지, 그리고 `main.ts` 말고는 아무도 `editor/`를 가져오지 않음).

### 4.5 저장 경로 `tools/tuning/vitePlugin.mjs`

- 리소스 저장소 플러그인(`tools/assets/vitePlugin.mjs`)처럼 `apply: 'serve'`인 Vite 플러그인. 개발 서버에만 있다.
- `POST /__tuning/save` `{ file, values }`: `file`은 `src/content/<이름>/tuning.json`, `src/games/<이름>/tuning.json` 꼴만 받는다 (그 밖의 경로, `..`, 절대 경로는 400). 값은 스키마의 페이지·키 순서(편집기가 보낸 순서) 그대로, 들여쓰기 2칸 JSON에 벡터는 한 줄로, 끝 줄바꿈을 붙여 쓴다 (git 차이가 작게).
- 다른 곳(로컬 호스트 밖)에서 오는 요청을 막는다 (`Origin` 확인).
- 파일을 쓴 뒤 Vite가 페이지를 통째로 다시 불러오지 않게 한다 (편집 중 상태 유지). `tuning.json` 모듈은 HMR로 값만 받아들이거나, 플러그인이 방금 쓴 파일의 갱신을 건너뛴다.
- **여러 세션 주의:** 저장은 개발 서버를 띄운 폴더의 파일에 쓴다. 작업 브랜치의 워크트리에서 개발 서버를 띄워 편집해야 그 브랜치에 남는다 ([CLAUDE.md](../../CLAUDE.md)의 "브랜치와 커밋"). 패널에 지금 쓰는 폴더 경로를 보여 준다.

## 5. 한 번의 편집 흐름

```
npm run dev (작업 워크트리에서)
  → http://localhost:5173/?scene=meadow&edit
  → 왼쪽: 초원이 돈다 / 오른쪽: 첫 셰이더 페이지 (땅)
  → ▶ 로 넘겨 잔디 페이지 → 잎 ▸ 채도 0.70 → 0.62 (왼쪽 화면 즉시 반영)
  → ▶ 로 넘겨 하늘 텔레비전, 비, 렌즈 후처리 … 차례로 확인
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
| 나눈 화면 | 편집기를 켜고 끌 때 왼쪽 콘텐츠가 칸에 맞게 다시 그려짐(늘어나거나 잘리지 않음), 시작·일시 정지 화면과 조이스틱이 왼쪽 칸 안에 있음, 패널 폭을 바꿔도 같음 | 개발 서버 |
| 브라우저 | 콘텐츠마다 페이지를 처음부터 끝까지 넘기며 값 바꾸기 → 화면 반영 → 저장 → 다시 불러와도 유지, `gl.getError()` 0, 콘솔 오류 없음 | 개발 서버 |

**옮기기 전후 같은 화면:** 상수를 튜닝으로 옮기는 단계마다 값은 그대로 두므로 화면이 바뀌면 안 된다. 옮기기 전후 미리 보기 그림을 같은 자리에서 찍어 비교한다. 화면이 같으면 `updated`와 미리 보기는 고치지 않는다 ([rules/world.md](../rules/world.md): "화면이 그대로인 내부 정리는 넣지 않는다").

## 7. 개발 단계

| 단계 | 할 일 | 끝 조건 |
|---|---|---|
| 0 | D1~D9 결정, 이 계획서 고치기 (2026-11-29 완료) | "9. 결정"이 모두 정해짐 |
| 1 | `lib/tuning/` (스키마·값 객체·등록부·`onChange`), 저장 플러그인, 테스트 (2026-11-29 완료, 아래 "단계 1 결과") | `npm run test:only shared`, `npm run build` 통과 |
| 2 | `src/editor/`: 왼쪽 콘텐츠·오른쪽 패널로 나눈 화면, 한 장씩 넘기는 패널(머리줄·바로 가기·주소 기억), 값 조절·저장, `main.ts` 개발 전용 불러오기, 계층 규칙 (2026-11-29 완료, 아래 "단계 2 결과") | 시험용 페이지 두 장으로 엔진 씬과 미니 게임 하나씩에서 화면이 나뉘고, 넘기기·저장이 파일에 남음 |
| 3 | **초원으로 시범**: 잔디·바람·땅·안개·렌즈·캠코더부터, 다음 하늘 텔레비전·비·번개·거인. ③은 uniform으로 바꾸고 ④는 층 다시 만들기 (2026-11-29 완료, 아래 "단계 3 결과") | 옮기기 전과 같은 화면, 값 바꾸기·저장이 모두 됨 |
| 4 | 행성: 해·하늘·땅 색(`Environment`), 비눗방울, 지형 색 | 같음 |
| 5 | 미니 게임: 색칠 놀이(칠하기·하늘·빛줄기·외곽선), 뱀, 타워 뱀(공용 툰·외곽선 옵션을 공유 uniform으로), 체스(색·외곽선) | 같음 |
| 6 | 편의: 이 셰이더가 그리는 것 보기, 원문 파일 열기, A/B 비교, 프리셋, 화면 찍기(미리 보기 최신화와 잇기, D6) | 필요할 때 |
| 7 | 분석 문서 `analysis/tuningEditor.md`로 옮기고, 각 콘텐츠 분석 문서의 "수치" 절을 `tuning.json`을 가리키게 고침 | 이 계획서에 "완료" 표시 |

단계 3에서 초원을 먼저 하는 까닭: 셰이더가 가장 많고 ①~④가 모두 있어서, 여기서 막히는 것이 있으면 구조를 일찍 고칠 수 있다.

단계 3~5는 콘텐츠 폴더가 서로 독립이라 단계 2를 마친 뒤 콘텐츠마다 따로(다른 세션·브랜치로) 진행할 수 있다. 같은 파일을 건드리지 않으면 동시에 해도 된다.

### 단계 1 결과 (2026-11-29)

| 파일 | 내용 |
|---|---|
| `src/lib/tuning/schema.ts` | 값 종류(`number`, `int`, `bool`, `vec2~4`, `color`, `select`), 적용 방식(`live`, `rebuild`, `reload`), 셰이더 페이지(`label`, `files`, `shared`, `params`), 스키마 검사(`assertParam`), 저장 값 맞추기(`coerce`) |
| `src/lib/tuning/tuning.ts` | `Tuning`: 페이지별 값 객체 `values`, `set`(자르기·알림), `onChange`(페이지·키로 좁힘), `uniform`(값을 따라가는 `{ value }`), 바뀐 값(`isDirty`, `dirtyPages`), 되돌리기(`resetToSaved`, `resetToDefault`), `toJSON`, `markSaved`, 쓰이는 셰이더 표시(`setActive`), 읽을 때 생긴 문제 `problems` |
| `src/lib/tuning/index.ts` | `defineTuning(content, file, pages, saved)`: 만들고 등록부에 올림(문제가 있으면 콘솔 경고), `findTuning(content)`, `listTunings`, `onTuningsChanged` |
| `tools/tuning/save.mjs` | 저장 경로 검사(`tuningTarget`), JSON 쓰기(`formatTuning`), 로컬 요청 검사(`isLocalRequest`), 미들웨어(`POST /__tuning/save`: JSON만, 1MB까지 / `GET /__tuning/info`: 작업 폴더) |
| `tools/tuning/vitePlugin.mjs` | 개발 서버에만 붙고(`apply: 'serve'`), 편집기가 쓴 지 2초 안의 `tuning.json` 변경은 HMR을 건너뜀. `vite.config.ts`에 등록 |

- 배열 값은 늘 같은 배열 객체를 고쳐 쓴다. uniform이 배열을 쥐고 있으면 따로 옮기지 않아도 된다.
- 콘텐츠 id는 `?scene=`, `?game=` 값과 같게 짓는다. 편집기가 주소로 튜닝을 찾는다. `content/index.ts`는 모든 씬을 함께 불러오므로 등록부에는 열지 않은 씬의 튜닝도 있을 수 있다.
- 확인: `npm run test:only shared`(새 테스트 21개 포함), `npm run build` 통과. 이 워크트리에서 실제 Vite 개발 서버를 띄워 `/__tuning/info`, 로컬 저장(200, 파일 내용 확인), 다른 출처 저장(403)을 확인했다. 아직 쓰는 콘텐츠가 없어 화면은 바뀌지 않는다.

### 단계 2 결과 (2026-11-29)

| 파일 | 내용 |
|---|---|
| `src/editor/index.ts` | `installEditor()`: 주소의 `&edit`나 `` ` `` 키로 열고 닫음(다시 열면 보던 페이지), `&shader=`로 페이지 기억, `<html>`의 `is-editing`과 `--te-width`, 경계 끌어 패널 폭 바꾸기(`localStorage`), 패널 안의 키·마우스·휠·터치를 게임으로 보내지 않음, 패널에서 누른 채 끄는 동안 엔진의 마우스 시점 돌리기 막음, 등록부가 바뀌면 다시 붙임 |
| `src/editor/panel.ts` | `EditorPanel`: 머리줄(◀ 이름 번호 ▶, 바로 가기 목록 — 바뀐 페이지 `•`, 꺼진 셰이더 `(꺼짐)`), 원문 파일 줄, 함께 쓰는 값 링크(누르면 그 페이지로), 값 칸(lil-gui: 수·정수 슬라이더, 참거짓, 고르기, 색 고르기(선형 색은 sRGB로 보여 줌), 벡터와 1을 넘는 밝은 색은 성분마다 수 칸, `group`은 접는 무리), 값마다 바뀐 표시 `•`와 ↺(저장된 값)·⌂(기본값), 저장 줄(되돌리기·기본값·저장·다시 불러오기, 저장 폴더, 저장 뒤 `updated`·미리 보기 알림) |
| `src/editor/state.ts` | 주소 상태, 콘텐츠 id, 페이지 넘기기, 패널 폭, 색공간 바꾸기, 슬라이더 한 칸 (테스트 `state.test.ts`) |
| `src/editor/editor.css` | 나눈 화면(엔진 `#game`·`#video-layer`·`#screen`·`#pause-button`, 미니 게임 `#play`)과 패널 모양. 편집기 모듈이 불러오므로 배포 CSS에 없다 |
| `src/main.ts` | 씬·미니 게임을 연 뒤 `import.meta.env.DEV`이면 `import('./editor')` |
| `src/engine/input.ts` | 조이스틱 왼쪽·오른쪽을 캔버스 가운데로 나눔 |
| `src/layers.test.ts` | 편집기는 `lib/`만 가져오고 `main.ts`만 편집기를 가져옴, 편집기는 three.js 패키지에서 `lil-gui`만 |

- `live` 값은 슬라이더를 끄는 동안, `rebuild`·`reload` 값은 손을 뗄 때 튜닝에 넣는다. `reload` 값을 바꾸고 저장하면 "다시 불러오기" 단추가 나온다.
- 저장은 그 콘텐츠의 모든 페이지 값을 한 번에 쓴다. 저장 뒤 페이지는 다시 불러와지지 않는다 (편집 상태 유지).

브라우저 확인 (개발 서버, 이 작업 워크트리에서 띄움, 시험 튜닝을 개발 콘솔에서 `defineTuning`으로 등록):

| 항목 | 결과 |
|---|---|
| 초원 `?scene=meadow&edit&shader=grass` | 캔버스·시작 화면이 왼쪽 664px(화면 1024 − 패널 360), 그리기 버퍼도 664 × 768. 튜닝이 편집기보다 늦게 등록돼도 주소의 잔디 페이지로 열림 |
| 넘기기 | ▶ 단추와 패널 안 `]` 키로 다음 페이지, 번호 `2 / 2`, 원문 파일 줄, 함께 쓰는 값 링크 |
| 값 바꾸기·저장 | 채도 0.7 → 0.42: 값 객체에 들어가고 `•` 표시·바로 가기 `• 잔디`, 저장 단추로 `src/content/meadow/tuning.json`에 스키마 순서·벡터 한 줄로 써짐, 페이지는 다시 불러와지지 않고 표시가 지워짐 |
| `` ` `` 키 | 닫으면 캔버스 1024px로 돌아가고 주소에서 `&edit`가 빠짐, 다시 열면 패널이 돌아옴 |
| 뱀 `?game=snake&edit` | 판(#play, 캔버스)이 왼쪽 664px에 맞춰 다시 그려짐, 외곽선 두께 저장이 `src/games/snake/tuning.json`에 써짐 |
| 콘솔 오류 | 없음 |
| 배포 빌드 | `dist/`에 편집기 코드(`te-resizer`, `tuningEditor`) 없음 |

시험으로 쓴 `tuning.json` 두 개는 지웠다. 확인하지 않은 것: 실제 터치 기기의 조이스틱, 패널 경계 끌기를 손으로 해 보기, 실제 콘텐츠 값이 화면에 바로 반영되는 것(단계 3에서 콘텐츠를 옮기며 확인).

### 단계 3 결과 (2026-11-29)

초원의 보이는 값 80개를 셰이더 11장으로 옮겼다. 기본값은 옛 상수와 같아 화면은 그대로다 (`updated`, 미리 보기 그대로).

| 페이지 | 옮긴 값 | 읽는 곳 |
|---|---|---|
| 환경 (공용) | 해 방향·햇빛·앰비언트·하늘색·안개 거리·땅 색, 바람(방향·흔들림·세기·주기·돌풍 빠르기), 번개 빛(색·더하는 세기·방향 기울기) | `world.ts`의 `MEADOW_ENVIRONMENT`(게터), `objects/wind.ts`의 `WIND`, `objects/lightning.ts`의 `LIGHTNING` |
| 땅 | 너울 세기 (`reload`) | `objects/meadowTerrain.ts`의 `MEADOW.swellStrength` |
| 잔디 | 잎 키·긴 잎·폭·눕히는 거리, 밑동·끝 색(GLSL `const` → uniform), 채도, 땅 색으로 녹는 거리 | `graphics/grassLayer.ts`의 `GRASS_BLADE`, `shaders/grass.frag` |
| 하늘 텔레비전 / 빛 번짐 / 매단 줄 | 부품 색(정점 색을 다시 칠함), 채도, 화면 밝기·앞면 번짐 / 번짐 세기 / 길이·굵기·최소 픽셀·색 | `graphics/skyTvLayer.ts`, `shaders/skyTv.frag`, `skyTvGlow.frag` |
| 거인 | 몸 색, 안개 몫, 사라지는 거리 | `graphics/giantLayer.ts`, `shaders/giant.frag` |
| 번개 | 간격, 줄기 확률·폭, 밝기 몫, 구름 번쩍임 크기·세기 | `objects/lightning.ts`, `graphics/lightningLayer.ts`, `shaders/lightningGlow.frag` |
| 비 | 수, 상자 크기, 떨어지는·밀리는 빠르기, 줄기 길이·폭, 불투명도, 밝기 | `objects/rain.ts`의 `RAIN`, `graphics/rainLayer.ts` |
| 캠코더 화면 / 렌즈 후처리 | 그레인·주사선·비네트·바랜 색·떨림·여백·노출 튐·REC 깜빡임 / 왜곡·색 번짐·빗방울 | `objects/camcorder.ts`의 `CAMCORDER`, `graphics/camcorderLayer.ts`, `graphics/lensGraphics.ts` |

- 옮긴 방식: 옛 상수 객체를 튜닝 값을 읽는 게터로 바꿔 쓰는 곳은 그대로 두고, 한 번만 넣던 uniform은 층의 `update()`에서 매 프레임 넣는다. GLSL `const`는 uniform이 됐다.
- `lib/tuning/schema.ts`: `vec2`·`vec3`·`color`·`vec4` 값의 타입을 튜플(`[number, number, number]` 등)로 좁혀 `Vec3`로 바로 쓸 수 있게 했다.
- 옮기지 않은 것: 툰 음영 경계·단계(`TOON_EDGES`, `TOON_STEPS`), 잔디의 마른·찬 기운과 꽃 색, 텔레비전 방송 빛(`tvSignal.glsl`), HUD 도형, 잔디 격자(`GRASS_RINGS`), 텔레비전 스폰·거인·번개 모양 같은 배치 값.
- 확인: `npm run test:only meadow`(튜닝 문제 없음 검사 추가), `npm run test:only shared`, `npm run build`(배포에 편집기 없음). 브라우저에서 옮기기 전(`main`)과 뒤 화면이 같고 콘솔 오류 없음. 편집기 11장이 모두 열리고, 잔디 채도 0 → 잔디가 바로 회색, 텔레비전 몸통 빨강·비네트·안개 끝을 바꾸면 바로 보이고, 저장이 `tuning.json`에 써짐(되돌려 기본값과 같음을 확인).

## 8. 위험과 대응

| 위험 | 대응 |
|---|---|
| 상수를 옮기다 화면이 조금씩 달라짐 | 값은 그대로 옮기고 전후 그림을 비교한다. 계산식이 있는 값(`CABINET_CENTER_Y`처럼 다른 값에서 나온 것)은 튜닝하지 않고 계산으로 둔다 |
| 값 객체를 읽는 비용 (프레임마다) | 평범한 객체 속성 읽기라 상수와 같다. `Proxy`는 쓰지 않는다 |
| `rebuild` 값이 많아져 편집이 느림 | 바꿀 때마다가 아니라 손을 뗄 때(슬라이더 `change`) 다시 만든다 |
| 저장 파일이 다른 세션의 변경과 겹침 | 콘텐츠마다 파일이 따로이고, 커밋은 자기 파일만 넣는다 ([CLAUDE.md](../../CLAUDE.md)) |
| 개발 서버가 저장소 파일을 고쳐 씀 | 경로 목록을 좁게(콘텐츠 폴더의 `tuning.json`만) 두고, 로컬 요청만 받는다 |
| 나눈 화면에서 화면에 고정된 요소(`position: fixed`인 시작 화면·조이스틱·영상 층·미니 게임 셸)가 패널을 덮음 | `is-editing`일 때 그 요소들의 오른쪽 끝을 패널 폭만큼 당긴다. 화면 폭을 `window`로 재는 코드를 찾아 캔버스·셸 기준으로 고친다 (지금은 조이스틱 하나) |
| 셰이더 페이지가 너무 많거나 적음 (초원은 열 장 가까이, 2048은 없음) | 바로 가기 목록으로 건너뛰고, 셰이더가 없는 콘텐츠는 편집기를 열면 "페이지 없음"만 보인다 |
| 런타임 라이브러리 금지 규칙 | 편집기는 개발 전용이라 배포 묶음에 없다. `lil-gui`는 three.js 패키지에 들어 있어 새 의존성이 아니다 (D4, 2026-11-29 사용자 결정). 단계 2에서 `dist/`에 없는지 확인한다 |

## 9. 결정 (2026-11-29 사용자 결정, 모두 제안대로)

| | 물은 것 | 정한 것 |
|---|---|---|
| D1 | 편집 범위: 셰이더 uniform만인가, 셰이더에 닿는 시각 상수(색·크기·개수·카메라 시야)까지인가 | **보이는 모습을 정하는 값 전부**(게임 규칙 수치는 뺌). uniform만 하면 색·개수처럼 자주 고치고 싶은 값이 빠진다 |
| D2 | 편집기가 도는 곳: 개발 서버 전용인가, 배포 사이트에서도 (저장 없이) 열 수 있게 하나 | **개발 서버 전용**. 배포 화면은 컨셉대로 글 없는 화면만 둔다 |
| D3 | 여는 법: 주소 `&edit`, 단축키(예: `` ` ``), 둘 다 | **둘 다**. 주소로 열면 다시 불러와도 열려 있다 |
| D4 | 패널 UI: three.js에 들어 있는 `lil-gui`(`three/addons/libs/lil-gui.module.min.js`, 새 의존성 아님)를 쓰나, DOM으로 직접 만드나 | **틀은 직접, 값 칸은 `lil-gui`**. 나눈 화면·머리줄·넘기기·저장 줄은 정해진 모양이라 DOM으로 만들고, 페이지 안의 슬라이더·색 고르기는 `lil-gui`를 패널 안 칸에 넣어(`container`) 페이지를 넘길 때마다 새로 만든다. 개발 전용이다 |
| D5 | GLSL 원문 편집도 편집기에 넣나 | **넣지 않음**. 원문은 코드 편집기로 고치고 Vite가 다시 불러온다 |
| D6 | 저장할 때 `contents.json`의 `updated`도 편집기가 고치나, 사람이(Claude가) 커밋할 때 고치나 | **알림만**. 놀이 중 여러 번 저장하므로, 커밋할 때 한 번 고치고 미리 보기를 다시 찍는다 |
| D7 | 저장 단위: 콘텐츠마다 `tuning.json` 하나인가, 셰이더(층)마다 파일인가 | **콘텐츠마다 하나, 안은 셰이더 페이지별 키**(`{ "grass": { … }, "rain": { … } }`). 패널은 셰이더별로 보여 주되 파일은 콘텐츠 폴더가 독립이라는 기존 규칙과 맞고 적다 |
| D8 | 여러 셰이더가 함께 읽는 값(해 방향·색, 하늘·땅 앰비언트, 안개)과 셰이더에 닿지 않는 값(카메라 시야, 개수)은 어느 페이지에 두나 | **맨 앞에 "환경" 페이지 하나**를 두고 거기 모은다. 각 셰이더 페이지에는 그 셰이더가 읽는 공용 값을 이름만 보여 주고 누르면 환경 페이지로 간다 (같은 값을 두 곳에서 고치지 않게) |
| D9 | 공용 스타일을 여러 쓰임이 쓸 때(뱀의 몸·열매·판이 모두 `toon`) 페이지를 셰이더 하나로 두나, 쓰임마다 따로 두나 | **셰이더 하나, 안에 쓰임별 무리**. "적용된 셰이더를 하나씩"이라는 요청에 맞고 장 수가 늘지 않는다. 쓰임이 많아 길어지면 그때 나눈다. 메모: 어느 쓰임이 화면의 어디인지는 "이 셰이더가 그리는 것 보기"(2차)로 돕는다 |

## 10. 구현하며 고칠 문서

결정은 정해졌지만 규칙 문서에는 그 코드가 생기는 단계에서 적는다 (없는 폴더를 가리키는 규칙을 두지 않기 위해). 단계 1에서 `lib/tuning/`, 단계 2에서 `src/editor/`와 계층 검사를 더할 때 함께 고친다.

- [rules/world.md](../rules/world.md)의 "구조": `lib/tuning/`, `src/editor/`의 가져오기 규칙, "보이는 모습을 정하는 값은 `tuning.json`에 둔다".
- [rules/shading.md](../rules/shading.md): 새 셰이더의 조절 값은 튜닝 스키마로 밝힌다.
- [docs/README.md](../README.md) 색인, [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md)의 명령어·구조.
