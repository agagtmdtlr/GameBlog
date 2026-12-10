# 엔진·콘텐츠 계층 분석

코드를 코어 엔진 계층과 콘텐츠 계층으로 나눈 구조, 둘이 만나는 약속, 새 씬을 더하는 절차를 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조", [rules/threejs.md](../rules/threejs.md)의 "범위"
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/engine-content-layers` (2026-11-24, 커밋 `02fadc5` 위에서 계층을 나눔). 실행 틀과 콘텐츠 약속은 실행 틀 일반화(2026-12-10, `bad8369` 위, [plans/contentRuntime.md](../plans/contentRuntime.md) 단계 2) 기준
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline bad8369..HEAD -- src/engine/content.ts src/engine/app.ts src/engine/loop.ts src/engine/session.ts src/engine/controls src/engine/ui src/engine/render/graphics.ts src/engine/render/renderer.ts src/content/index.ts src/layers.test.ts
```

엔진을 쓰지 않던 미니 게임 계층(`src/games/`, `?game=`)은 2026-12-10에 걷었다. 아래 "걷은 미니 게임 계층"을 본다. 씬·메인 페이지를 실행 틀 하나와 모듈 조합으로 합치는 일은 [plans/contentRuntime.md](../plans/contentRuntime.md)에서 진행 중이다.

## 왜 나눴나

여러 씬(지금의 행성 말고 다른 월드)을 더하려고 나눴다 (2026-11-24 사용자 요청). 그 전에는 `engine/renderer.ts`가 로켓·텔레비전·외계인 같은 행성 지오메트리를 직접 만들고, `engine/billboard.ts`가 별·햇살·말풍선 그림 목록을, `FrameData`가 비눗방울을 알고 있어서 씬을 하나 더하려면 엔진을 고쳐야 했다.

## 계층

```
main.ts ── content/index.ts (CONTENTS) ── content/<씬>/index.ts (ContentDefinition)
   │                                             │ 고른 모듈: engine/controls/ (걷기·나는 조작), engine/ui/playScreen.ts (시작·멈춤 화면)
   └── engine/app.ts (실행 틀) ── engine/loop.ts (프레임 진행), engine/session.ts (놀이 상태),
                                  engine/input.ts (원시 입력), engine/render/renderer.ts (Graphics 구현)
```

| 계층 | 폴더 | 담는 것 | 모르는 것 |
|---|---|---|---|
| 코어 엔진 (실행 틀) | `src/engine/` | 실행 틀(`app.ts`)과 프레임 진행(`loop.ts`), 놀이 상태(`session.ts`), 실행 틀·콘텐츠 약속(`content.ts`), 렌더러와 툰·빌보드 셰이더(`render/`), 원시 입력(`input.ts`), 수학·난수(`math.ts`, `random.ts`), 충돌과 고정 간격·박자(`physics/`), CPU 스키닝(`skinning.ts`), 메시 데이터 타입(`meshData.ts`), 실패 안내(`ui/notice.ts`). 콘텐츠가 고르는 모듈: 걷기·나는 조작(`controls/`), 시작·멈춤 화면(`ui/playScreen.ts`) | 어떤 씬이 있는지, 어떤 메시·그림·셰이더가 있는지, 어떤 조작을 쓰는지 |
| 공용 콘텐츠 | `src/content/common/` | 여러 씬이 쓰는 월드 오브젝트: 캐릭터 몸체·걸음·애니메이션·NPC·말풍선(`character/`), 중력 없이 나는 카메라(`flyCamera.ts`), 캐릭터 메시 등록(`character/characterGraphics.ts`) | 특정 씬 |
| 씬 | `src/content/<씬>/` | 월드 조립과 게임 규칙(`world.ts`), 월드 오브젝트 상태(`objects/`), 모양 데이터(`shapes/`), three.js 지오메트리·셰이더 층·빌보드 그림 등록(`graphics/`), GLSL(`shaders/`), 배치 파일(`layout.json`, `lib/sceneObjects`), 그림(`assets/`), 씬 정의(`index.ts`) | 다른 씬 |

`src/layers.test.ts`가 가져오기 방향(엔진 → 콘텐츠 금지, 씬 ↔ 씬 금지, 공용 → 씬 금지)과 three.js를 가져오는 곳을 검사한다.

## 실행 틀과 콘텐츠의 약속

`engine/content.ts`. 2026-12-10에 `engine/scene.ts`의 `SceneDefinition`·`SceneInstance`(`applyControls(Controls)`, `frame()`)를 바꿨다 ([plans/contentRuntime.md](../plans/contentRuntime.md) 단계 2). 조작 방식이 실행 틀에서 빠지고, 콘텐츠가 모듈을 골라 쓴다.

- `ContentDefinition { id, create(ctx) }`: 콘텐츠가 하나씩 내놓는다. `id`는 지금 주소의 `?scene=` 값이다 (`?content=`는 단계 5).
- `RuntimeContext`: `canvas`, `graphics`(아래 `Graphics`), `input`(원시 입력), `clock`(고정 간격), `session`(놀이 상태), `onError`(비동기 불러오기 실패: 실행 틀이 안내를 띄우고 멈춘다). 길잡이(`navigation`)는 단계 6에서 더한다.
- `ContentInstance`: 놀이 상태 말고는 콘텐츠가 모두 가진다. 실행 틀이 프레임마다 부르는 순서(`engine/loop.ts`의 `ContentLoop.advance`)는 다음과 같다.
  1. 플레이 중이면 `beforeStep?(seconds)`: 고정 걸음 전에 한 번. 조작 모듈을 읽어 시점을 돌리고 이동 방향을 정한다. 옮기기 전 `applyControls`와 같은 자리라서 조작이 한 프레임 늦지 않는다 (계획서의 약속 초안에 없던 것을 더함).
  2. 플레이 중이면 `fixedStep?(dt)`를 `clock` 간격으로 여러 번.
  3. `update(seconds, alpha)`: 멈춘 동안에도. 카메라 따라가기, 영상 소리 같은 프레임 단위 일. 플레이 중인지는 `ctx.session.playing`으로 본다.
  4. `render?(alpha)`가 돌려준 `FrameData`(카메라·빛·툰 그리기 목록)를 렌더러가 그린다. 없으면 그리지 않는다. 툰 그리기 목록은 씬 넷 모두 비워 두고(초원의 `buildDrawList()`도 `[]`), 단계 3에서 그 그리기 경로를 지운다 (결정 R3).
  - `dispose()`: 떠날 때. 만든 모듈(조작·화면)을 끊는다. `graphics`에 등록한 것은 실행 틀이 지운다.
- `debug`: 개발 서버에서 `window.__content`에 더해진다 (2026-12-10까지 `__game`). 콘텐츠가 제 상태(초원은 `world`, `camera`)를 넣고, 실행 틀은 `id`, `app`, `input`, `session`, `gl`, `getState`(놀이 상태)를 넣는다.

### 실행 틀 (`engine/app.ts`)

- 렌더러와 원시 입력을 한 번 만들고, WebGL2가 없거나 렌더러를 만들지 못하면 실패 안내(`ui/notice.ts`, `#screen`에 단추 없이)를 띄운다.
- **시계:** 고정 간격 `FixedStepper`(기본 `DEFAULT_FIXED_STEP_SECONDS` = 1/120초, 프레임 상한 `MAX_FRAME_SECONDS` = 0.1초). 콘텐츠가 `ctx.clock.setFixedStep(초)`로 간격을 바꾸고, 콘텐츠를 바꿀 때 기본값으로 돌린다. 느린 박자(칸 이동 같은)는 간격을 늦추지 말고 `physics/ticker.ts`의 `Ticker`로 고정 걸음을 센다 (`advance(dt)`가 찬 박자 수, `progress`가 다음 박자까지 비율).
- **놀이 상태:** 콘텐츠마다 같은 `PlaySession` 하나 (아래 "놀이 상태"). 실행 틀은 `playing`·`paused`로 갈 때 원시 입력을 비우고(`input.clear()`), `playing`이면 캔버스에 포커스를 준다. 탭이 가려지면(`visibilitychange`) 멈춘다. 콘텐츠 틀에 덮일 때 멈춤은 메인 페이지를 콘텐츠로 옮길 때(단계 6) 더한다. 지금 씬은 덮는 틀 안에서 돌고, 덮이는 쪽은 메인 페이지다.
- 조작 방식(키 배치, 포인터 잠금, 조이스틱)과 시작·멈춤 화면은 모른다 (결정 R4).

### 놀이 상태 (`engine/session.ts`)

`ready → playing ⇄ paused`, `playing → over → ready`. `start`·`pause`·`resume`·`finish`·`reset`은 정해진 상태에서만 바꾸고 `true`를 돌려준다. `play()`는 지금 상태에서 플레이로 간다 (시작 화면 단추). `subscribe`는 바뀔 때마다 등록한 차례로 부르고, 실행 틀이 먼저 등록하므로 모듈보다 앞서 돈다. DOM 없이 테스트한다 (`session.test.ts`). 씬 넷은 `over`로 가지 않는다.

### 콘텐츠가 고르는 모듈

| 모듈 | 파일 | 하는 일 |
|---|---|---|
| 걷기·나는 조작 | `controls/walkFly.ts`(읽기, DOM 없음), `controls/walkFlyControls.ts` | 원시 입력을 `Controls`(앞뒤·옆·위아래·빠르게·시점)로. 포인터 잠금(시작하면 잠그고 풀리면 멈춤, 편집기가 열린 동안 풀기), 터치 조이스틱 그리기. [input.md](input.md) |
| 시작·멈춤 화면 | `ui/playScreen.ts` | 놀이 상태마다 `#screen` 카드 글(`WALK_SCREEN_TEXT`)과 단추, 일시 정지 버튼, Esc 멈춤. "메인으로"(`#screen-home`)도 이 카드에 있다 |

씬 넷은 둘 다 쓴다 (`create`에서 `new PlayScreen(ctx.session)`, `new WalkFlyControls(ctx)`, `beforeStep`에서 `controls.read()`, `dispose`에서 끊기). 지금 모듈은 `engine/` 안에 둔다: 계층 규칙상 `lib/`은 `engine/`을 가져올 수 없어서, `lib/`으로 올리는 것은 계층 규칙을 고치는 단계(4·5)와 함께 한다.

### 그래픽 등록 (`engine/render/graphics.ts`의 `Graphics`)

| 함수 | 하는 일 |
|---|---|
| `defineMesh(kind, geometry)` | 이름으로 그릴 메시를 등록한다. `DrawItem.mesh`가 이 이름을 쓴다. `geometry`는 three.js `BufferGeometry`나 `GeometryData` |
| `defineSkinnedMesh(kind, geometry, skin)` | CPU 스키닝 메시를 등록한다. `DrawItem.skin`의 뼈 행렬로 그린다 (다리, 촉수) |
| `defineShader(kind, spec)` | 콘텐츠 셰이더(`ShaderSpec`)를 이름으로 등록한다. `DrawItem.material`이 `{ shader: kind, uniforms }`이면 이 셰이더로 그린다. `toon`은 바꿀 수 없다 |
| `setBillboardImages(images)` | 빌보드 아틀라스의 그림 목록(`BillboardImageDef`: 칸 크기, 프레임 수, 그리기 함수)을 바꾼다 |
| `loadBillboardImage(image, url)` | `draw`가 없는 그림을 파일에서 불러와 칸에 그린다 |
| `setSkybox(faces)` | 먼 배경 큐브맵의 여섯 면 캔버스. `null`이면 배경색만 |
| `addLayer(layer)` | 씬 셰이더로 그리는 `RenderLayer`(three.js 객체와 프레임마다의 `update`)를 빌보드 다음에 그린다. `overlay`인 층은 후처리 뒤에 그린다. 층이 제 렌더 타깃(그림자 깊이 그림 같은)을 먼저 그려야 하면 `prepare(renderer)`를 둔다: `update` 다음, 엔진 그림자·메인 패스 전에 부른다 (2026-12-05, Sponza) |
| `setScreenPasses(passes)` | 화면 전체 후처리 모듈(`ScreenPass`, `lib/shading/post`)을 순서대로 정한다. 메인 패스를 렌더 타깃에 그린 뒤 모듈을 거쳐 화면에 내고 `overlay` 층을 그 위에 그린다. 빈 배열이면 끈다. 넘긴 모듈은 엔진이 맡아 빠질 때·씬을 바꿀 때 `dispose`한다 ([threejs.md](threejs.md), [analysis/screenPass.md](screenPass.md)) |
| `addVideoScreen(videoId, screenMesh, model, place)` | 등록한 메시 자리의 캔버스를 뚫고 뒤에 YouTube 영상을 놓는다 |
| `moveVideoScreen(screen, model, place)` | 더한 영상 화면의 구멍과 영상을 새 자리로 옮긴다 (편집기에서 텔레비전을 옮길 때, 2026-12-04) |
| `canvas`, `viewProjection()` | 편집기 창구 (2026-12-04, [tuningEditor.md](tuningEditor.md)): 그리는 캔버스와 지난 프레임 카메라의 투영 × 뷰 행렬(열 우선 16개, 그리기 전 `null`). 콘텐츠가 편집 장면(`lib/editable`)을 올릴 때 넘긴다. 엔진은 콘텐츠를 모른 채 행렬만 내준다 |

엔진 기본 메시는 `sphere`, `box`, `cylinder`뿐이다 (`frame.ts`의 `ENGINE_MESHES`). 등록되지 않은 이름을 그리면 콘솔에 한 번 알리고 빈 지오메트리로 그린다. 지오메트리 도우미(`arrayGeometry`, `triangleGeometry`, `latheGeometry`, `displacedSphereGeometry`, `mergeParts`)는 `engine/render/geometry.ts`에 있다.

`App.load(definition)`은 지금 콘텐츠의 `dispose`를 부르고 `Renderer.resetContent()`로 등록된 메시·스킨·셰이더·그림·배경·층·영상 화면을 모두 지운 뒤 고정 간격을 기본값으로 돌리고 새 콘텐츠를 만든다. 플레이 중이었으면 멈춘다 (놀이 상태는 처음 연 뒤로 `ready`로 돌아가지 않는다).

### 정점 속성과 셰이더 (`engine/vertex.ts`, `engine/shader.ts`)

정점 속성과 셰이더는 엔진에 고정하지 않는다. 지오메트리는 이름 붙은 속성의 묶음이고, 셰이더는 자기가 읽는 속성의 모양을 밝힌다. 렌더러는 둘을 이름과 성분 수로만 맞춰 본다.

- `GeometryData { attributes, index? }`: 속성 이름마다 `VertexAttribute { array, itemSize(1~4), normalized? }`. 이름과 개수에 제한이 없다 (`position`, `normal`, `uv`, `color`, `aWeight` 같은). `position`이 없어도 된다 (정점 셰이더가 위치를 계산하는 경우). 등록할 때 `vertexCount`가 속성마다 정점 수가 같은지, 색인이 범위 안인지 검사한다.
- `VertexLayout`: 셰이더가 요구하는 속성 이름과 성분 수. 툰 셰이더는 `STANDARD_LAYOUT`(`position:3`, `normal:3`)이다.
- `ShaderSpec { vertexShader, fragmentShader, layout, uniforms?, blending?, depthWrite?, side? }`: GLSL 3.00 ES 원문. `modelMatrix`, `viewMatrix`, `projectionMatrix`와 `FRAME_UNIFORMS`(법선 행렬, 그림자, 카메라, 조명, 오클루전, 하프톤 칸)는 셰이더에 선언만 하면 엔진이 채운다. `uniforms`는 그리기 항목마다 따로 갖는 값과 기본값이다.
- `UniformValue`: 숫자·참거짓, 길이 2·3·4 배열(벡터), 길이 9·16 배열(열 우선 행렬). 텍스처 uniform은 아직 없다.
- `DrawItem.material`은 툰 재질 `Material`이나 `ShaderMaterial { shader, uniforms? }`이다 (`isShaderMaterial`로 가린다). 툰 재질은 `toonUniforms`로 툰 셰이더의 uniform이 된다.

렌더러(`engine/render/renderer.ts`)는 셰이더마다 메시 풀을 따로 두고, 그리기 항목을 재질의 셰이더 풀로 보낸다. 메시의 속성이 셰이더의 `layout`과 맞지 않거나, 그림자를 드리우는 항목에 `position`(3)이 없거나, 등록되지 않은 셰이더를 쓰면 그 항목은 그리지 않고 콘솔에 한 번만 알린다. 같은 지오메트리·셰이더 짝의 검사 결과는 기억해 둔다.

한계:

- 그림자 패스는 정점 셰이더를 쓰지 않고 `position`만 읽는다. 정점 셰이더가 정점을 움직이면 그림자는 움직이지 않는다.
- CPU 스키닝은 `position`, `normal`만 뼈로 옮기고, 나머지 속성(`uv` 같은)은 원본 배열을 그대로 쓴다.

### 엔진에 남긴 것

- 툰 셰이더(`engine/render/shaders/toon.frag`, `engine/render/toonShader.ts`)는 모든 씬이 함께 쓰는 기본 셰이더다. 톤 매핑·sRGB 변환은 공용 셰이더 엔진의 조각(`lib/shading/`, [shading.md](shading.md))이고, 렌더러는 `ShaderSpec` 원문의 `#include <shading/...>`를 재질을 만들 때 푼다 (2026-11-29). 재질 입력은 `Material`(`frame.ts`)이다. 콘텐츠가 툰 셰이더를 바탕으로 제 셰이더를 만들 때는 `MESH_VERTEX_SHADER`, `TOON_FRAGMENT_SHADER` 원문을 가져다 고친다.
- 툰 셰이더의 땅 무늬 `SurfacePattern.Dreamy`, `Gradient`는 지운 행성 씬([지운 콘텐츠 기록](removedContents.md))이 쓰던 것이지만 툰 셰이더 안에 있어서 엔진에 남겼다. 씬마다 무늬를 바꾸려면 툰 셰이더에 조각을 끼우는 방법(`onBeforeCompile` 같은)이 필요하다.
- 조명 모델(`Environment`: 해·달빛·하늘·땅 앰비언트, 그림자 반경)과 캐릭터 오클루전(`occluder`)도 엔진의 약속이다. 그림자 맵의 가운데(`shadowCenter`)와 밤을 정하는 땅의 중심(`worldCenter`)은 씬이 줄 수 있고, 없으면 원점이다. 거리 안개(`fog`, 배경색으로 섞음)도 씬이 켤 수 있다 (초원 씬이 쓴다, [meadow.md](meadow.md)).

## 초원 씬 (`content/meadow/`)

바람 부는 넓은 초원. 캐릭터와 카메라는 공용(`content/common/`)을 쓰고, 땅은 반지름 4000인 구의 꼭대기다. 잔디는 `RenderLayer`로 그린다. 자세한 것은 [meadow.md](meadow.md)에 있다.

## 구체 들판 씬 (`content/spheres/`)

수십만 개의 구가 떠 있는 공간을 나는 씬. 캐릭터 없이 씬 자신의 나는 카메라를 쓰고, 구는 `RenderLayer` 하나가 시야 절두체 컬링(`lib/culling/`) 뒤 한 번에 그린다. 같은 배치를 다른 음영으로 그리는 파생 씬 홀로그램 들판(`spheres/holo/`, `?scene=holo`)도 이 폴더에 있다 (씬끼리 가져오지 못하므로). 자세한 것은 [spheres.md](spheres.md)에 있다.

## Sponza 씬 (`content/sponza/`)

Khronos glTF Sponza 아트리움을 공용 PBR로 그리는 씬. 구체 들판과 같은 공용 나는 카메라(`content/common/flyCamera.ts`)를 쓰고, 모델·그림자·하늘 가림은 `RenderLayer` 하나가 그린다. 자세한 것은 [sponza.md](sponza.md)에 있다.

## 걷은 미니 게임 계층 (2026-12-10)

엔진을 거치지 않고 three.js를 직접 쓰던 미니 게임 계층(`src/games/`: `GameDefinition { id, start(root) }`·`GAMES`, 게임 뼈대 `lib/gameShell/`, `main.ts`의 `?game=` 갈래, `index.html`의 `#play`, `is-game` 스타일)을 지웠다. 게임 다섯을 2026-12-09에 지운 뒤 빈 계층만 남아 있었고, 콘텐츠를 실행 틀 하나 위에 모듈로 조합하기로 해서(사용자 요청, [plans/contentRuntime.md](../plans/contentRuntime.md) 단계 1) 새 게임도 그 틀에 더한다.

- 옛 `?game=<id>` 주소는 메인 페이지가 열린다. `contents.json`의 `open`은 `game`을 받지 않는다.
- 지운 코드는 커밋 `492373c`(게임이 있던 때)와 `748ba60`(빈 계층)에 있다. 계층을 두었던 까닭(엔진이 이동·시점 조작을 전제로 해서 칸·차례·클릭 놀이가 맞지 않음)과 그 결과 게임마다 고리·상태·입력을 다시 만든 것은 계획서 "평가"에 있다.

## 새 씬 추가 절차

1. `src/content/<씬>/index.ts`에 `ContentDefinition`을 만든다. `id`는 주소의 `?scene=` 값이 된다. 주소에 `?scene=`이 없으면 씬 대신 메인 페이지가 뜬다 ([home.md](home.md)).
2. `create(ctx)`에서 쓸 모듈(시작·멈춤 화면 `PlayScreen`, 조작 `WalkFlyControls`)을 만들고 `ctx.graphics`로 필요한 그래픽을 등록한다. 캐릭터를 쓰면 `defineCharacterMeshes(graphics)`를 부른다. 엔진 기본 메시만 쓰면 등록할 것이 없다.
3. 게임 상태는 GPU 없이 테스트할 수 있게 `world.ts`와 `objects/`에 두고, `render()`에서 `FrameData`로 바꾼다. 고정 간격이 120Hz가 아니어야 하면 `ctx.clock.setFixedStep`, 느린 박자는 `Ticker`.
4. 새 셰이더를 쓰기 전에 공용 셰이더 엔진(`lib/shading/`, [shading.md](shading.md))의 스타일·조각으로 되는지 본다. 씬에만 맞는 셰이더는 `content/<씬>/shaders/`에 둔다. 메시에 입히는 셰이더는 `graphics.defineShader`로 등록하고 `DrawItem.material`에 `{ shader, uniforms }`를 넣는다. 셰이더가 새 정점 속성을 읽으면 그 속성을 가진 `GeometryData`를 `defineMesh`로 등록한다. 메시 단위로 나눌 수 없는 그리기(한 번에 많은 객체, 따로 정렬하는 투명 객체)는 `graphics/`의 `RenderLayer`로 그린다.
5. `src/content/index.ts`의 `CONTENTS`에 더한다. 첫째는 `?scene=`의 id를 찾지 못했을 때 쓰는 씬이다.
6. 메인 페이지에서 들어가게 하려면 `src/home/contents.json`의 빈 컷에 `"open": { "scene": "<id>" }`와 미리 보기를 넣는다.
7. 다른 씬과 함께 쓸 것이 생기면 `content/common/`으로 옮긴다.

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

## 정점 속성 추상화 브라우저 확인 (2026-11-24, 개발 서버)

| 항목 | 결과 |
|---|---|
| 행성 씬 | 바꾸기 전과 같은 장면 |
| 개발 콘솔에서 `defineShader('vcolor', { layout: { position: 3, aColor: 4 } })`와 Uint8 정규화 `aColor`를 가진 `GeometryData` 삼각형 | 꼭짓점 색이 섞인 삼각형이 그려지고 `vcolor` 풀이 따로 생긴다 |
| 같은 삼각형을 툰 재질로 그리기 | 그리지 않고 `normal(3) 없음`을 한 번만 알린다 |
| `gl.getError()` | 0 |
