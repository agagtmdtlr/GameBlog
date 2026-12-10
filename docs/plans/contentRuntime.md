# 콘텐츠 실행 구조 통합 개발 계획서

> 기준 커밋: `748ba60` (숨긴 콘텐츠를 지운 뒤의 main)

씬(`content/`), 미니 게임(`games/`), 메인 페이지(`home/`)를 서로 다른 실행 틀로 나눈 지금 구조를, **하나의 실시간 실행 틀 위에 그래픽 공간·조작·상호작용·시뮬레이션·길잡이 모듈을 조합해 콘텐츠를 만드는 구조**로 바꾸는 계획이다.

- **상태:** 진행 중. 결정 R1~R7을 모두 정했다 (2026-12-10 사용자, R3은 같은 날 "지운다"로 바꿈). 단계 1(미니 게임 계층 걷기), 단계 2(실행 틀 일반화), 단계 3(쓰지 않는 그리기 경로 걷기), 단계 4(공용 콘텐츠를 모듈로), 단계 5(이름·주소)를 했다. 단계 3은 로컬 화면 확인이 남았다. 단계 2·3의 결과는 아래 "단계 2에서 한 것", "단계 3에서 한 것"과 [analysis/architecture.md](../analysis/architecture.md) "실행 틀과 콘텐츠의 약속"에 있다.
- **지킬 규칙:** [rules/world.md](../rules/world.md)의 "구조" (이 계획이 확정되면 그 절을 고친다), [rules/threejs.md](../rules/threejs.md)
- **지금 구조:** [analysis/architecture.md](../analysis/architecture.md), 메인 페이지 [analysis/home.md](../analysis/home.md), 지운 게임 [analysis/removedContents.md](../analysis/removedContents.md)

## 1. 사용자 요청 (2026-12-10)

1. 씬과 미니 게임은 모두 3D/2D 공간을 실시간 루프로 시뮬레이션하는 콘텐츠다. 다른 것은 플레이하는 방식뿐이다. 콘텐츠는 그래픽 공간에 조작, 상호작용, 시뮬레이션 모듈이 합쳐져 만들어져야 한다. 이 관점에서 구조를 평가하고 개선 계획을 세운다.
2. 주소 `?scene=`·`?game=`은 하나로 통일한다.
3. 메인 페이지도 같은 구조다. 다른 콘텐츠로 가는 링크 지도를 가진 진입 콘텐츠일 뿐이고, 다른 콘텐츠에는 메인으로 돌아가는 장치가 들어간다.

## 2. 지금 상태 (`748ba60`)

| 실행 틀 | 콘텐츠 | 비고 |
|---|---|---|
| 엔진 (`engine/app.ts`) | 초원(`meadow`), 구체 들판(`spheres`), 홀로그램 들판(`holo`), Sponza(`sponza`) | 모든 공개 콘텐츠 |
| 미니 게임 계층 (`games/`, `lib/gameShell/`) | 없음 (`GAMES`는 빈 목록) | 게임 다섯은 2026-12-09에 지웠다. 계층, `GameDefinition`, `main.ts`의 `?game=` 갈래, `lib/gameShell/`은 "새 게임을 위해" 남아 있다. `lib/gameShell`에서 지금 쓰는 것은 `main.ts`의 `showStartError` 하나뿐이다 |
| 메인 페이지 (`home/handheldPage.ts`) | 휴대용 게임기 | 제 rAF 고리, 제 입력(레이캐스트 버튼·밀기·키), 덮이면 `suspend`·`resume`. 숨긴 보기(코믹 프레임 `comicPage.ts`, 카드 목록 `cardListPage.ts`)의 코드도 남아 있다 |

## 3. 평가

### 결론

지금의 나눔은 "콘텐츠의 종류"가 아니라 **"실행 틀이 셋"**인 구조다. 경계를 가르는 기준이 "이동·시점 조작을 쓰는가"(플레이 방식)라서, 요청이 모듈로 보아야 한다고 한 바로 그 요소가 실행 틀 전체를 가른다. 요청의 지적은 코드와 기록에서 확인된다.

그리고 **지금이 합치기 가장 싼 때다.** 미니 게임이 하나도 없어서 옮길 게임이 없고, 엔진 위 콘텐츠는 씬 넷과 메인 페이지뿐이다. 새 게임을 지금 구조로 더하면 아래 표의 중복이 다시 생긴다.

### 근거 1: 게임이 있던 때의 중복 (`492373c`, 지우기 직전)

게임을 따로 둔 결과, 실행 틀이 해야 할 일을 게임마다 다시 만들었다.

| 역할 | 씬 (엔진) | 미니 게임 (`492373c`) |
|---|---|---|
| 프레임 고리 | `App.frame()` (rAF, 0.1초 상한) | `lib/gameShell`의 `runFrames` (rAF, 0.1초 상한) |
| 고정 간격 시뮬레이션 | `FixedStepper` (120Hz, 보간 `alpha`) | 게임마다 따로: 뱀 `pending`·`1/speed` 누적, 타워 뱀 `World.alpha`·`ENEMY_STEP` 누적 |
| 놀이 상태 | `App`의 `'start'｜'playing'｜'paused'` | 뱀·타워 뱀에 같은 `type Phase = 'ready'｜'run'｜'pause'｜'over'`를 두 번 선언, 색칠 놀이는 `paused` 플래그 |
| 입력 | `Input` → `Controls`(앞뒤·옆·위아래·빠르게·시점) | 게임마다 `keydown`·`pointer*` 직접. 색칠 놀이의 `MOVE_KEYS`·`walk()`는 `Controls`와 같은 값을 다시 만듦. 끌어서 꺾기 세 벌 |
| 자유 이동 카메라 | `content/common/flyCamera.ts` | `games/coloring/freeCamera.ts` (계층 규칙상 공용을 가져올 수 없음) |
| 렌더러·WebGL2 검사·실패 안내 | 엔진 렌더러 + `App.create` + `ui/overlay.ts` | `createGameRenderer` + `webgl2Available` + `showStartError` |
| 돌아가기 | 엔진 안내 화면 `#screen-home` | 게임 다섯이 각자 `home.href = './'` 단추 |
| 개발 창구·정리 | `window.__game`, `dispose` | `__snake`, `__towerSnake`…, 정리 없음 |

### 근거 2: 지금 코드

- **조작이 실행 틀에 박혀 있다:** `App.readControls`가 WASD·방향키·Q/E·Shift·조이스틱을 `Controls` 하나로 정하고, 포인터 잠금과 "눌러서 시작" 화면도 `App`이 정한다. 다른 조작(누르기, 칸 꺾기)을 쓰는 콘텐츠는 엔진에 들어갈 자리가 없다.
- **엔진의 그리기 목록은 아무도 쓰지 않는다** (2026-12-10 단계 2 뒤 확인, 처음 평가의 "초원만 쓴다"를 고침): `FrameData` 그리기 목록(툰 재질 `DrawItem`)을 씬 넷 모두 비워 둔다. 초원의 `buildDrawList()`도 `[]`다 (1인칭이라 캐릭터를 그리지 않고, 땅은 층이 그린다: 2026-11-29 사용자 요청). 씬 넷은 모두 `RenderLayer`(three.js 직접)로 그린다. 그리기의 실제 공통 바탕은 "three.js 장면 + 층 + 후처리(`lib/shading/post`)"다.
- **메인 페이지가 세 번째 실행 틀이다:** 휴대용 게임기는 3D 장면·고리·입력·멈춤을 따로 가진다. 배치 앱(`layout.html?content=home`)과 튜닝 경로(`src/home/<이름>/tuning.json`)는 이미 메인 페이지를 콘텐츠 하나로 다룬다.
- **길잡이가 흩어져 있다:** 콘텐츠 열기는 `home/contentFrame.ts`(주소 가로채기 + iframe 틀), 돌아가기는 엔진 `#screen-home`과 `lib/contentFrame`의 `routeHomeLinksToParent`, 주소 읽기는 `main.ts`·`lib/contentFrame`·`home/contentFrame.ts`·`home/comicContents.ts`·`editor/state.ts`·`tools/dev/edit.mjs`에 따로 있다.

### 지킨다

- 상태와 그리기의 분리: 월드·오브젝트 상태는 GPU·DOM 없이 테스트한다 (`graphics/`에만 three.js).
- 콘텐츠 폴더끼리 독립, 실행 틀이 콘텐츠를 모름, `src/layers.test.ts`의 가져오기 검사.
- 공용 모듈 `lib/`(`shading/`, `save/`, `tuning/`, `editable/`, `sceneObjects/`, `culling/`, `frameMeter/`).
- 콘텐츠를 고를 때만 그 코드를 불러오기 (`import()` 청크).

## 4. 목표 구조

```
main.ts ── 콘텐츠 등록부 (CONTENTS) ── content/<id>/index.ts (ContentDefinition)
   │        ?content=<id>, 없으면 home       │ 고른 모듈을 조합
   └── runtime/ (실행 틀 하나)               ├── 그래픽 공간: 장면·카메라·층·후처리
         고리·시계·놀이 상태·원시 입력·       ├── 조작: 걷기·나는 시점 / 누르기·끌기 / (칸 꺾기)
         렌더러·콘텐츠 틀                    ├── 상호작용: 고르기(레이캐스트)·충돌
                                            ├── 시뮬레이션: 고정 간격, 박자(Ticker), 물리, 캐릭터, 기록
                                            └── 길잡이: 링크 지도(home) / 돌아가기(그 밖)
```

### 실행 틀 (`runtime/`, 지금 `engine/`에서 콘텐츠·조작 방식과 무관한 것)

- **고리와 시계:** 프레임 고리 하나. 고정 간격 진행(`fixedStep(dt)`, 간격은 콘텐츠가 정함, 기본 120Hz)과 보간 `alpha`, 프레임 단위 `update`. 느린 박자는 시뮬레이션 모듈 `Ticker`가 고정 간격을 받아 센다.
- **놀이 상태:** `ready → playing ⇄ paused → over → ready`. 떠날 때(탭 가림·콘텐츠 틀에 덮임) 멈춤을 틀이 맡는다. 시작·멈춤 화면은 모듈로 고른다 (R4).
- **입력:** 키보드·포인터·터치의 원시 상태 하나. 조작 방식은 모듈이 이것을 읽어 만든다.
- **렌더러:** three.js 렌더러를 틀이 한 번 만든다 (WebGL2 검사, 픽셀 비율 상한, 크기 따라가기, 실패 안내 한 곳). `lib/gameShell`은 여기로 합쳐 없앤다.
- **주소와 콘텐츠 틀:** `?content=<id>` 하나 (없으면 `home`). 옛 `?scene=`·`?game=`은 받아서 `history.replaceState`로 새 주소로 바꾼다. 메인 페이지를 메모리에 둔 채 다른 콘텐츠를 위에 덮는 틀(지금 `home/contentFrame.ts`·`lib/contentFrame`)도 여기로 옮기고, 덮인 콘텐츠는 `paused`가 된다.
- **콘텐츠 약속:**

```ts
interface ContentDefinition {
  readonly id: string;                            // 주소 ?content= 값, 등록부에서 겹치지 않음 (테스트)
  create(ctx: RuntimeContext): ContentInstance;   // ctx: root, renderer, input, clock, session, navigation, onError
}
interface ContentInstance {
  fixedStep?(dt: number): void;
  update(seconds: number, alpha: number): void;
  render?(alpha: number): FrameView;              // 카메라·빛만 { camera, environment } (단계 3)
  dispose(): void;
  readonly debug?: Readonly<Record<string, unknown>>;  // 모두 window.__content로
}
```

### 메인 페이지는 진입 콘텐츠

메인 페이지는 다른 콘텐츠와 같은 구조이고, 다른 점은 둘뿐이다: 주소에 `?content=`가 없으면 여는 콘텐츠(id `home`)이고, **링크 지도** 모듈을 쓴다. 다른 콘텐츠는 **돌아가기** 모듈을 쓴다. 두 모듈 모두 콘텐츠를 가져오지 않고 id와 주소로만 가리키므로 폴더 독립은 그대로다. 로딩 노이즈 전환(`staticScreen.ts`)은 메인 페이지 콘텐츠의 그래픽으로 남긴다.

### 모듈 (`lib/` 아래, 콘텐츠가 골라 쓴다)

| 갈래 | 모듈 | 지금 있는 곳 |
|---|---|---|
| 조작 | 걷기·나는 시점(`Controls`, 조이스틱, 포인터 잠금) | `engine/controls/` (단계 2에서 `engine/input.ts`·`App.readControls`를 뗌) |
| 조작 | 누르기·끌기·밀기 | `home/handheldPage.ts`(버튼 레이캐스트·화면 밀기), `lib/editable/pick.ts` |
| 조작 | 칸 꺾기(방향키 + 끌기) | 지금 없음. 처음 필요한 게임이 만든다 (`492373c`의 뱀·2048 참고) |
| 카메라 | 나는 카메라 | `lib/camera/flyCamera.ts` (단계 4, 구체 들판·홀로그램·Sponza) |
| 시뮬레이션 | 고정 간격, 박자(`Ticker`), 충돌 | 고정 간격·`Ticker`는 `engine/physics/`, 충돌은 `lib/physics/` (단계 4) |
| 시뮬레이션 | 캐릭터 몸·걸음·NPC | `lib/character/` (단계 4, 초원) |
| 그래픽 | 텔레비전 모양·부품 지오메트리 | `lib/tv/` (단계 4, 초원) |
| 그래픽 | 툰 그리기 목록(`FrameData`·`Graphics`) | 쓰는 콘텐츠가 없어 모듈로 만들지 않고 단계 3에서 지웠다 (R3, [analysis/architecture.md](../analysis/architecture.md) "지운 엔진 그리기 경로") |
| 그래픽 | 층·후처리·공용 셰이더 | `lib/shading/` (그대로) |
| 기록 | 기록장 | `lib/save/` (그대로) |
| 길잡이 | 링크 지도 | `home/comicContents.ts`의 목록 읽기·정렬, `home/handheldPage.ts`의 고르기 |
| 길잡이 | 돌아가기 | 시작·멈춤 화면 모듈(`engine/ui/playScreen.ts`) 카드의 `#screen-home`, `lib/contentFrame`의 `routeHomeLinksToParent` |

### 계층 규칙 (새 `layers.test.ts`)

- `runtime/`은 콘텐츠(메인 페이지 포함)를 가져오지 않는다. 모듈(`lib/`)은 `runtime/`의 약속 타입만 가져올 수 있고 콘텐츠를 가져오지 않는다.
- 콘텐츠끼리는 서로 가져오지 않는다. 두 콘텐츠가 함께 쓸 것은 모듈로 올린다 (`content/common/`은 없앤다).
- three.js는 `runtime/`의 렌더러, 그래픽 모듈, 콘텐츠의 `graphics/`·`*Graphics.ts`에서만.
- 상태와 시뮬레이션 모듈은 GPU·DOM에 기대지 않는다 (지금과 같다).

## 5. 단계

단계마다 따로 반영할 수 있고, **보이는 모습과 놀이는 바꾸지 않는다** (그래서 `contents.json`의 `updated`도 그대로). 단계마다 테스트를 더하고, 그리기·조작이 바뀌는 단계는 브라우저에서 바뀐 콘텐츠를 확인한다.

| 단계 | 할 일 | 바뀌는 곳 | 확인 |
|---|---|---|---|
| 1. 미니 게임 계층 걷기 (2026-12-10 함) | 빈 계층을 지우고 엔진 하나로 모은다: `games/`(`GameDefinition`, 빈 `GAMES`), `main.ts`의 `?game=` 갈래, `lib/gameShell/`(`showStartError`는 엔진 안내로), `layers.test.ts`의 게임 규칙, 튜닝 저장 경로의 `src/games/`. 옛 `?game=` 주소는 메인 페이지로 | `src/games/`, `main.ts`, `lib/gameShell/`, `layers.test.ts`, `tools/tuning/save.mjs`, `tools/test/projects.mjs`, `vite.config.ts`, 문서 | `npm test`, 빌드, 씬 넷 열기 |
| 2. 실행 틀 일반화 (2026-12-10 함) | `App`에서 조작을 뗀다: 시계(`FixedStepper` 간격 설정, `Ticker`), 놀이 상태 기계(`over` 포함), 원시 입력과 걷기·나는 조작 모듈, 시작·멈춤 화면 모듈. 콘텐츠 약속을 `ContentDefinition`·`ContentInstance`로 바꾸고 씬 넷을 옮긴다 | `engine/app.ts`, `engine/scene.ts`, `engine/input.ts`, `engine/ui/`, 씬 넷 `index.ts` | 시계·상태·조작 단위 테스트(DOM 없이), 씬 넷의 이동·시점·멈춤 손 확인 |
| 3. 쓰지 않는 그리기 경로 걷기 (R3, 2026-12-10 함, 로컬 화면 확인 남음) | 아무도 쓰지 않는 엔진 그리기 경로를 지운다: 툰 그리기 목록(`FrameData.items`·`DrawItem`·메시 풀·툰 셰이더), 엔진 그림자 패스, 빌보드, CPU 스키닝, 영상 화면, 캐릭터 오클루전, 이것만 쓰는 `Graphics` 함수(`defineMesh`·`defineSkinnedMesh`·`defineShader`·빌보드 두 함수·영상 두 함수)와 정점 속성 추상화. 남는 것: 층·후처리·하늘 상자·`canvas`·`viewProjection`, 콘텐츠의 `render`는 카메라·빛만. 지운 커밋과 되살리는 길을 분석 문서에 남긴다. 아래 "단계 3 전에 정한 것"대로 한다 | `engine/render/`, 씬 넷 `index.ts` | 씬마다 바꾸기 전과 같은 장면, `gl.getError()` 0 |
| 4. 공용 콘텐츠를 모듈로 (2026-12-10 함) | `content/common/`(나는 카메라, 캐릭터, 텔레비전)을 `lib/` 모듈로 올린다 | `content/common/`, 쓰는 씬 | 이동·캐릭터 테스트 |
| 5. 주소·폴더·이름 (2026-12-10 함) | `engine/` → `runtime/`. 주소 `?content=<id>` 하나 (옛 `?scene=`은 바꿔 씀), `contents.json`의 `open`은 `{ "content": "<id>" }`. 등록부 id 겹침 테스트. 주소를 읽는 곳을 모두 고친다 | `main.ts`, `lib/contentFrame`, `home/contentFrame.ts`, `home/comicContents.ts`, `editor/state.ts`, `tools/dev/edit.mjs`, `contents.json`, `layers.test.ts` | 전체 `npm test`, 빌드, 모든 콘텐츠를 새·옛 주소로 열기 |
| 6. 메인 페이지를 콘텐츠로 | `home/`을 콘텐츠 `home`으로: 휴대용 게임기 고리·입력·멈춤을 실행 틀로, 링크 지도·돌아가기·콘텐츠 틀을 길잡이 모듈로. 숨긴 보기는 R7대로 | `home/`, `lib/contentFrame/`, `engine/ui/overlay.ts`의 `#screen-home` | 메인에서 콘텐츠 열고 돌아오기(노이즈 전환), 액정 고르기·버튼·밀기, 덮인 동안 멈춤 |
| 7. 문서 | 분석 문서를 새 구조로 고치고 이 계획서를 지운다 (결정은 분석 문서 "결정"으로). `removedContents.md`의 되살리기 절차도 새 구조에 맞춘다 (지운 게임은 `ContentDefinition`으로 옮겨야 붙는다) | `analysis/architecture.md`, `rules/world.md` "구조", `analysis/home.md`, `analysis/removedContents.md`, README 두 개, `PROJECT_OVERVIEW.md` | `repo` 테스트(문서 링크) |

새 놀이(누르기·칸 꺾기 같은 게임)는 이 단계 뒤에 콘텐츠 하나로 더하고, 필요한 조작 모듈을 그때 만든다.

### 단계 2에서 한 것 (2026-12-10)

- **시계:** `FixedStepper`에 `setStep`, 기본 간격 `DEFAULT_FIXED_STEP_SECONDS`(1/120초)·상한 `MAX_FRAME_SECONDS`(0.1초)를 내보냄. 콘텐츠는 `ctx.clock.setFixedStep`으로 정한다. 박자 `physics/ticker.ts`의 `Ticker`(고정 걸음을 세어 찬 박자 수, `progress`). 부동소수 오차로 박자가 한 걸음 늦지 않게 아주 작은 여유를 둔다.
- **놀이 상태:** `engine/session.ts`의 `PlaySession` (`ready → playing ⇄ paused`, `playing → over → ready`, `play()`). 탭 가림 멈춤은 실행 틀이 맡는다.
- **입력:** `engine/input.ts`는 원시 입력(키·포인터 이동·터치를 `listen`으로 나눔, DOM 이음은 `createDomInput`)만. 걷기·나는 조작은 `engine/controls/walkFly.ts`(읽기, DOM 없음)와 `walkFlyControls.ts`(포인터 잠금·조이스틱 그리기).
- **화면 (R4):** `engine/ui/overlay.ts`를 실패 안내(`ui/notice.ts`, 실행 틀)와 시작·멈춤 화면 모듈(`ui/playScreen.ts`)로 나눔. 두 쪽이 같은 카드(`ui/screenCard.ts`)를 쓴다.
- **약속:** `engine/scene.ts` → `engine/content.ts`(`ContentDefinition`·`ContentInstance`·`RuntimeContext`·`Clock`), 등록부 `SCENES`·`findScene` → `CONTENTS`·`findContent`, 개발 창구 `__game` → `__content`. 프레임 진행은 DOM 없이 테스트하려고 `engine/loop.ts`(`ContentLoop`)로 뗐다.
- **초안과 다르게 한 것:** (1) `ContentInstance`에 `beforeStep?(seconds)`를 더했다. 조작을 고정 걸음 전에 읽어야 옮기기 전과 같은 걸음이 나온다 (`update`에서 읽으면 한 프레임 늦다). (2) 조작·화면 모듈은 아직 `engine/` 안에 둔다. 계층 규칙상 `lib/`은 `engine/`을 가져올 수 없어서, `lib/`으로 올리는 것은 규칙을 고치는 단계 4·5와 함께 한다. (3) `RuntimeContext`의 `root`는 `canvas`로, `navigation`은 단계 6에서 더한다. (4) `render?`는 아직 `FrameData`를 돌려준다 (단계 3에서 카메라·빛만 남긴다).

### 단계 3 전에 정한 것 (2026-12-10 사용자)

1. **공용 콘텐츠의 그리기 코드:** 단계 3에서 함께 지운다. 초원이 쓰는 캐릭터 몸·걸음과 텔레비전 모양은 남는다.
2. **카메라·빛을 받는 곳:** `render(alpha)`는 `{ camera, environment }`만 돌려준다. `Environment`에서 툰 렌더러만 읽던 `moonColor`, `nightAmbient`, `shadowRadius`, `shadowCenter`, `worldCenter`를 뺀다.
3. **`render`가 없는 콘텐츠의 화면:** 지금처럼 둔다 (마지막 그림이 남음). 단계 6(메인 페이지)에서 정한다.
4. **확인 자리:** 로컬 세션에서 본다. 클라우드 PR에는 "로컬 화면 확인 필요"를 적고, 씬 넷(Sponza 모델 포함)을 바꾸기 전과 견주고 `gl.getError()` 0을 본다.

### 단계 3에서 한 것 (2026-12-10)

- **지운 것:** "단계 3 전에 정한 것"대로. 목록, 남은 약속(`FrameView { camera, environment }`, `Graphics`의 `setSkybox`·`addLayer`·`setScreenPasses`·`canvas`·`viewProjection`), 되살리는 길(커밋 `7cad6c5`)은 [analysis/architecture.md](../analysis/architecture.md) "지운 엔진 그리기 경로"에 있다.
- **초안과 다르게 한 것:** `mergeParts`는 텔레비전 부품만 써서 텔레비전 그래픽 파일로 옮겼다. 캔버스 `alpha: true`는 영상 화면을 지운 뒤에도 둔다 (층의 섞임이 달라지지 않게). 캐릭터 모델 리소스 `character`는 불러오는 코드가 없어졌지만 매니페스트에 둔다.
- **확인:** `npm test`, 빌드. 화면은 결정 4대로 로컬에서 씬 넷(Sponza 모델 포함)을 전후 견주고 `gl.getError()` 0을 본다.

### 단계 4에서 한 것 (2026-12-10)

`content/common/`을 `lib/camera/`·`lib/character/`·`lib/tv/`로 옮기고 없앴다. 함께 수학·난수는 `lib/math/`, 충돌은 `lib/physics/`로. 계층 규칙은 "`lib/`은 약속 타입(`engine/frame`, `engine/content`)만 `import type`"으로 고쳤다. 조작·화면 모듈은 `input.ts`·`session.ts`·`ui/screenCard.ts`에 기대어 엔진에 두고 단계 5에서 정한다. 자세한 것은 [analysis/architecture.md](../analysis/architecture.md) "계층".

### 단계 5에서 한 것 (2026-12-10)

`src/engine/` → `src/runtime/`. 주소는 `?content=<id>` 하나, 읽기·만들기는 `lib/contentFrame`에 모았다. 옛 `?scene=`은 같은 id로 읽고 `main.ts`가 주소창을 `replaceState`로 고치며, `?game=`은 지운다. `contents.json`의 `open`은 `{ "content": "<id>" }`, 등록부 id 테스트는 `content/index.test.ts`. [analysis/architecture.md](../analysis/architecture.md) "주소". 조작·화면 모듈은 `runtime/` 안에 그대로 둔다.

### 단계 2 뒤에 남은 것

- 씬 넷의 `create`에 `PlayScreen`·`WalkFlyControls` 만들기와 `dispose`가 똑같이 네 번 있다. 모듈이 늘면 `ctx`에 정리 목록(`own(disposable)`)을 두는 것을 생각한다.
- 브라우저 확인은 클라우드 헤드리스(SwiftShader)에서 했다. Sponza 모델은 클라우드 네트워크가 R2를 막아 보지 못했다. 실제 기기 조작감(포인터 잠금, 휴대폰 조이스틱)은 로컬에서 한 번 본다.

## 6. 위험과 대응

- **조작 감각 바뀜:** 단계 2는 시점 감도, 조이스틱, 포인터 잠금, 120Hz 물리를 옮긴다. 옮기기 전후 같은 입력에 같은 `Controls`·같은 걸음 수가 나오는지 테스트로 견준다.
- **장면 바뀜:** 단계 3·4·6은 그리기를 건드린다. 씬마다 바꾸기 전 화면과 견준다. 클라우드 세션은 브라우저 미리 보기와 미리 보기 그림 찍기를 못 하므로, 이 단계는 로컬 세션에서 하거나 PR에 "로컬 화면 확인 필요"를 적는다.
- **큰 이동의 충돌:** 단계 5(이름·주소)와 6(메인 페이지)은 다른 세션의 작업과 부딪히기 쉽다. 진행 중인 콘텐츠·메인 페이지 작업이 없을 때 한다.
- **규칙 문서와 어긋남:** [rules/world.md](../rules/world.md)의 "구조"는 2026-11-24 사용자 결정이고 미니 게임 분리도 규칙에 있다. 단계 1을 넣기 전에 이 계획의 결정으로 그 절을 고친다.

## 7. 결정

| 번호 | 물음 | 정한 것 (2026-12-10 사용자, 추천대로) |
|---|---|---|
| R1 | 폴더 | **정함:** `content/<id>` 하나 (게임 폴더가 비어 있어 옮길 것이 없다) |
| R2 | 주소 | **정함 (2026-12-10 사용자):** `?content=<id>` 하나. 배치 앱의 `layout.html?content=`과 같은 이름이고, 튜닝·편집기는 이미 id 하나로 찾는다. 옛 `?scene=`·`?game=`은 받아서 새 주소로 바꾼다 (밖에 걸린 링크 보호) |
| R3 | 툰 그리기 목록(`FrameData`·`DrawItem`)과 그것만 쓰는 엔진 그리기 경로 | **바꿈 (2026-12-10 사용자, 추천대로):** 지운다. 처음에는 "선택 그래픽 모듈로 남긴다"(초원이 쓴다는 전제)로 정했으나, 단계 2 뒤 확인하니 초원도 목록을 비워 두어 쓰는 콘텐츠가 없다. 모듈은 처음 필요한 콘텐츠가 만든다는 원칙대로 지우고, 지운 커밋을 기록해 다시 필요하면 그때 모듈로 만든다 (단계 3) |
| R4 | 시작·멈춤 화면 | **정함:** 실행 틀은 상태만 갖고, 화면은 콘텐츠가 고르는 모듈 (씬 넷은 지금 화면, 메인 페이지는 화면 없음) |
| R5 | 메인 페이지 | **정함 (2026-12-10 사용자):** 진입 콘텐츠로 옮긴다 (단계 6) |
| R6 | 순서 | **정함:** 1 → 7. 1은 지금 바로 해도 화면이 바뀌지 않고, 2 뒤 다시 평가해도 된다 |
| R7 | 숨긴 보기(코믹 프레임·카드 목록, 2026-12-02부터 숨김, 코드는 남음) | **정함:** 옮기지 않고 지운다 (기록은 `removedContents.md`에). 다시 쓰려면 링크 지도 모듈 위에 새로 |
