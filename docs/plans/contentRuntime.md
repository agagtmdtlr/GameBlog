# 콘텐츠 실행 구조 통합 개발 계획서

> 기준 커밋: `2d92802`

씬(`content/`), 미니 게임(`games/`), 메인 페이지(`home/`)를 서로 다른 실행 틀로 나눈 지금 구조를, **하나의 실시간 실행 틀 위에 그래픽 공간·조작·상호작용·시뮬레이션 모듈을 조합해 콘텐츠를 만드는 구조**로 바꾸는 계획이다.

- **상태:** 계획. 결정(R1~R6)을 기다린다.
- **지킬 규칙:** [rules/world.md](../rules/world.md)의 "구조" (이 계획이 확정되면 그 절을 고친다), [rules/threejs.md](../rules/threejs.md)
- **지금 구조:** [analysis/architecture.md](../analysis/architecture.md)

## 1. 사용자 요청 (2026-12-10)

씬과 미니 게임은 모두 3D/2D 공간을 실시간 루프로 시뮬레이션하는 콘텐츠다. 다른 것은 플레이하는 방식뿐이다. 그러므로 콘텐츠는 그래픽 공간에 조작, 상호작용, 시뮬레이션 모듈이 합쳐져 만들어져야 한다. 이 관점에서 지금 구조를 평가하고 개선 계획을 세운다.

## 2. 평가

### 결론

지금의 나눔은 "콘텐츠의 종류"가 아니라 **"실행 틀이 둘"**인 구조다. 그 경계를 가르는 기준이 "이동·시점 조작을 쓰는가"(플레이 방식)라서, 요청이 모듈로 보아야 한다고 한 바로 그 요소가 실행 틀 전체를 가르고 있다. 그 결과 같은 일을 두 번(어떤 것은 세 번) 구현하고, 한쪽 모듈을 다른 쪽이 쓰지 못한다. 요청의 지적은 코드에서 확인된다.

### 근거: 같은 일을 따로 구현한 곳

| 역할 | 씬 (엔진) | 미니 게임 |
|---|---|---|
| 프레임 고리 | `engine/app.ts`의 `frame()` (rAF, 0.1초 상한) | `lib/gameShell`의 `runFrames` (rAF, 0.1초 상한) |
| 고정 간격 시뮬레이션 | `engine/physics/fixedStepper.ts` (120Hz, 보간 `alpha`) | 게임마다 따로: 뱀 `pending`·`1/speed` 누적, 타워 뱀 `World.alpha`와 `ENEMY_STEP` 누적 |
| 놀이 상태 | `App`의 `'start'｜'playing'｜'paused'` | 뱀·타워 뱀에 같은 `type Phase = 'ready'｜'run'｜'pause'｜'over'`를 두 번 선언, 색칠 놀이는 `paused` 플래그 |
| 떠날 때 멈춤 | `App` 생성자의 `visibilitychange` | `whenLeaving` (뱀·타워 뱀), 색칠 놀이는 따로 |
| 입력 | `engine/input.ts`의 `Input` → `Controls`(앞뒤·옆·위아래·빠르게·시점) | 게임마다 `keydown`·`pointer*` 직접. 색칠 놀이는 `MOVE_KEYS`·`keys`·`walk()`로 `Controls`와 같은 값을 다시 만든다. 끌어서 꺾기는 뱀·타워 뱀·2048에 세 벌 |
| 자유 이동 카메라 | `content/common/flyCamera.ts` | `games/coloring/freeCamera.ts` (계층 규칙상 공용을 가져올 수 없다) |
| 렌더러 만들기와 WebGL2 검사 | `engine/render/renderer.ts` + `App.create`의 검사 | `lib/gameShell/graphics/renderer.ts`의 `createGameRenderer` + `webgl2Available` |
| 시작 실패 안내 | `engine/ui/overlay.ts` | `showStartError` (같은 말을 따로 둔다) |
| 개발 창구 | `window.__game` (엔진이 모아 둔다) | `window.__snake`, `__towerSnake`… 게임마다 이름이 다르다 |
| 정리 | `SceneInstance.dispose` | 없음 (iframe째 지움에 기댄다) |

메인 페이지의 휴대용 게임기(`home/handheldPage.ts`)도 제 rAF 고리를 따로 돈다 (세 번째 실행 틀). 메인 페이지로 돌아가는 장치도 흩어져 있다: 게임 다섯이 각자 `home.href = './'` 단추를 만들고, 씬은 엔진 안내 화면의 `#screen-home`을 쓰며, 콘텐츠 틀 안에서는 `lib/contentFrame`의 `routeHomeLinksToParent`가 그 링크들을 가로챈다.

### 근거: 엔진의 그리기 길이 씬 사이에서도 갈라져 있다

엔진 렌더러의 `FrameData` 그리기 목록(툰 재질, `DrawItem`)을 쓰는 씬은 행성·초원 둘뿐이다. 구체 들판·Sponza는 `items: []`를 돌려주고 모두 `RenderLayer`(three.js 직접)로 그린다. 미니 게임은 three.js를 게임 `graphics/`에서 직접 쓴다. 실제 쓰임을 보면 그리기의 공통 바탕은 "three.js 장면 + 층 + 후처리(`lib/shading/post`)"이고, `FrameData` 그리기 목록은 그 위의 선택 모듈이다.

### 지금 구조에서 잘 된 것 (지킨다)

- 상태와 그리기의 분리: 월드·오브젝트 상태는 GPU·DOM 없이 테스트한다 (`graphics/`에만 three.js).
- 콘텐츠 폴더끼리 독립, 엔진이 콘텐츠를 모름, `src/layers.test.ts`의 가져오기 검사.
- 공용 모듈 `lib/`(`shading/`, `save/`, `tuning/`, `editable/`, `sceneObjects/`, `gridSnake/`): 이미 씬과 게임이 함께 쓴다. 통합의 출발점이다.
- 콘텐츠를 고를 때만 그 코드를 불러오기 (`import()` 청크).

## 3. 목표 구조

```
main.ts ── 콘텐츠 등록부 (CONTENTS) ── content/<id>/index.ts (ContentDefinition)
   │                                        │ 고른 모듈을 조합
   └── runtime/ (실행 틀 하나)               ├── 그래픽 공간: 장면·카메라·층·후처리, 선택: 툰 그리기 목록
         고리·시계·놀이 상태·입력·렌더러      ├── 조작: 걷기·나는 시점 / 칸 꺾기 / 누르기·끌기
                                            ├── 상호작용: 고르기(레이캐스트)·충돌
                                            └── 시뮬레이션: 고정 간격 진행, 칸 박자, 물리, 기록
```

### 실행 틀 (`runtime/`, 지금 `engine/`에서 콘텐츠와 무관한 것만)

- **고리와 시계:** 프레임 고리 하나. 고정 간격 진행(`fixedStep(dt)`, 간격은 콘텐츠가 정함, 기본 120Hz)과 보간 `alpha`, 프레임 단위 `update(seconds)`. 칸 박자처럼 느린 진행은 시뮬레이션 모듈의 `Ticker`가 고정 간격을 받아 센다.
- **놀이 상태:** `ready → playing ⇄ paused → over → (다시) ready`. 떠날 때 멈춤, 다시 시작을 틀이 맡는다. 시작·멈춤 화면은 모듈로 고른다 (씬의 "눌러서 시작" + 포인터 잠금, 게임의 상단 막대).
- **입력:** 키보드·포인터·터치의 원시 상태 하나. 조작 방식은 모듈이 이 상태를 읽어 만든다.
- **렌더러:** three.js 렌더러를 틀이 한 번 만든다 (WebGL2 검사, 픽셀 비율 상한, 크기 따라가기, 실패 안내 한 곳).
- **콘텐츠 약속:** 하나로 합친다.

```ts
interface ContentDefinition {
  readonly id: string;
  create(ctx: RuntimeContext): ContentInstance;   // ctx: root, renderer/graphics, input, clock, session, onError
}
interface ContentInstance {
  fixedStep?(dt: number): void;
  update(seconds: number, alpha: number): void;
  render?(alpha: number): void;                   // 그리기 목록 모듈을 쓰면 FrameData를 돌려주는 꼴로 감싼다
  dispose(): void;
  readonly debug?: Readonly<Record<string, unknown>>;  // 모두 window.__content로
}
```

### 메인 페이지도 콘텐츠다 (2026-12-10 사용자 의견)

메인 페이지는 다른 콘텐츠와 같은 구조(그래픽 공간 + 조작 + 상호작용 + 시뮬레이션)이고, 다른 점은 둘뿐이다.

- **진입 콘텐츠:** 주소에 `?content=`가 없으면 여는 콘텐츠다 (id `home`). 배치 앱(`layout.html?content=home`)과 튜닝 경로(`src/home/<이름>/tuning.json`)는 이미 메인 페이지를 콘텐츠 하나로 다룬다.
- **길잡이 모듈:** 메인 페이지는 **링크 지도** 모듈(`contents.json`의 목록을 읽어 다른 콘텐츠를 id로 연다)을, 다른 콘텐츠는 **돌아가기** 모듈(메인 페이지로 돌아가는 단추·키)을 쓴다. 둘 다 콘텐츠를 가져오지 않고 id와 주소로만 가리키므로 폴더 독립은 그대로다.
- **콘텐츠 틀:** 메인 페이지를 메모리에 둔 채 다른 콘텐츠를 위에 덮는 틀(지금 `home/contentFrame.ts`·`lib/contentFrame`)은 실행 틀의 길잡이 기능으로 옮긴다. 덮인 동안 메인 페이지는 놀이 상태 `paused`가 되고(지금 `HomeViewHandle`의 `suspend`·`resume`), 닫히면 다시 돈다.
- 로딩 노이즈 전환(`staticScreen.ts`)은 메인 페이지 콘텐츠의 그래픽으로 남긴다.

### 모듈 (`lib/` 아래, 콘텐츠가 골라 쓴다)

| 갈래 | 모듈 | 지금 있는 곳 |
|---|---|---|
| 조작 | 걷기·나는 시점(`Controls`, 조이스틱, 포인터 잠금) | `engine/input.ts`, `App.readControls` |
| 조작 | 칸 꺾기(방향키 + 끌기) | 뱀·타워 뱀·2048 `index.ts` |
| 조작 | 누르기·끌기·고르기 | 체스·색칠 놀이 `index.ts`, `lib/editable/pick.ts` |
| 카메라 | 나는 카메라, 구 표면 3인칭, 자유 시점(벽 충돌) | `content/common/flyCamera.ts`·`cameraRig.ts`, `games/coloring/freeCamera.ts` |
| 시뮬레이션 | 고정 간격, 칸 박자(`Ticker`), 충돌 | `engine/physics/`, 뱀·타워 뱀 |
| 시뮬레이션 | 캐릭터 몸·걸음·NPC | `content/common/character/` |
| 그래픽 | 툰 그리기 목록(`FrameData`·`Graphics`) | `engine/render/` |
| 그래픽 | 층·후처리·공용 셰이더 | `lib/shading/` (그대로) |
| 기록 | 기록장 | `lib/save/` (그대로) |
| 길잡이 | 링크 지도 (메인 페이지) | `home/comicContents.ts`의 목록 읽기·정렬, `home/handheldPage.ts`의 고르기 |
| 길잡이 | 돌아가기 (다른 콘텐츠) | 게임 다섯의 `home.href = './'`, 엔진 `#screen-home`, `lib/contentFrame` |

### 계층 규칙 (새 `layers.test.ts`)

- `runtime/`은 콘텐츠(메인 페이지 포함)를 가져오지 않는다. 모듈(`lib/`)은 `runtime/`의 약속 타입만 가져올 수 있고 콘텐츠를 가져오지 않는다.
- 콘텐츠끼리는 서로 가져오지 않는다. 두 콘텐츠가 함께 쓸 것은 모듈로 올린다 (`content/common/`은 없앤다).
- three.js는 `runtime/`의 렌더러, 그래픽 모듈, 콘텐츠의 `graphics/`·`*Graphics.ts`에서만.
- 상태와 시뮬레이션 모듈은 GPU·DOM에 기대지 않는다 (지금과 같다).

## 4. 단계

단계마다 따로 반영할 수 있고, **보이는 모습과 놀이는 바꾸지 않는다** (그래서 `contents.json`의 `updated`도 그대로). 단계마다 테스트를 더하고 브라우저에서 바뀐 콘텐츠를 확인한다.

| 단계 | 할 일 | 바뀌는 곳 | 확인 |
|---|---|---|---|
| 1. 시계와 놀이 상태 | `FixedStepper`·`runFrames`를 `lib/runtime/clock`으로 합치고 `Ticker`를 더한다. 놀이 상태 기계(`session`)와 떠날 때 멈춤을 만든다. 엔진 `App`, 뱀, 타워 뱀, 색칠 놀이가 그것을 쓴다 | `engine/app.ts`, `engine/physics/fixedStepper.ts`, `lib/gameShell/`, 게임 3개 `index.ts` | 시계·상태 단위 테스트(DOM 없이), 뱀·타워 뱀 속도 그대로 |
| 2. 콘텐츠 약속 하나로 | `ContentDefinition`·`ContentInstance`를 만들고, `SceneDefinition`을 감싸는 어댑터와 게임 5개를 옮긴다. `dispose`를 모두 갖추고 개발 창구를 `__content`로 모은다. `main.ts`의 갈래를 하나로 | `main.ts`, `engine/scene.ts`, `games/*/index.ts` | 씬·게임 모두 주소로 열기, 콘텐츠 틀 열고 닫기 |
| 3. 렌더러 하나 | 렌더러 만들기·WebGL2 검사·크기 따라가기·실패 안내를 틀이 맡는다. `createGameRenderer`와 엔진 렌더러 초기화를 합친다. 툰 그리기 목록은 그래픽 모듈로 내린다 (구체 들판·Sponza는 빈 목록 대신 모듈을 안 씀) | `engine/render/`, `lib/gameShell/graphics/`, 씬 4개 `index.ts` | 씬마다 바꾸기 전과 같은 장면, `gl.getError()` 0 |
| 4. 입력과 조작 모듈 | `Input`을 원시 입력으로, `Controls`를 걷기 조작 모듈로 나눈다. 칸 꺾기·누르기 조작 모듈을 만들고 게임이 쓴다. 색칠 놀이의 `walk()`는 걷기 조작 모듈로 | `engine/input.ts`, `games/*/index.ts` | 조작 모듈 단위 테스트, 키·끌기·터치 손 확인 |
| 5. 카메라·캐릭터 모듈 | `content/common/`을 `lib/` 모듈로 올리고, `freeCamera.ts`와 `flyCamera.ts`의 겹침을 합친다 (벽 충돌은 선택) | `content/common/`, `games/coloring/` | 이동·충돌 테스트, 씬·색칠 놀이 이동 손 확인 |
| 6. 폴더와 이름 | `engine/` → `runtime/`, `games/<id>` → `content/<id>`, 등록부 하나. 주소는 `?content=<id>` 하나로 합치고, 옛 `?scene=`·`?game=`은 열 때 새 주소로 바꿔 쓴다(`history.replaceState`). `contents.json`의 `open`은 `{ "content": "<id>" }`로 옮긴다. 등록부에서 id가 겹치지 않는지 테스트한다. 새 계층 규칙으로 `layers.test.ts`를 고친다 | 폴더 이동, `layers.test.ts`, `tools/test/`, `vite.config.ts` 테스트 프로젝트, 튜닝 저장 경로(`tools/tuning/`), 주소를 읽는 곳(`main.ts`, `lib/contentFrame`, `home/contentFrame.ts`, `home/comicContents.ts`, `editor/state.ts`, `tools/dev/edit.mjs`), `contents.json` | 전체 `npm test`, 빌드, 모든 콘텐츠 열기 |
| 6b. 메인 페이지 | `home/`을 콘텐츠 `home`으로 옮긴다: 휴대용 게임기 고리를 실행 틀로, 링크 지도·돌아가기·콘텐츠 틀을 길잡이 모듈로. 숨긴 보기(코믹·카드)는 지우거나 같은 모듈로 옮긴다 (R7) | `home/`, `lib/contentFrame/`, 게임 다섯의 집 단추, `engine/ui/overlay.ts` | 메인에서 콘텐츠 열고 돌아오기(노이즈 전환), 액정 고르기, 콘텐츠 틀 멈춤·다시 돌기 |
| 7. 문서 | 분석 문서를 새 구조로 고치고 이 계획서를 지운다 (결정은 분석 문서 "결정"으로) | `analysis/architecture.md`, `rules/world.md` "구조", README 두 개, `PROJECT_OVERVIEW.md`, 콘텐츠 분석 문서의 경로 | `repo` 테스트(문서 링크) |


## 5. 위험과 대응

- **놀이 감각 바뀜:** 뱀 박자·타워 뱀 적 간격·씬 물리 간격은 시계를 옮겨도 같은 수를 내야 한다. 단계 1에서 기존 누적 방식과 새 시계가 같은 걸음 수를 내는지 테스트로 비교한다.
- **장면 바뀜:** 단계 3·5는 그리기와 카메라를 건드린다. 단계마다 씬별로 바꾸기 전 화면과 견준다. 클라우드 세션은 브라우저 미리 보기와 미리 보기 그림 찍기를 못 하므로, 이 단계는 로컬 세션에서 하거나 PR에 "로컬 화면 확인 필요"를 적는다.
- **큰 이동의 충돌:** 단계 6(폴더 이동)은 다른 세션의 콘텐츠 작업과 부딪히기 쉽다. 진행 중인 콘텐츠 작업이 없을 때 한 번에 하고, 다른 단계는 폴더를 옮기지 않는다.
- **규칙 문서와 어긋남:** [rules/world.md](../rules/world.md)의 "구조"는 2026-11-24 사용자 결정이고 미니 게임 분리도 규칙에 적혀 있다. 단계 2를 넣기 전에 이 계획의 결정으로 그 절을 고친다.

## 6. 확인할 결정

| 번호 | 물음 | 추천 |
|---|---|---|
| R1 | 폴더를 `content/<id>` 하나로 합칠까, `content/`·`games/` 두 폴더에 같은 약속만 둘까 | 합친다 (단계 6). 폴더 이름이 다시 "두 종류"를 말하지 않게 |
| R2 | 주소 `?scene=`·`?game=`을 어떻게 할까 | `?content=<id>` 하나로 합친다 (2026-12-10 사용자 의견). 배치 앱의 `layout.html?content=`과 같은 이름이고, 튜닝·편집기는 이미 id 하나로 찾는다. 옛 주소는 받아서 새 주소로 바꾼다 (밖에 걸린 링크 보호). id는 지금 열 개 모두 겹치지 않는다 |
| R3 | 툰 그리기 목록(`FrameData`·`DrawItem`)을 어떻게 할까 | 선택 그래픽 모듈로 남긴다 (행성·초원만 쓴다). 없애는 것은 따로 판단 |
| R4 | 시작·멈춤 화면 | 실행 틀은 상태만 갖고, 화면은 콘텐츠가 고르는 모듈 (씬은 지금 화면, 게임은 지금 상단 막대) |
| R5 | 메인 페이지도 실행 틀로 옮길까 | 옮긴다 (2026-12-10 사용자 의견: 메인 페이지는 진입 콘텐츠). 단계 6b |
| R7 | 숨긴 보기(코믹 프레임·카드 목록, 2026-12-02부터 숨김) | 옮기지 않고 지운다 (git 기록에 남는다). 다시 쓰려면 링크 지도 모듈 위에 새로 |
| R6 | 순서 | 1 → 2 → 3 → 4 → 5 → 6 → 6b → 7. 1·2만으로도 중복의 절반이 사라지므로 그 뒤 다시 평가해도 된다 |
