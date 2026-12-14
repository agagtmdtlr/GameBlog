# three.js 렌더러

실행 틀의 렌더러 구조와 그리기 순서, 셰이더 규약, 색공간·톤 매핑, 새 재질을 만들 때와 브라우저로 확인하는 방법.

- **기준:** main `e391414` (2026-12-11), `three`·`@types/three` 0.187
- **규칙:** [rules.md](../rules.md)의 "three.js"

## 한눈에

렌더링은 three.js로만 한다. `src/`에 WebGL 직접 호출(`gl.*`)은 없고, 컨텍스트·프로그램·버퍼·렌더 타깃·상태 전환은 three.js가 맡는다. 실행 틀의 `Renderer`는 콘텐츠를 모르고, 콘텐츠가 `Graphics`로 등록한 하늘 상자·층·후처리를 프레임마다 받은 카메라와 빛(`FrameView`)으로 그린다 ([architecture.md](architecture.md) "그래픽 등록"). 지오메트리·셰이더·uniform은 모두 콘텐츠 층(`RenderLayer`)이 갖는다.

그리는 길은 둘이다.

| 길 | 쓰는 곳 | 하는 일 |
|---|---|---|
| 층 (`ContentInstance.render`) | 씬 넷 | `Renderer.render`가 배경 → 층 → 후처리 → 덧그리는 층 차례로 그린다. 자동 지우기를 끈다 |
| 직접 (`ContentInstance.draw`) | 메인 페이지 | 콘텐츠가 `graphics.webgl`(같은 `WebGLRenderer`)로 제 장면을 그린다. three.js 기본값(자동 지우기)이고, 후처리 체인도 직접 쓴다 ([content/home.md](../content/home.md)) |

렌더러는 콘텐츠가 `GraphicsOptions.backend`로 고른다: `'webgl'`(기본, `WebGLRenderer`)이나 `'webgpu'`(`three/webgpu`의 `WebGPURenderer`). 모든 콘텐츠를 `'webgpu'`로 옮기는 중이다 ([plans/webgpu.md](../plans/webgpu.md)). 아래 설명은 따로 적지 않으면 `'webgl'` 길의 것이다. 메인 페이지는 기본이 `'webgpu'`이고 주소에 `?webgl`이 있으면 `'webgl'`로 연다 (`content/home/index.ts`의 `homeBackend`, 단계 9에서 `'webgl'` 길을 지운다).

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/runtime/render/renderer.ts` | `Renderer` (`Graphics` 구현): 밖에서 만든 three.js 렌더러 하나, 하늘 상자 장면, 층마다 장면 하나, `PerspectiveCamera` 하나, `ScreenPassChain`(WebGL만). 렌더러 만들기 `createWebGLRenderer`·`createWebGPURenderer` |
| `src/runtime/render/graphics.ts` | `Graphics`, `RenderLayer`, `GraphicsOptions`, `GraphicsBackend`, `ThreeRenderer` 타입 |
| `src/runtime/render/noGraphics.ts` | 렌더러 없이 연 콘텐츠의 빈 창구 (`webgl`은 `null`) |
| `src/runtime/app.ts` | WebGL2 확인(`three/addons/capabilities/WebGL.js`의 `isWebGL2Available`, `'webgpu'`는 WebGPU나 WebGL2), 렌더러를 한 번 만들기(비동기 `App.create`), 셰이더 오류·장치 손실 안내 |
| `src/lib/shading/` | 공용 셰이더 스타일(툰·외곽선·PBR)과 GLSL 조각, 후처리 `post/` ([lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md)) |
| `src/content/<id>/graphics/`, `shaders/` | 콘텐츠의 층과 GLSL |

**렌더러 설정**

- `WebGLRenderer({ canvas, alpha: true, antialias, powerPreference })`. `antialias`·`powerPreference`는 첫 콘텐츠의 `GraphicsOptions`(기본 `true`, `'high-performance'`). 메인 페이지는 `antialias: false`, `'default'`.
- `alpha: true`는 지운 영상 화면(캔버스 구멍) 때문에 켰던 것이다. 끄면 알파를 1보다 작게 쓰는 층이 섞이는 모습이 달라질 수 있어 그대로 둔다. 배경은 알파 1로 지운다. 메인 페이지는 투명한 바탕에 페이지 색이 비친다.
- `resizeToDisplay()`: 캔버스 CSS 크기에 그리기 버퍼를 맞추고 픽셀 비율은 `devicePixelRatio`를 최대 2로 자른다.
- 카메라: `CameraView`로 프레임마다 `fov`·`aspect`·`near`·`far`를 정하고, `lookAt` 전에 `camera.up`을 갱신한다 (위쪽이 자리마다 다를 수 있다).
- 컨텍스트 손실과 복구는 `WebGLRenderer`가 처리하므로 렌더러는 한 번만 만든다. 셰이더 컴파일·링크 실패는 `renderer.debug.onShaderError`가 로그를 찍고 실패 안내를 띄운다.

**WebGPU 백엔드 (`'webgpu'`)**

- `createWebGPURenderer`가 `three/webgpu`를 그때 동적으로 받아 `WebGPURenderer({ canvas, alpha: true, antialias, powerPreference, trackTimestamp })`를 만들고 `await init()`한다. WebGPU가 없으면 three.js가 WebGL2 백엔드로 그린다 (콘솔 `렌더러: WebGPU` / `렌더러: WebGL2 대체`).
- `powerPreference: 'default'`는 WebGPU에 없어 힌트를 주지 않는다. `trackTimestamp`는 렌더러를 만들 때 프로파일러가 켜져 있으면(`?profile`) 켠다.
- 렌더러는 톤 매핑 없이(`NoToneMapping`) sRGB로 낸다 (결정 W2). 렌더러 톤 매핑은 화면 전체에 걸려 재질마다 끌 수 없어서, 빛을 선형으로 계산하는 PBR TSL판은 셰이더에서 톤 매핑한다. 그래서 툰·외곽선·PBR과 지우기 색(배경)이 GLSL 길과 같은 색으로 나온다.
- 프로파일러는 `info.render`(그리기 호출·삼각형·선·점, 인스턴스·정점 수 없음)를 프레임마다 지우고 읽고, GPU 시간은 `resolveTimestampsAsync`로 잰다. 풀이가 비동기라 몇 프레임을 묶어 나눈다. GPU 대기·WebGL 호출 시간은 없다.
- 장치를 잃으면(`onDeviceLost`) 실패 안내를 띄운다. 셰이더(노드) 오류는 three.js가 콘솔에 찍는다.
- `Graphics.webgpu`가 렌더러이고 `webgl`은 `null`이다. 층의 `prepare`는 `ThreeRenderer`(둘 중 하나)를 받는다. `__content.gl`은 `null`이다.
- 스크린 패스: `setScreenPasses`는 백엔드에 맞는 모듈만 받는다(WebGPU는 `NodeScreenPass`, [screenPass.md](../lib/screenPass.md) "WebGPU판"; 맞지 않으면 예외). 체인은 `Renderer.create`가 만든다. 실행 틀은 렌더러를 한 번만 만들므로 백엔드가 다른 콘텐츠로 `load`하면 경고만 찍는다.

**그리기 순서 (`Renderer.render`)**

1. `autoClear = false`, 카메라 갱신, 모든 층의 `update(view)`, 그다음 모든 층의 `prepare?(renderer)` (제 렌더 타깃: Sponza 그림자 등).
2. 후처리가 있으면 `chain.begin`의 렌더 타깃, 없으면 화면. `setClearColor(background)` → `clear()`.
3. 하늘 상자(`setSkybox`의 큐브맵, 내장 배경 셰이더라 깊이를 쓰지 않는다) → 층을 더한 순서대로. 후처리가 있으면 `overlay` 층은 건너뛴다.
4. 후처리가 있으면 `chain.end`로 화면에 낸 뒤 `clearDepth()` → `overlay` 층.

후처리 체인은 메인 패스를 멀티샘플 4 타깃에 그리고, 켜진 linear 모듈을 Half-float 선형 타깃으로 차례로 거쳐 캔버스에 낸 뒤 display 모듈을 덧입힌다 (켜진 linear 모듈이 없으면 메인 패스를 화면에 바로 그린다). 구조와 모듈은 [lib/screenPass.md](../lib/screenPass.md).

`resetContent()`는 층을 장면에서 빼고 `dispose?()`를 부르고, 후처리 모듈을 `dispose`하고, 하늘 상자 텍스처를 지운다.

## 셰이더 규약

- 콘텐츠 셰이더는 `RawShaderMaterial`에 `glslVersion: GLSL3`. three.js는 `#version 300 es`만 붙이므로 나머지는 직접 선언한다. 공용 스타일(`lib/shading/styles/`)은 `ShaderMaterial`(three.js가 내장 uniform·속성을 선언, `instancing` 조각이 이를 읽는다)이다.
- 셰이더 파일에 `#version`을 쓰지 않는다 (중복되어 컴파일이 실패한다). 첫 줄은 `precision highp float;`.
- 속성 이름은 지오메트리 속성 이름과 같다 (`position`, `normal` 등). 렌더러는 속성 이름을 모른다.
- `modelMatrix`, `viewMatrix`, `projectionMatrix`, `cameraPosition` 같은 내장 uniform은 선언만 하면 three.js가 채운다. three.js의 `normalMatrix`는 뷰 공간 기준이다.
- 출력은 `out vec4 fragColor;`를 직접 선언한다.
- 공용 조각은 `#include <shading/<이름>>` 줄(`precision` 다음)을 쓰고 `resolveShading`으로 푼다 (`color`, `toon`, `pbr`, `surface`, `instancing`, `screenPass`). 같은 조각은 한 번만 들어가고, 모르는 이름은 예외다.
- 셰이더 원문은 `?raw`로 가져온다 (`import grassFrag from '../shaders/grass.frag?raw'`).

## 색공간과 톤 매핑

- three.js의 톤 매핑과 출력 색공간 변환은 내장 재질과 셰이더 청크에만 적용된다. 그래서 셰이더 안에서 ACES와 sRGB 변환을 한다: `#include <shading/color>`의 `acesFilm`, `linearToSrgb`(`srgbToLinear`). `renderer.toneMapping`은 켜지 않는다 (기본 `NoToneMapping`).
- 셰이더 계산과 `Environment`의 빛 색은 선형 RGB다. 화면 버퍼에는 ACES·sRGB 변환을 마친 값이 들어간다.
- 배경색(`Environment.background`)은 화면 출력값(sRGB)이다. three.js가 지우기 색을 작업 색공간에서 출력 색공간으로 바꾸므로 `Color.setRGB(r, g, b, SRGBColorSpace)`로 넣어 값이 그대로 나오게 한다. 후처리 렌더 타깃에는 three.js가 지우기 색을 바꾸지 않고 쓰므로, 그때는 `LinearSRGBColorSpace`인 척 넘겨 출력값 그대로 담는다.
- 후처리 메인 타깃에도 화면 출력값(sRGB)이 담겨야 한다. three.js 내장 재질은 렌더 타깃에 선형 값을 쓰므로, 층에 내장 재질을 쓰면 `writeSrgbToTargets`(`lib/shading/post`)로 고친다.

## 새 재질 만들 때

1. 공용 셰이더(`lib/shading/`, [lib/shading.md](../lib/shading.md))의 스타일·조각으로 되는지 먼저 본다.
2. 콘텐츠만의 셰이더는 `content/<id>/shaders/`에 두고 `graphics/`의 `RenderLayer`에서 쓴다. three.js는 그래픽 파일에서만 가져온다 (`src/layers.test.ts`).
3. 렌더러가 채워 주는 프레임 uniform은 없다. 카메라 위치·빛·안개는 `update(view)`의 `camera`, `environment`로 층이 채운다 (안개는 `uFogColor` = `background`, `uFogRange` = `fog`).
4. 시간이 필요하면 상태 클래스가 진행한 시간을 프레임 값으로 받는다 (전역 시계 없음). 멈춘 동안에도 움직일 것(그레인)만 실제 시계를 쓴다.
5. 위쪽을 +Y로 박지 않는다. 카메라 위쪽은 `CameraView.up`이고, 초원 땅은 큰 구의 꼭대기다.
6. 같은 메시를 같은 정점 셰이더로 겹쳐 그리면 깊이가 같다. 깊이 함수 기본값이 `LessEqualDepth`라 `transparent: true`, `depthWrite: false`만 주면 된다.
7. 반투명 층은 불투명한 층 다음에 더한다 (`addLayer` 차례가 그리는 차례).

## 함정·한계

- 셰이더에 없는 uniform은 조용히 무시된다. 값이 안 먹으면 이름부터 본다.
- 후처리를 켠 콘텐츠에서 `setSkybox`의 큐브맵은 어둡게 나온다 (렌더러가 하늘 상자 장면을 `writeSrgbToTargets`로 고치지 않는다). 지금 하늘 상자를 쓰는 Sponza는 후처리가 없다.
- `WebGLRenderTarget`은 색 첨부를 늘 만든다 (`count: 0`은 0.187에서 WebGPURenderer 전용). 깊이만 쓰는 타깃은 색을 `R8`로 줄인다 (Sponza 그림자, 메인 페이지 햇빛 그림자).
- `DepthTexture`, `FramebufferTexture`의 기본 필터는 `NearestFilter`다. 하드웨어 PCF나 부드러운 읽기에는 `LinearFilter`를 준다. `FramebufferTexture`를 RGB로 쓰려면 `internalFormat = 'RGB8'`도 줘야 한다 (`format`만 주면 `INVALID_ENUM`).
- 내장 그림자(`renderer.shadowMap`)는 내장 재질 전제라 쓰지 않는다. 그림자가 필요한 층은 제 깊이 타깃을 `prepare`에서 그린다.
- three.js가 프로그램 로그를 콘솔에 찍어, Windows(ANGLE)에서 셰이더 반복문 경고(`X3595`)가 보일 수 있다. 동작에는 영향이 없다.
- three.js 버전을 올리면 위 네 가지(색 첨부, 필터 기본값, `RGB8`, 로그)와 색공간 처리를 다시 본다.

## 브라우저로 확인하는 방법

- 서버: 원래 폴더는 `.claude/launch.json`의 `gameblog`(25173). 작업 워크트리의 코드는 워크트리에서 `npm run task:preview` 뒤 `preview`(25180)를 띄운다. `launch.json`은 고치지 않는다 ([dev/environments.md](../dev/environments.md)).
- 개발 서버에서만 `window.__content`가 있다: `id`, `app`, `input`, `session`, `gl`, `getState()`와 콘텐츠의 `debug`(초원은 `world`, `camera`).

1. "시작하기"를 누르거나 `__content.session.play()`. `playing`이어야 고정 걸음이 돈다.
2. 이동은 키 이벤트로 본다. 원시 입력은 `window`에서 받는다.

   ```js
   document.getElementById('game').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
   ```

3. 자리를 옮기려면 콘텐츠의 `debug` 상태를 바꾼다 (초원 `__content.world.player`, 나는 씬 `__content.camera.position`).
4. `__content.gl.getError()`가 0인지, 콘솔 오류가 없는지, 스크린샷을 본다.

## 지운 툰 셰이더

엔진 툰 셰이더(`engine/render/shaders/toon.frag`, `mesh.vert`)와 그 메시 풀·그림자 패스는 2026-12-10에 지웠다 ([architecture.md](architecture.md) "지운 엔진 그리기 경로", 직전 커밋 `7cad6c5`). 되살릴 때 코드 밖에서 알아 둘 것:

- 모델 행렬과 월드 공간 법선 행렬(`uNormalMatrix`)은 콘텐츠가 계산해 넘겼다 (`matrixAutoUpdate = false`).
- 프레임 값(조명, 카메라 위치, 광원 행렬)은 `{ value }` 객체 하나를 모든 재질이 함께 참조했고, 재질 값은 메시마다 따로 넣었다.
- 그림자는 광원 정사영 카메라로 2048 깊이 맵을 `overrideMaterial`로 그리고 `sampler2DShadow` 3 × 3 PCF. 음영은 `N·L × 그림자`를 네 단계로 끊고, 화면 공간 하프톤 점을 그늘에 씌웠다.
