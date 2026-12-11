# 엔진·콘텐츠 계층 분석

코드를 코어 엔진 계층과 콘텐츠 계층으로 나눈 구조, 둘이 만나는 약속, 새 씬을 더하는 절차를 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조", [rules/threejs.md](../rules/threejs.md)의 "범위"
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/engine-content-layers` (2026-11-24, 커밋 `02fadc5` 위에서 계층을 나눔). 실행 틀과 콘텐츠 약속은 실행 틀 일반화(2026-12-10, `bad8369` 위, [contentRuntime.md](contentRuntime.md) 단계 2) 기준. 렌더러·`Graphics`·`frame.ts`는 엔진 그리기 경로를 걷은 뒤(2026-12-10, `7cad6c5` 위, 단계 3) 기준
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline bad8369..HEAD -- src/lib/camera src/lib/character src/lib/tv src/runtime/frame.ts src/runtime/content.ts src/runtime/app.ts src/runtime/loop.ts src/runtime/session.ts src/runtime/controls src/runtime/ui src/runtime/render/graphics.ts src/runtime/render/renderer.ts src/content/index.ts src/layers.test.ts
```

엔진을 쓰지 않던 미니 게임 계층(`src/games/`, `?game=`)은 2026-12-10에 걷었다. 아래 "걷은 미니 게임 계층"을 본다. 씬·메인 페이지를 실행 틀 하나와 모듈 조합으로 합친 결정과 남은 일은 [contentRuntime.md](contentRuntime.md)에 있다.

## 왜 나눴나

여러 씬(지금의 행성 말고 다른 월드)을 더하려고 나눴다 (2026-11-24 사용자 요청). 그 전에는 `engine/renderer.ts`가 로켓·텔레비전·외계인 같은 행성 지오메트리를 직접 만들고, `engine/billboard.ts`가 별·햇살·말풍선 그림 목록을, `FrameData`가 비눗방울을 알고 있어서 씬을 하나 더하려면 엔진을 고쳐야 했다.

## 계층

```
main.ts ── content/index.ts (CONTENT_LOADERS) ── content/<씬>/index.ts, content/home/index.ts (ContentDefinition, 연 것만 받음)
   │                                             │ 고른 모듈: runtime/controls/ (걷기·나는 조작), runtime/ui/playScreen.ts (시작·멈춤 화면),
   │                                             │            lib/camera/, lib/character/, lib/tv/, lib/physics/, lib/math/ …
   └── runtime/app.ts (실행 틀) ── runtime/loop.ts (프레임 진행), runtime/session.ts (놀이 상태),
                                  runtime/input.ts (원시 입력), runtime/render/renderer.ts (Graphics 구현)
```

| 계층 | 폴더 | 담는 것 | 모르는 것 |
|---|---|---|---|
| 코어 엔진 (실행 틀) | `src/runtime/` | 실행 틀(`app.ts`)과 프레임 진행(`loop.ts`), 놀이 상태(`session.ts`), 실행 틀·콘텐츠 약속(`content.ts`), 카메라·빛 타입(`frame.ts`), 렌더러(`render/`: 배경·층·후처리), 원시 입력(`input.ts`), 고정 간격·박자(`physics/`), 실패 안내(`ui/notice.ts`). 콘텐츠가 고르는 모듈: 걷기·나는 조작(`controls/`), 시작·멈춤 화면(`ui/playScreen.ts`) | 어떤 씬이 있는지, 무엇을 어떻게 그리는지, 어떤 조작을 쓰는지 |
| 모듈 | `src/lib/` | 콘텐츠가 골라 쓰는 것: 나는 카메라(`camera/`), 캐릭터 몸체·걸음·애니메이션·NPC(`character/`), 텔레비전 모양과 부품 지오메트리(`tv/`), 벡터·행렬·난수(`math/`), 충돌(`physics/`), 그 밖의 공용 기능(셰이더, 튜닝, 기록 …) | 실행 틀 안(약속 타입만 `import type`), 콘텐츠, 메인 페이지 |
| 씬 (메인 페이지 `home`도 여기, [home.md](home.md)) | `src/content/<씬>/` | 월드 조립과 게임 규칙(`world.ts`), 월드 오브젝트 상태(`objects/`), 모양 데이터(`shapes/`), three.js 지오메트리·셰이더 층(`graphics/`), GLSL(`shaders/`), 배치 파일(`layout.json`, `lib/sceneObjects`), 그림(`assets/`), 씬 정의(`index.ts`) | 다른 씬 |

`src/layers.test.ts`가 가져오기 방향(엔진 → 콘텐츠 금지, 콘텐츠 ↔ 콘텐츠 금지(메인 페이지도 콘텐츠 하나, 등록부만 모두를 가져옴), `lib/` → 엔진은 약속 타입 `runtime/frame`·`runtime/content`의 `import type`만)과 three.js를 가져오는 곳, 상태 코드와 시뮬레이션 모듈에 DOM·three.js가 없는지를 검사한다.

**공용 콘텐츠를 모듈로 (2026-12-10, [contentRuntime.md](contentRuntime.md) 단계 4):** `content/common/`(나는 카메라, 캐릭터, 텔레비전)을 `lib/camera/`·`lib/character/`·`lib/tv/`로 옮기고 `content/common/`을 없앴다. 이들이 기대던 `runtime/math.ts`·`runtime/random.ts`는 `lib/math/`로, `runtime/physics/collision.ts`는 `lib/physics/`로 함께 옮겼다 (`lib/`은 엔진을 가져올 수 없어서). 실행 틀의 시계(`physics/fixedStepper.ts`, `ticker.ts`)는 엔진에 남는다. 나는 카메라가 돌려주는 `CameraView`는 약속 타입이라 `import type`으로 가져온다.

**이름과 주소 (2026-12-10, [contentRuntime.md](contentRuntime.md) 단계 5):** 실행 틀 폴더 `src/engine/`을 `src/runtime/`으로 바꿨다. 문서의 "엔진"은 이 실행 틀이다.

### 주소 (`lib/contentFrame/index.ts`)

- 콘텐츠는 `?content=<id>` 하나로 연다 (결정 R2, 배치 앱 `layout.html?content=`과 같은 이름). 없으면 메인 페이지(튜닝·편집기 id `home`)다. 주소를 읽고 만드는 곳은 모두 이 파일의 `contentIdOf`, `contentHref`, `isContentUrl`, `homeHrefOf`를 쓴다 (`main.ts`, 콘텐츠 틀, 메인 페이지 링크, 편집기).
- 옛 주소: `?scene=<id>`는 같은 id로 읽고, `main.ts`가 `modernizeContentUrl`로 주소창을 `?content=<id>`로 바꾼다 (`history.replaceState`, 다른 쿼리·순서·값 없는 `&edit`는 그대로). 걷은 미니 게임의 `?game=`은 지우고 메인 페이지를 연다.
- `contents.json`의 `open`은 `{ "content": "<id>" }`다. 등록부는 id마다 내려받는 함수(`CONTENT_LOADERS`)라 id가 겹치지 않고, 키와 정의의 `id`가 같으며 주소에 쓸 수 있는 꼴이다 (`content/index.test.ts`). 진입 콘텐츠 `home`(`HOME_CONTENT_ID`)도 등록되어 있고, 모르는 id는 `FALLBACK_CONTENT`(초원)로 연다.

## 실행 틀과 콘텐츠의 약속

`runtime/content.ts`. 2026-12-10에 `engine/scene.ts`의 `SceneDefinition`·`SceneInstance`(`applyControls(Controls)`, `frame()`)를 바꿨다 ([contentRuntime.md](contentRuntime.md) 단계 2). 조작 방식이 실행 틀에서 빠지고, 콘텐츠가 모듈을 골라 쓴다.

- `ContentDefinition { id, graphics?, create(ctx) }`: 콘텐츠가 하나씩 내놓는다. `id`는 주소의 `?content=` 값이다 (위 "주소"). `graphics`는 바라는 렌더러(`antialias`, `powerPreference`, `optional`: WebGL2가 없어도 열기)이고 실행 틀이 렌더러를 만들 때 한 번 읽는다.
- `RuntimeContext`: `canvas`, `graphics`(아래 `Graphics`), `input`(원시 입력), `clock`(고정 간격), `session`(놀이 상태), `onError`(비동기 불러오기 실패: 실행 틀이 안내를 띄우고 멈춘다), `own(item)`(정리 목록: 떠날 때 끊을 것을 맡긴다. `dispose()`가 있는 것이나 끊는 함수를 받아 그대로 돌려준다. `runtime/owned.ts`, 2026-12-10). 길잡이는 `ctx`에 넣지 않고 콘텐츠가 고르는 모듈로 뒀다 (단계 6: 링크 지도 `lib/linkMap`, 콘텐츠 틀 `lib/contentFrame/overlay.ts`, 돌아가기 `routeHomeLinksToParent`).
- `ContentInstance`: 놀이 상태 말고는 콘텐츠가 모두 가진다. 실행 틀이 프레임마다 부르는 순서(`runtime/loop.ts`의 `ContentLoop.advance`)는 다음과 같다.
  1. 플레이 중이면 `beforeStep?(seconds)`: 고정 걸음 전에 한 번. 조작 모듈을 읽어 시점을 돌리고 이동 방향을 정한다. 옮기기 전 `applyControls`와 같은 자리라서 조작이 한 프레임 늦지 않는다 (계획서의 약속 초안에 없던 것을 더함).
  2. 플레이 중이면 `fixedStep?(dt)`를 `clock` 간격으로 여러 번.
  3. `update(seconds, alpha)`: 멈춘 동안에도. 카메라 따라가기, 영상 소리 같은 프레임 단위 일. 플레이 중인지는 `ctx.session.playing`으로 본다.
  4. `render?(alpha)`가 돌려준 `FrameView { camera, environment }`(`frame.ts`)를 렌더러가 층마다 `RenderLayer.update`로 넘기고 그린다. `render`가 없으면 층을 그리지 않고 `draw?()`를 부른다: 콘텐츠가 제 장면을 `graphics.webgl`(실행 틀이 만든 three.js 렌더러)로 직접 그린다 (메인 페이지). 그릴 것이 없으면 그리지 않아도 되고, 캔버스에는 마지막 그림이 남는다 ("단계 3 전에 정한 것" 3번, 2026-12-10 사용자 결정으로 단계 6에서 정함).
  - `dispose()` (없어도 된다): 떠날 때. `ctx.own`에 맡기지 않은 것만 끊는다. 맡긴 것은 그다음 실행 틀이 넣은 반대 차례로 끊고(하나가 던져도 나머지를 끊은 뒤 첫 오류를 던진다), `graphics`에 등록한 것도 실행 틀이 지운다. 씬 셋(초원·구·Sponza)은 모두 `own`으로 맡겨 `dispose`가 없다. 메인 페이지(`src/content/home/index.ts`)는 아직 `dispose`에서 직접 끊는다.
- `debug`: 개발 서버에서 `window.__content`에 더해진다 (2026-12-10까지 `__game`). 콘텐츠가 제 상태(초원은 `world`, `camera`)를 넣고, 실행 틀은 `id`, `app`, `input`, `session`, `gl`, `getState`(놀이 상태)를 넣는다.

### 실행 틀 (`runtime/app.ts`)

- `App.create(canvas, definition)`: 첫 콘텐츠가 바라는 대로 렌더러를 한 번 만들고 원시 입력을 잇는다. WebGL2가 없거나 렌더러를 만들지 못하면 실패 안내(`ui/notice.ts`, `#screen`에 단추 없이)를 띄운다. 콘텐츠가 `graphics.optional`이면 안내 없이 `NoGraphics`(그리지 않음, `webgl`은 `null`)로 연다. 렌더러는 층 경로에서만 자동 지우기를 끄므로(`autoClear`), 직접 그리는 콘텐츠는 three.js 기본값으로 그린다.
- **시계:** 고정 간격 `FixedStepper`(기본 `DEFAULT_FIXED_STEP_SECONDS` = 1/120초, 프레임 상한 `MAX_FRAME_SECONDS` = 0.1초). 콘텐츠가 `ctx.clock.setFixedStep(초)`로 간격을 바꾸고, 콘텐츠를 바꿀 때 기본값으로 돌린다. 느린 박자(칸 이동 같은)는 간격을 늦추지 말고 `physics/ticker.ts`의 `Ticker`로 고정 걸음을 센다 (`advance(dt)`가 찬 박자 수, `progress`가 다음 박자까지 비율).
- **놀이 상태:** 콘텐츠마다 같은 `PlaySession` 하나 (아래 "놀이 상태"). 실행 틀은 `playing`·`paused`로 갈 때 원시 입력을 비우고(`input.clear()`), `playing`이면 캔버스에 포커스를 준다. 탭이 가려지면(`visibilitychange`) 멈춘다. 콘텐츠 틀에 덮이는 쪽은 메인 페이지라, 메인 페이지 콘텐츠가 덮일 때 멈추고 닫히면 이어 간다 (시작 화면이 없어 탭에서 돌아와도 스스로 이어 간다). 씬은 덮는 틀 안에서 돈다.
- 조작 방식(키 배치, 포인터 잠금, 조이스틱)과 시작·멈춤 화면은 모른다 (결정 R4).

### 놀이 상태 (`runtime/session.ts`)

`ready → playing ⇄ paused`, `playing → over → ready`. `start`·`pause`·`resume`·`finish`·`reset`은 정해진 상태에서만 바꾸고 `true`를 돌려준다. `play()`는 지금 상태에서 플레이로 간다 (시작 화면 단추). `subscribe`는 바뀔 때마다 등록한 차례로 부르고, 실행 틀이 먼저 등록하므로 모듈보다 앞서 돈다. DOM 없이 테스트한다 (`session.test.ts`). 씬 넷은 `over`로 가지 않는다.

### 콘텐츠가 고르는 모듈

| 모듈 | 파일 | 하는 일 |
|---|---|---|
| 걷기·나는 조작 | `controls/walkFly.ts`(읽기, DOM 없음), `controls/walkFlyControls.ts` | 원시 입력을 `Controls`(앞뒤·옆·위아래·빠르게·시점)로. 포인터 잠금(시작하면 잠그고 풀리면 멈춤, 편집기가 열린 동안 풀기), 터치 조이스틱 그리기. [input.md](input.md) |
| 시작·멈춤 화면 | `ui/playScreen.ts` | 놀이 상태마다 `#screen` 카드 글(`WALK_SCREEN_TEXT`)과 단추, 일시 정지 버튼, Esc 멈춤. "메인으로"(`#screen-home`)도 이 카드에 있다 |

씬 넷은 둘 다 쓴다 (`create`에서 `ctx.own(new PlayScreen(ctx.session))`, `ctx.own(new WalkFlyControls(ctx))`, `beforeStep`에서 `controls.read()`. 끊기는 실행 틀이 한다). 지금 모듈은 `runtime/` 안에 둔다: 계층 규칙상 `lib/`은 `runtime/`을 가져올 수 없어서, `lib/`으로 올리는 것은 계층 규칙을 고치는 단계(4·5)와 함께 한다.

### 그래픽 등록 (`runtime/render/graphics.ts`의 `Graphics`)

| 함수 | 하는 일 |
|---|---|
| `setSkybox(faces)` | 먼 배경 큐브맵의 여섯 면 캔버스. `null`이면 배경색만 |
| `addLayer(layer)` | 씬 셰이더로 그리는 `RenderLayer`(three.js 객체와 프레임마다의 `update(FrameView)`)를 배경 다음에 더한 순서대로 그린다. `overlay`인 층은 후처리 뒤에 그린다. 층이 제 렌더 타깃(그림자 깊이 그림 같은)을 먼저 그려야 하면 `prepare(renderer)`를 둔다: `update` 다음, 메인 패스 전에 부른다 (2026-12-05, Sponza) |
| `setScreenPasses(passes)` | 화면 전체 후처리 모듈(`ScreenPass`, `lib/shading/post`)을 순서대로 정한다. 메인 패스를 렌더 타깃에 그린 뒤 모듈을 거쳐 화면에 내고 `overlay` 층을 그 위에 그린다. 빈 배열이면 끈다. 넘긴 모듈은 엔진이 맡아 빠질 때·씬을 바꿀 때 `dispose`한다 ([threejs.md](threejs.md), [analysis/screenPass.md](screenPass.md)) |
| `canvas`, `viewProjection()` | 편집기 창구 (2026-12-04, [tuningEditor.md](tuningEditor.md)): 그리는 캔버스와 지난 프레임 카메라의 투영 × 뷰 행렬(열 우선 16개, 그리기 전 `null`). 콘텐츠가 편집 장면(`lib/editable`)을 올릴 때 넘긴다. 엔진은 콘텐츠를 모른 채 행렬만 내준다 |

`App.load(definition)`은 지금 콘텐츠의 `dispose`(있으면)와 정리 목록(`ctx.own`)을 끊고 `Renderer.resetContent()`로 등록된 배경·층·후처리를 모두 지운 뒤 고정 간격을 기본값으로 돌리고 새 콘텐츠를 만든다. 플레이 중이었으면 멈춘다 (놀이 상태는 처음 연 뒤로 `ready`로 돌아가지 않는다).

### 카메라와 빛 (`runtime/frame.ts`)

- `CameraView { position, target, up, fovY, near, far }`: 렌더러의 `PerspectiveCamera`가 따른다.
- `Environment { lightDirection, lightColor, skyColor, groundColor, background, fog? }`: 층이 제 셰이더 uniform으로 옮겨 쓴다. `background`는 렌더러가 지우는 색이자 층의 안개 색(`uFogColor`)이고, `fog`는 `uFogRange`가 된다. 렌더러가 모든 셰이더에 채워 주던 프레임 uniform은 없다: 층이 `update`에서 스스로 채운다.

### 지운 엔진 그리기 경로 (2026-12-10)

씬 넷이 모두 `RenderLayer`(three.js 직접)로 그리고 툰 그리기 목록을 비워 두어서, 그 목록만 쓰던 엔진 그리기 경로를 지웠다 ([contentRuntime.md](contentRuntime.md) 단계 3, 결정 R3). 지운 경로는 빈 장면과 빈 빌보드만 그리고 있었으므로 보이는 모습은 바뀌지 않는다.

| 지운 것 | 있던 곳 |
|---|---|
| 툰 그리기 목록 (`FrameData.items`·`DrawItem`·`Material`·`SurfacePattern`, 셰이더마다의 메시 풀, 기본 메시 `sphere`·`box`·`cylinder`) | `engine/frame.ts`, `engine/render/renderer.ts` |
| 툰 셰이더와 메시 정점 셰이더, 프레임 uniform 규약(`FRAME_UNIFORMS`: 그림자·달빛·밤·오클루전·하프톤) | `engine/render/shaders/toon.frag`·`mesh.vert`, `engine/render/toonShader.ts`, `engine/shader.ts`, `engine/render/uniforms.ts` |
| 엔진 그림자 패스 (광원 정사영 카메라, 2048 깊이 맵) | `engine/render/renderer.ts` |
| 빌보드 일괄 그리기와 아틀라스 (`FrameData.billboards`) | `engine/render/billboard*.ts`, `engine/render/shaders/billboard.*` |
| CPU 스키닝 | `engine/skinning.ts` |
| 캔버스 구멍과 YouTube 영상 화면 (`#video-layer`) | `engine/render/videoScreenLayer.ts`, `style.css`·`editor/editor.css` |
| 캐릭터 오클루전 (`FrameData.occluder`) | `engine/frame.ts` |
| 정점 속성 추상화 (`GeometryData`·`VertexLayout`)와 지오메트리 도우미 | `engine/vertex.ts`, `engine/meshData.ts`, `engine/render/geometry.ts` (`mergeParts`만 텔레비전 부품 쪽으로 옮김, 지금 `lib/tv/tvGraphics.ts`) |
| `Graphics`의 `defineMesh`·`defineSkinnedMesh`·`defineShader`·`setBillboardImages`·`loadBillboardImage`·`addVideoScreen`·`moveVideoScreen` | `engine/render/graphics.ts` |
| `Environment`의 `moonColor`·`nightAmbient`·`shadowRadius`·`shadowCenter`·`worldCenter` (툰 렌더러만 읽음) | `engine/frame.ts`, 씬 넷 |
| 공용 콘텐츠의 그리기: 캐릭터(`characterDrawItems`·`defineCharacterMeshes`·`bodyShape.ts`), 텔레비전 메시 등록(`defineTvMeshes`), 말풍선(`speechBubble.ts`) | `content/common/` |

- **되살리기:** 지우기 직전 커밋은 `7cad6c5`이다 (예: `git show 7cad6c5:src/engine/render/renderer.ts`, 그때는 `runtime/`이 `engine/`이었다). 다시 필요하면 엔진에 되돌리지 말고 그 코드로 `RenderLayer`를 내놓는 그래픽 모듈을 만든다 (모듈은 처음 필요한 콘텐츠가 만든다). 툰 셰이더의 조명 모델은 [threejs.md](threejs.md) "툰 셰이더 (지움)"에, 캐릭터 그리기는 [character.md](character.md)에, 빌보드를 쓰던 행성 씬은 [removedContents.md](removedContents.md)에 있다.
- 캐릭터 모델 리소스(`character`, `assets/manifest.json`)는 지금 불러오는 코드가 없다. 캐릭터 몸·걸음(`player.ts`, `walker.ts`)과 그 테스트는 남는다.

## 초원 씬 (`content/meadow/`)

바람 부는 넓은 초원. 캐릭터 몸과 텔레비전 모양은 모듈(`lib/character/`, `lib/tv/`)을 쓰고, 땅은 반지름 4000인 구의 꼭대기다. 잔디는 `RenderLayer`로 그린다. 자세한 것은 [meadow.md](meadow.md)에 있다.

## 구체 들판 씬 (`content/spheres/`)

수십만 개의 구가 떠 있는 공간을 나는 씬. 캐릭터 없이 씬 자신의 나는 카메라를 쓰고, 구는 `RenderLayer` 하나가 시야 절두체 컬링(`lib/culling/`) 뒤 한 번에 그린다. 같은 배치를 다른 음영으로 그리는 파생 씬 홀로그램 들판(`spheres/holo/`, `?content=holo`)도 이 폴더에 있다 (씬끼리 가져오지 못하므로). 자세한 것은 [spheres.md](spheres.md)에 있다.

## Sponza 씬 (`content/sponza/`)

Khronos glTF Sponza 아트리움을 공용 PBR로 그리는 씬. 구체 들판과 같은 나는 카메라 모듈(`lib/camera/flyCamera.ts`)를 쓰고, 모델·그림자·하늘 가림은 `RenderLayer` 하나가 그린다. 자세한 것은 [sponza.md](sponza.md)에 있다.

## 걷은 미니 게임 계층 (2026-12-10)

엔진을 거치지 않고 three.js를 직접 쓰던 미니 게임 계층(`src/games/`: `GameDefinition { id, start(root) }`·`GAMES`, 게임 뼈대 `lib/gameShell/`, `main.ts`의 `?game=` 갈래, `index.html`의 `#play`, `is-game` 스타일)을 지웠다. 게임 다섯을 2026-12-09에 지운 뒤 빈 계층만 남아 있었고, 콘텐츠를 실행 틀 하나 위에 모듈로 조합하기로 해서(사용자 요청, [contentRuntime.md](contentRuntime.md) 단계 1) 새 게임도 그 틀에 더한다.

- 옛 `?game=<id>` 주소는 메인 페이지가 열린다. `contents.json`의 `open`은 `game`을 받지 않는다.
- 지운 코드는 커밋 `492373c`(게임이 있던 때)와 `748ba60`(빈 계층)에 있다. 계층을 두었던 까닭(엔진이 이동·시점 조작을 전제로 해서 칸·차례·클릭 놀이가 맞지 않음)과 그 결과 게임마다 고리·상태·입력을 다시 만든 것은 계획서 "평가"에 있다.

## 새 씬 추가 절차

1. `src/content/<씬>/index.ts`에 `ContentDefinition`을 만든다. `id`는 주소의 `?content=` 값이 된다. 주소에 `?content=`이 없으면 씬 대신 메인 페이지가 뜬다 ([home.md](home.md)).
2. `create(ctx)`에서 쓸 모듈(시작·멈춤 화면 `PlayScreen`, 조작 `WalkFlyControls`)을 만들고 `ctx.graphics`로 필요한 그래픽을 등록한다. 그리는 것은 모두 `RenderLayer`로 만들어 `ctx.graphics.addLayer`로 더한다.
3. 게임 상태는 GPU 없이 테스트할 수 있게 `world.ts`와 `objects/`에 두고, `render()`에서 층에 상태를 넘기고 카메라·빛(`FrameView`)을 돌려준다. 고정 간격이 120Hz가 아니어야 하면 `ctx.clock.setFixedStep`, 느린 박자는 `Ticker`.
4. 새 셰이더를 쓰기 전에 공용 셰이더 엔진(`lib/shading/`, [shading.md](shading.md))의 스타일·조각으로 되는지 본다. 씬에만 맞는 셰이더는 `content/<씬>/shaders/`에 두고 `graphics/`의 `RenderLayer`에서 쓴다.
5. `src/content/index.ts`의 `CONTENT_LOADERS`에 id와 내려받는 함수를 더한다.
6. 메인 페이지에서 들어가게 하려면 `src/content/home/contents.json`에 `"open": { "content": "<id>" }`와 미리 보기를 넣는다.
7. 다른 콘텐츠와 함께 쓸 것이 생기면 `lib/`의 모듈로 올린다. 모듈은 DOM·three.js 없는 상태 코드와 `*Graphics.ts`·`graphics/`의 그리기를 나눈다.

## 실행 틀 일반화 확인 (2026-12-10)

- 단위 테스트(DOM 없음): `walkFly.test.ts`가 옮기기 전 `Input`·`App.readControls`를 옮겨 적은 것과 새 원시 입력 + 걷기·나는 조작 모듈에 같은 난수 입력(키·마우스·잠금·터치·지우기, 씨앗 다섯 × 400프레임)을 넣어 `Controls`와 조이스틱이 같은지 견준다. `loop.test.ts`는 옮기기 전 `App.frame`과 고정 걸음 수·보간 비율, 부르는 차례를 견준다. `session.test.ts`, `physics/clock.test.ts`(간격 바꾸기, `Ticker`).
- 브라우저(클라우드 세션, 헤드리스 Chromium·SwiftShader): 씬 넷에서 시작 화면 → 시작하기(포인터 잠금) → WASD·방향키·Q/E·Shift 이동, 끌기 시점, Esc 멈춤(멈춘 동안 안 움직임)·계속하기, 휴대폰 크기 터치 조이스틱·오른쪽 끌기 시점·일시 정지 버튼, 메인 페이지에서 콘텐츠 틀로 열고 "메인으로" 돌아오기. 콘솔 오류 없음, `gl.getError()` 0. Sponza는 클라우드 네트워크가 R2를 막아 모델 요청을 멈춰 두고 조작만 봤다 (모델과 그림은 보지 못함).

## 브라우저 확인 (2026-11-24, 개발 서버)

| 항목 | 결과 |
|---|---|
| 시작 화면, 플레이, 이동 | 나누기 전과 같은 장면 (먼 우주, 위성, 우주인 스티커, 텔레비전 영상, 외계인, NPC, 비눗방울, 다리, 별, 궤적 고리) |
| `__game.app.load(findScene('planet'))` 두 번 | 새 `World`로 다시 그려지고, 영상 iframe은 하나만 남는다 |
| `gl.getError()`, 콘솔 오류 | 없음 |

확인하지 않은 것: 행성이 아닌 두 번째 씬(아직 없다), 실제 키보드·마우스 조작.

## 정점 속성 추상화 브라우저 확인 (2026-11-24, 개발 서버, 2026-12-10에 지운 기능)

| 항목 | 결과 |
|---|---|
| 행성 씬 | 바꾸기 전과 같은 장면 |
| 개발 콘솔에서 `defineShader('vcolor', { layout: { position: 3, aColor: 4 } })`와 Uint8 정규화 `aColor`를 가진 `GeometryData` 삼각형 | 꼭짓점 색이 섞인 삼각형이 그려지고 `vcolor` 풀이 따로 생긴다 |
| 같은 삼각형을 툰 재질로 그리기 | 그리지 않고 `normal(3) 없음`을 한 번만 알린다 |
| `gl.getError()` | 0 |
