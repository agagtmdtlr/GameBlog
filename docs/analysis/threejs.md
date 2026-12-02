# three.js 적용 분석

자체 WebGL2 엔진을 three.js로 옮기면서 무엇을 three.js에 맡기고 무엇을 남겼는지 정리한 문서다.

- **규칙:** [rules/threejs.md](../rules/threejs.md)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** 커밋 `cc0d160` (2026-11-21, 전체 문서 재검토)
- **버전:** `three` 0.187.0, `@types/three` 0.187.0 (개발용)
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline cc0d160..HEAD -- src/engine src/content/*/graphics src/content/*/shaders src/main.ts package.json
```

"포팅 방침", "바뀐 파일", "대응표", "포팅 중 확인한 점", "결과", 2026-11-15 브라우저 확인은 포팅 당시의 기록이다. 물이 든 구, 발판, 자체 엔진 파일처럼 지금은 없는 것이 나오고, 파일 경로도 2026-11-24 엔진·콘텐츠 계층 분리 전의 것이다(`engine/renderer.ts`는 지금 `engine/render/renderer.ts`, `shaders/`는 `engine/render/shaders/`와 `content/planet/shaders/`). 현재 구조는 "렌더러 구조"와 [architecture.md](architecture.md)를 본다.

## 포팅 방침

- 화면 결과와 플레이는 포팅 전과 같게 유지한다. 그래서 PBR과 물 셰이더는 내용을 그대로 두고 three.js의 `RawShaderMaterial`로 옮겼다.
- WebGL 호출을 직접 하던 부분(컨텍스트, 프로그램, 버퍼, 프레임버퍼, 상태 전환)은 모두 three.js에 맡겼다. `src/`에 `gl.*` 호출은 남아 있지 않다.
- three.js는 `engine/renderer.ts`, `engine/billboardRenderer.ts`, `engine/bubbleRenderer.ts`, `main.ts`에서만 가져온다. `World`와 물리는 three.js를 모른다.

## 바뀐 파일

| 파일 | 변경 |
|---|---|
| `engine/renderer.ts` | three.js로 다시 작성 |
| `engine/frame.ts` | 새 파일. `FrameData`, `DrawItem`, `Material` 등 렌더러 입력 타입을 three.js와 분리해 둔 곳 |
| `engine/gl.ts`, `engine/shader.ts` | 삭제. `WebGLRenderer`가 대신한다 |
| `engine/mesh.ts`, `engine/mesh.test.ts` | 삭제. three.js 기본 지오메트리를 쓴다 |
| `shaders/depth.vert`, `shaders/depth.frag` | 삭제. 그림자 패스는 `MeshBasicMaterial`로 그린다 |
| `shaders/mesh.vert` | 속성과 행렬 이름을 three.js 규약으로 변경 |
| `shaders/pbr.frag`, `shaders/water.frag` | `#version` 줄만 제거 |
| `game/cameraRig.ts` | `viewProjection()` 대신 `view`(위치, 대상, 시야각)를 제공 |
| `game/world.ts` | 타입 가져오는 경로만 `engine/frame`으로 변경 |
| `main.ts` | WebGL2 확인, 렌더러 생성, 컨텍스트 손실 처리 변경 |

`engine/math.ts`, `engine/input.ts`, `physics/`, `content/`, `ui/`는 바뀌지 않았다.

## 대응표

| 포팅 전 (자체 엔진) | 포팅 후 (three.js) |
|---|---|
| `canvas.getContext('webgl2')` | `new WebGLRenderer({ canvas, alpha: true, antialias: true })`. 처음엔 `alpha: false`였고, 텔레비전 화면 자리를 뚫으려고 바꿨다 (2026-11-22). 지우기 알파는 1이다 |
| WebGL2 미지원 시 `null` 확인 | `three/addons/capabilities/WebGL.js`의 `isWebGL2Available()` |
| `ShaderProgram` (컴파일, 링크, uniform 위치 캐시) | `RawShaderMaterial` (`glslVersion: GLSL3`) |
| `uploadMesh`의 VAO와 버퍼 | `SphereGeometry(1, 96, 64)`, 표면 장면 객체(텔레비전·로켓, [analysis/surfaceScene.md](surfaceScene.md))의 `BoxGeometry(1, 1, 1)`(2026-11-21), 텔레비전 모형의 `BoxGeometry`·`CylinderGeometry`·`ExtrudeGeometry`·`ShapeGeometry`를 색마다 합친 것(2026-11-22), 로켓 모형의 `LatheGeometry`·`CapsuleGeometry`·`TorusGeometry`·`SphereGeometry`를 `mergeGeometries`로 합친 것과 창 유리 `CircleGeometry`(2026-11-21), 해 궤적의 `TorusGeometry`(2026-11-21, [analysis/sun.md](sun.md)), 위성의 `IcosahedronGeometry` + `mergeVertices`(2026-11-21, [analysis/moon.md](moon.md)), 인공위성 접시 안테나의 `LatheGeometry`(2026-11-22, [analysis/satellite.md](satellite.md)), 문어 외계인의 머리 `LatheGeometry`와 배열로 만든 눈가리개·촉수 지오메트리(2026-11-22, [analysis/alien.md](alien.md)), `GLTFLoader`로 불러온 캐릭터 다리 부품(2026-11-21, [analysis/character.md](character.md)). 포팅 직후에는 `BoxGeometry`도, 발판에는 `CylinderGeometry`도 썼으나 행성과 표면 작동 영역으로 바꾸면서 뺐다 |
| `DrawItem` 배열을 순서대로 `drawElements` | `Scene`에 넣은 `Mesh` 풀. 프레임마다 행렬과 uniform을 덮어쓴다 |
| `viewProj` 행렬을 uniform으로 전달 | `PerspectiveCamera`. 셰이더는 `projectionMatrix * viewMatrix`를 쓴다 |
| `computeLightViewProj` | `OrthographicCamera`를 광원 위치에 두고 원점을 보게 한다 |
| 깊이 텍스처와 프레임버퍼 | `WebGLRenderTarget` + `DepthTexture` (`compareFunction = LessEqualCompare`) |
| `depth` 프로그램 | `scene.overrideMaterial = MeshBasicMaterial({ colorWrite: false, polygonOffset… })` |
| `castShadow`가 아니면 건너뛰기 | 레이어 1에 그림자 메시만 넣고, 광원 카메라가 레이어 1만 본다 |
| `copyTexSubImage2D`로 장면 복사 | `FramebufferTexture` + `renderer.copyFramebufferToTexture()` |
| `gl.enable(BLEND)`, `depthFunc(LEQUAL)` | 물 재질의 `transparent: true`, `depthWrite: false` (깊이 함수 기본값이 `LessEqualDepth`) |
| 컨텍스트 손실 시 렌더러 폐기와 재생성 | `WebGLRenderer`가 내부에서 복구한다. 렌더러는 한 번만 만든다 |
| 셰이더 오류 시 예외 | `renderer.debug.onShaderError` 콜백으로 안내 화면을 띄운다 |

## 렌더러 구조

`Renderer`(`engine/render/renderer.ts`)는 그리기 장면 몇 개와 카메라 두 개를 가진다. 콘텐츠를 모르고, 씬이 `Graphics`로 등록한 메시·스킨·빌보드 그림·배경·셰이더 층을 그린다 (2026-11-24, [architecture.md](architecture.md)). 메시는 이름(`MeshKind`)으로 찾고, 엔진 기본 메시는 `sphere`, `box`, `cylinder`뿐이다. 2026-11-22까지는 콘텐츠 전용 그리기를 맡기는 `engine/contentRenderers/`(`ContentRenderer`, `RenderContext`, 장면 복사 `copySceneColor`)가 있었으나, 등록된 렌더러가 없어 작동 영역·콘텐츠 시스템과 함께 지웠다. 참고 구현은 커밋 `ad4cee7`에 있다.

- `scene`: `DrawItem`마다 `Mesh` 하나. 메시 풀은 셰이더(`ShaderKind`)마다 따로 있고, 그리기 항목은 재질의 셰이더 풀로 간다 (툰 재질은 `toon`). 풀은 필요한 만큼 늘어나고, 남는 메시는 `visible = false`로 숨긴다. 메시의 정점 속성이 셰이더의 `layout`과 맞지 않으면 그 항목을 숨기고 한 번만 알린다. 정점 속성과 셰이더 등록은 [architecture.md](architecture.md)의 "정점 속성과 셰이더"에 있다 (2026-11-24).
- `camera`: `CameraRig.view`의 값으로 매 프레임 갱신하는 `PerspectiveCamera`. 행성 위에서는 위쪽이 계속 바뀌므로 `lookAt` 전에 `camera.up`도 갱신한다
- `skyScene`: 씬이 `setSkybox`로 넘긴 큐브맵을 `background`로만 가진 장면. 없으면 그리지 않는다. 행성 씬은 먼 우주를 넘긴다. 메인 패스에서 가장 먼저 그린다 ([analysis/skybox.md](skybox.md), 2026-11-21)
- `billboardScene`: 별, 햇살, 해 눈을 한 번에 그리는 `BillboardBatch`의 메시 하나만 가진 장면. 그림자 패스에 넣지 않으려고 분리했다. 구조는 [analysis/billboard.md](billboard.md)에 있다 (2026-11-21, 그 전에는 별 `Sprite`만 가진 `skyScene`이었다)
- 콘텐츠 층: 씬이 `addLayer`로 더한 `RenderLayer`마다 장면 하나. 빌보드 뒤에 더한 순서대로 그린다. `overlay`인 층은 후처리가 있으면 후처리 뒤에 화면에 바로 그린다. 행성 씬의 비눗방울(`BubbleLayer`)이 여기 있다. 깊이를 쓰지 않고 가산 혼합한다 ([analysis/bubbles.md](bubbles.md), 2026-11-22, 2026-11-24까지는 렌더러의 `bubbleScene`)
- `lightCamera`: 그림자용 `OrthographicCamera`. 광원 방향은 해를 따라 매 프레임 바뀌고([analysis/sun.md](sun.md)), 방향이 +Y와 거의 나란하면 `lookAt`이 퇴화하지 않게 위쪽을 +Z로 바꾼다

프레임 순서는 포팅 전과 같다. `renderer.autoClear = false`로 두고 지우기를 직접 호출한다.

1. `setRenderTarget(shadowTarget)` → `clear()` → `overrideMaterial`을 걸고 `render(scene, lightCamera)`
2. `setRenderTarget(null)`(후처리가 있으면 후처리 렌더 타깃) → `setClearColor` → `clear()` → `render(skyScene, camera)`(먼 우주) → `render(scene, camera)` → `render(billboardScene, camera)`(빌보드, [analysis/billboard.md](billboard.md)) → 콘텐츠 층마다 `render(layerScene, camera)`(행성 씬은 비눗방울) → 후처리가 있으면 `setRenderTarget(null)` → 후처리 셰이더로 화면에 옮기기 → `clearDepth()` → `overlay` 층 → CSS3D 영상 층

**후처리 (스크린 패스 체인, 2026-12-02부터):** 씬이 `Graphics.setScreenPasses([...])`로 공용 모듈(`lib/shading/post`)을 정하면, 렌더러가 `ScreenPassChain`으로 메인 패스를 그리기 버퍼 크기의 멀티샘플 4 렌더 타깃(깊이를 읽는 모듈이 켜져 있으면 깊이 텍스처도)에 그리고, 켜진 linear 모듈을 선형 Half-float 사이 타깃으로 차례로 거쳐 캔버스에 낸 뒤 display 모듈을 덧입히고 `overlay` 층을 그린다. 구조는 [screenPass.md](screenPass.md), 설계 결정은 [plans/screenPass.md](../plans/screenPass.md)에 있다. 메인 페이지는 엔진 밖에서 같은 체인을 직접 쓴다 ([home.md](home.md)). 배경색을 선형 값인 척 넘기는 꾀는 그대로다. 아래는 2026-11-29~12-02의 옛 단일 후처리(`engine/render/postProcess.ts`, 지움) 기록이다. 씬이 `Graphics.setPostProcess({ fragmentShader, uniforms })`로 정하면, 메인 패스를 그리기 버퍼 크기의 렌더 타깃(멀티샘플 4, 깊이 버퍼)에 그리고, 화면을 덮는 삼각형 하나를 그 조각 셰이더로 그려 화면에 옮긴다. 셰이더는 `vUv`, `uScene`, `uResolution`을 받는다. 엔진·콘텐츠 셰이더는 화면 출력값(sRGB)을 직접 쓰므로 렌더 타깃도 색 공간 변환 없이 그 값을 담는다. three.js는 렌더 타깃을 지울 때 지우기 색을 선형으로 쓰므로, 후처리 중에는 배경색을 선형 값인 척 넘겨 출력값 그대로 담는다. 씬을 바꾸면(`resetContent`) 꺼지고 `PostProcess.dispose`를 부른다. `mipmaps: true`면 렌더 타깃 텍스처에 밉맵을 만들어 `textureLod`로 흐리게 읽을 수 있다. 메인 패스는 렌더 타깃에 여러 번 나눠 그리므로 자동 갱신(`mipmapsAutoUpdate`)을 끄고, 후처리 직전에 빈 장면을 한 번 그려 three.js가 멀티샘플을 풀고 밉맵을 만들게 한다. 초원의 렌즈 후처리(왜곡, 흐림, 빗방울)가 쓴다 ([meadow.md](meadow.md)).
- 한계: three.js 기본 재질은 렌더 타깃에 선형 값을 쓰므로, 후처리를 켠 씬에서 `setSkybox`의 큐브맵 배경은 어둡게 나온다. 지금 후처리를 쓰는 초원은 스카이박스가 없다.

### 행렬

모델 행렬과 법선 행렬은 `World`가 계산한 값을 그대로 쓴다. 메시는 `matrixAutoUpdate = false`이고, `mesh.matrix.fromArray(item.model)` 뒤에 `matrixWorldNeedsUpdate = true`를 켠다. three.js의 `normalMatrix`는 뷰 공간 기준이라 쓰지 않고, 월드 공간 법선 행렬을 `uNormalMatrix`로 따로 넘긴다.

### uniform

- 조명, 카메라 위치, 광원 행렬처럼 프레임 단위인 값은 `{ value }` 객체 하나를 모든 재질이 함께 참조한다. 한 번 고치면 모든 재질에 반영된다.
- 색, 거칠기, 무늬 같은 값은 메시마다 재질을 따로 만들어 넣는다. 셰이더 소스가 같으므로 GPU 프로그램은 three.js가 하나로 공유한다.
- `uPattern`(int)과 `uShadowMap`(sampler2DShadow)은 three.js가 프로그램의 uniform 타입을 읽어 알맞은 함수로 올린다.

### 셰이더 규약

`RawShaderMaterial`에 `glslVersion: GLSL3`를 주면 three.js가 `#version 300 es`만 붙인다. 나머지는 직접 선언한다.

- 속성 이름은 `position`, `normal`이다 (지오메트리 속성 이름과 같아야 한다).
- `modelMatrix`, `viewMatrix`, `projectionMatrix`는 선언만 하면 three.js가 채운다.
- 프래그먼트 출력은 `out vec4 fragColor`를 직접 선언한다.
- 셰이더 파일에 `#version`을 쓰면 중복되어 컴파일이 실패한다.

### 툰 셰이더 (`shaders/toon.frag`)

2026-11-21에 PBR(`pbr.frag`, Cook-Torrance)을 툰 셰이딩으로 바꿨다. 외곽선은 없고 음영을 단계로 나눈다. 재질 입력(`baseColor`, `roughness`, `metallic`, `emissive`, 무늬, 영역)과 uniform은 그대로다. TypeScript 이름도 `PbrMesh`→`ToonMesh`, `createPbrMesh`→`createToonMesh`, `pbrUniforms`→`toonUniforms`로 바꿨다. 아래 "포팅" 기록의 `pbr.frag`는 지금의 `toon.frag`다.

- **직사광:** `NoL × 그림자`를 `TOON_EDGES`(0.06, 0.32, 0.68)에서 끊어 0, 0.4, 0.75, 1의 4단계로 만든다. 그림자를 곱한 뒤 나누므로 몸의 음영과 드리운 그림자가 같은 단계로 보인다. 경계는 `fwidth` 폭만 부드럽게 넘겨 계단 현상을 막는다.
- **하이라이트:** `pow(NoH, mix(96, 6, roughness))`를 0.5에서 끊은 한 단계 점. 세기는 `(1 - roughness) × 0.25`라 거칠기 1이면 없고, 빛이 두 번째 단계 이상인 곳에만 생긴다. `metallic`이면 바탕색으로 물든다.
- **달빛:** 밤인 곳은 해 반대쪽에서 오는 `uMoonColor` 달빛을 같은 4단계로 받는다. 그림자는 없다. 밤의 정도는 `dot(normalize(vWorldPos), L)`(행성 중심이 원점)로 정한다 ([analysis/sun.md](sun.md)).
- **하프톤 점 (2026-11-22):** 그늘과 그림자에 코믹스 풍 점 무늬를 씌운다. 빛의 양은 해(`N·L × 그림자`)와 달빛(`N·(-L) × 밤`) 중 큰 값이고, `HALFTONE_LIGHT_LIMIT`(0.5) 이상이면 점이 없고 0에 가까울수록 점이 커진다(반지름 최대 `HALFTONE_MAX_RADIUS` 0.48칸, 넓이로 약 72%). 몸 아래 오클루전도 그늘로 쳐서 점을 찍는다. 점은 그 자리 색(직사광+앰비언트)을 `HALFTONE_INK`(0.5)배로 어둡게 칠하고, 발광에는 적용하지 않는다. 격자는 화면 공간(`gl_FragCoord`)이고 `HALFTONE_ANGLE`(0.35라디안) 기울인다. 칸 크기는 `renderer.ts`의 `HALFTONE_CELL_CSS_PX`(7) × 기기 픽셀 비율을 `uHalftoneCell`로 넘겨 화면 해상도와 상관없이 같은 크기로 보인다. 화면 공간이라 카메라가 움직이면 점 무늬는 화면에 고정되고 물체가 그 아래로 지나간다.
- **앰비언트:** 낮에는 하늘색과 땅색을 6:4로 섞은 한 색, 밤에는 `uNightAmbient`(푸른색)라 그늘이 평평한 한 색이 된다. 캐릭터 몸 아래 오클루전도 0.18에서 끊어 한 단계(45% 어둡게)로 둔다.
- 단계를 바꾸려면 `TOON_EDGES`(경계)와 `TOON_STEPS`(각 경계에서 오르는 밝기, 합 1)를 고친다.

### 색공간과 톤 매핑

three.js의 톤 매핑과 출력 색공간 변환은 내장 재질과 셰이더 청크에만 적용된다. `RawShaderMaterial`에는 적용되지 않으므로, 포팅 전처럼 셰이더 안에서 ACES와 sRGB 변환을 한다. `renderer.toneMapping`은 기본값(`NoToneMapping`)이다.

배경색은 sRGB 출력값이다. three.js는 지우기 색을 작업 색공간에서 출력 색공간으로 변환하므로, `Color.setRGB(r, g, b, SRGBColorSpace)`로 넣어 값이 그대로 나오게 한다.

## 포팅 중 확인한 점

- **캔버스 구멍과 HTML 영상 (2026-11-22):** 텔레비전 화면의 YouTube 영상은 WebGL 텍스처로 읽을 수 없어(다른 출처 iframe) `CSS3DRenderer`로 캔버스 뒤(`#video-layer`, `z-index: -1`)에 같은 카메라로 놓는다. `Renderer.addVideoScreen`이 `tvScreen` 지오메트리에 `MeshBasicMaterial`(검정, `opacity: 0`, `transparent`, `NoBlending`, `depthFunc: LessEqualDepth`, `depthWrite: false`)을 씌운 구멍 메시를 장면에 더한다. 투명 목록이라 불투명한 메시 뒤에 그려지고, 같은 깊이의 화면 유리 위에 색과 알파 0을 덮어써 영상이 보인다. 앞에 있는 캐릭터·물체는 깊이 검사로 구멍을 가린다. 비눗방울(가산 혼합)은 알파를 1로 만들므로 화면 앞을 지나면 그 자리만 영상이 가려진다. `body`에 배경색을 칠하면 그 배경이 음수 `z-index` 층을 덮으므로 바탕색은 `html`에만 둔다. 영상은 뒤에서 보거나 카메라 뒤에 있으면 `visibility: hidden`으로 감춘다(`display: none`은 iframe을 다시 불러올 수 있다).
- **장면 복사 형식:** 캔버스가 `alpha: false`라 RGBA 텍스처로는 복사할 수 없다. `FramebufferTexture.format = RGBFormat`만 주면 three.js가 크기 없는 `RGB` 내부 형식으로 `texStorage2D`를 호출해 `INVALID_ENUM`이 난다. `internalFormat = 'RGB8'`을 함께 지정해야 한다.
- **필터 기본값:** `DepthTexture`와 `FramebufferTexture`는 기본 필터가 `NearestFilter`다. 그림자의 하드웨어 PCF와 굴절 배경에는 `LinearFilter`를 지정한다.
- **그림자 타깃:** `WebGLRenderTarget`은 색 첨부를 항상 만든다. 깊이만 쓰는데도 2048×2048 RGBA8(약 16MB)이 추가로 잡힌다. `count: 0`은 0.187 기준 WebGPURenderer 전용이다.
- **셰이더 경고:** three.js가 프로그램 로그를 콘솔에 출력하면서, Windows(ANGLE)에서 `pbr.frag`의 PCF 반복문에 대한 `X3595` 경고가 보인다. 셰이더 내용은 포팅 전과 같고(전에는 로그를 출력하지 않았다) 동작에는 영향이 없다.
- **내장 그림자를 쓰지 않은 이유:** `renderer.shadowMap`은 내장 조명과 재질을 전제로 한다. 셰이더를 그대로 쓰기 위해 그림자 패스를 직접 구성했다.

## 결과

| 항목 | 포팅 전 | 포팅 후 |
|---|---|---|
| TypeScript (테스트 제외) | 1,746줄 | 1,620줄 |
| 셰이더 | 369줄 (5개) | 355줄 (3개) |
| 자동 테스트 | 53개 | 45개 (메시 테스트 8개 삭제) |
| 빌드 JS | 37.49KB (gzip 13.86KB) | 562.65KB (gzip 143.92KB). 기능이 늘어 `cc0d160` 기준 674.54KB (gzip 176.19KB) |

빌드 크기가 약 15배 늘었다. 0.187의 `WebGLRenderer`는 내장 재질과 셰이더 청크를 함께 포함하므로 이름으로 가져와도 크게 줄지 않는다.

## 새 재질을 만들 때 알아 둘 점

예전 `analysis/content.md`에서 옮겼다 (2026-11-22). 새 셰이더를 쓰기 전에 공용 셰이더 엔진(`lib/shading/`, [shading.md](shading.md))의 스타일과 조각으로 되는지 먼저 본다 (2026-11-29).

- **등록:** 메시에 입히는 셰이더는 `graphics.defineShader(kind, spec)`으로 등록하고 `DrawItem.material`에 `{ shader: kind, uniforms }`를 넣는다. 엔진이 `RawShaderMaterial`(`glslVersion: GLSL3`)을 만들고 `FRAME_UNIFORMS`(`engine/shader.ts`)를 채운다.
- **정점 셰이더:** `mesh.vert`(`MESH_VERTEX_SHADER`)를 재사용할 수 있다. three.js가 채우는 `modelMatrix`, `viewMatrix`, `projectionMatrix` 외에 `uNormalMatrix`, `uLightViewProj`를 uniform으로 넘겨야 한다. 출력은 `vWorldPos`, `vNormal`, `vObjectPos`, `vShadowCoord`다.
- **재질:** `RawShaderMaterial`에 `glslVersion: GLSL3`를 준다. 셰이더 파일에 `#version`은 쓰지 않는다.
- **겹쳐 그리기:** 같은 메시를 `mesh.vert`로 그리면 깊이가 같다. 재질의 깊이 함수 기본값이 `LessEqualDepth`이므로 `transparent: true`, `depthWrite: false`만 주면 된다.
- **색공간:** 프레임 버퍼에는 ACES와 sRGB 변환을 마친 값이 들어 있다. ACES는 새로 더하는 빛에만 적용한다. `acesFilm`, `linearToSrgb`는 공용 조각 `#include <shading/color>`로 가져온다 (2026-11-29).
- **씬 셰이더:** 새 셰이더는 `content/<씬>/shaders/`에 두고 그 씬의 `graphics/`에서 `RenderLayer`로 그린다. 툰 재질의 프레임 uniform이 필요하면 `RenderLayer.update`가 받는 `camera`, `environment`로 채운다.
- **uniform:** 프레임 단위 값은 `Renderer.frameUniforms`의 객체를 모든 셰이더의 재질이 함께 참조한다. 그리기 항목마다의 값(`ShaderSpec.uniforms`, `ShaderMaterial.uniforms`)은 `engine/render/uniforms.ts`가 배열 길이로 벡터·행렬을 골라 메시의 재질에 덮어쓴다. 셰이더에 없는 uniform은 조용히 무시된다. 값이 안 먹으면 이름부터 확인한다.
- **시간:** 전역 시계는 없다. 시간이 필요한 셰이더는 상태 클래스가 진행한 시간을 프레임 값으로 받는다.
- **위쪽:** 셰이더에서도 위쪽을 +Y로 가정하지 않는다. 행성 위에서 위쪽은 `normalize(위치 - PLANET.center)`다.
- **격자:** `SurfacePattern.Grid`는 구 메시 전용이다. 오브젝트 공간 방향을 정육면체 면에 투영해 격자를 그린다. 지금은 쓰는 곳이 없다.

## 브라우저 확인 방법

서버는 `.claude/launch.json`의 `gameblog`(원래 폴더, 5173)다. 작업 워크트리의 코드를 볼 때는 워크트리에서 `npm run task:preview`로 자리를 받고 알려 준 `wt-n`(5181~5186)을 띄운다. `launch.json`은 고치지 않는다 ([analysis/gitFlow.md](gitFlow.md) "미리 보기 자리"). 개발 서버에서만 `window.__game`을 쓸 수 있다. 엔진이 `scene`(씬 id), `app`, `input`, `gl`, `getState`를, 행성 씬이 `world`, `camera`를 넣는다. 씬을 다시 올리려면 `__game.app.load((await import('/src/content/index.ts')).findScene('planet'))`.

1. "시작하기" 버튼을 클릭한다. 상태가 `playing`이어야 물리가 돈다.
2. 캐릭터를 옮기려면 물리 몸체의 위치를 바꾼다. 다리(`Walker`)는 발이 멀어지면 회복 걸음으로 따라온다.

   ```js
   const g = window.__game;
   const [lat, lon] = [35, 60].map((d) => (d * Math.PI) / 180); // 위도, 경도
   const r = 18 + 1.32; // 행성 반지름 + 충돌 구 반지름(PLAYER_RADIUS). 땅이 높은 곳이면 더한다
   const p = [r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.cos(lon)];
   g.world.player.position = p;
   g.world.player.previousPosition = p;
   g.world.player.velocity = [0, 0, 0];
   ```

3. 이동은 키 이벤트를 보내 시험한다. `Input`은 `window`에서 받으므로 캔버스에 보내도 버블링으로 전달된다.

   ```js
   document.getElementById('game').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }));
   ```

4. `g.gl.getError()`와 콘솔 오류, 스크린샷을 확인한다.

## 브라우저 확인 (2026-11-15, 개발 서버)

| 항목 | 결과 |
|---|---|
| 시작 화면, 그림자, 격자, 구 줄무늬 | 포팅 전과 같은 모습 |
| 코랄 발판 | 구 색과 HUD 변경 |
| 블루 발판 | 물이 차오르는 중간, 완료, 이동 시 수면 기울기, 코랄로 복귀 정상 |
| Esc 일시 정지 | 일시 정지 화면 전환 |
| 컨텍스트 손실과 복구 (`WEBGL_lose_context`) | 복구 후 물이 든 구까지 정상 |
| `gl.getError()`, 콘솔 오류 | 없음 |

확인하지 않은 것: 실제 키보드·마우스 조작, 공개 URL, 프레임 시간 비교.

## 남은 일

- `engine/math.ts`의 `mat4Perspective`, `mat4LookAt`, `mat4Ortho`, `mat4TransformPoint`, `quatMultiply`, `quatNormalize`, `quatNlerp`, `quatFromUnitVectors`는 다른 런타임 코드에서 쓰지 않고 테스트만 남아 있다. `mat4Multiply`는 캐릭터 스키닝 행렬에 쓴다.
- 빌드 JS가 500KB를 넘어 Vite가 청크 크기 경고를 낸다.
- 조명과 재질을 three.js 내장(`MeshStandardMaterial`, `DirectionalLight`, `renderer.shadowMap`)으로 바꾸면 코드는 더 줄지만, 줄무늬·격자 무늬, 해석적 앰비언트 오클루전, 커스틱을 `onBeforeCompile`로 다시 넣어야 하고 화면이 달라진다.
