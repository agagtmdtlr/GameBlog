# WebGPU 전환 계획

실행 틀과 모든 콘텐츠를 `WebGLRenderer`에서 three.js의 `WebGPURenderer`(`three/webgpu`)로 옮기는 계획이다. 콘텐츠를 하나씩 옮기고, 다 옮길 때까지 WebGL 길은 그대로 돈다 (2026-12-14 사용자 결정: "콘텐츠별 단계 전환 (두 길 공존)").

- **기준:** main `e0c4ab4` (2026-12-14), three.js 0.187.0
- **규칙:** [rules.md](../rules.md)의 "three.js", "공용 셰이더"
- **상태:** 단계 1·2·3a·3b·4·5 끝남 (4·5는 로컬 화면 확인 남음). 결정 W1~W4 정함 (2026-12-14, W2는 고침). 6a·6b 끝남. 7a(구체 들판)·7b(초원)·3c 끝남. 다음은 단계 8(8a~8e로 나눔).
- **함께 볼 문서:** [engine/rendering.md](../engine/rendering.md), [lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md)

## 요청 (2026-12-14)

"web gpu로 넘어가고 싶어." 메인 페이지에는 `?webgpu` 거울 실험이 있었다 (단계 8c-2에서 지우고 `?webgpu`가 홈 전체 WebGPU 길이 되었다).

## 왜 셰이더를 다시 써야 하나

- `WebGPURenderer`는 노드 재질만 그린다. 내장 재질(`MeshStandardMaterial` 등)은 렌더러가 노드 재질로 바꿔 주지만, `ShaderMaterial`·`RawShaderMaterial`(GLSL)은 바꿔 줄 길이 없다 (0.187 `NodeLibrary.fromMaterial`은 등록된 내장 재질 종류만 안다).
- WebGPU가 없는 브라우저에서는 같은 렌더러가 WebGL2 백엔드로 같은 노드 재질을 그린다. 그래서 폴백을 따로 만들지 않는다. 대신 GLSL은 어느 백엔드에서도 못 쓴다.
- 지금 저장소: GLSL 파일 56개(약 3,000줄), 셰이더 재질을 만드는 TS 파일 73개. 상자 쌓기·기차처럼 셰이더가 없는 콘텐츠도 공용 PBR(GLSL)을 쓴다.

| 자리 | 셰이더 재질 쓰는 파일 | 비고 |
|---|---|---|
| `lib/shading/` (스타일·조각·묶기·디퍼드·후처리) | 19 | 조각 7개, 후처리 모듈 11개 |
| `content/home/` | 31 | 모니터·웹캠·창빛·햇빛 그림자·제목 마스크 등 |
| `content/meadow/` | 17 | 잔디·비·하늘 TV·캠코더 |
| `content/spheres/` | 4 | 홀로그램 |
| `content/giant-hand/` | 1 | 공용 PBR |
| `lib/editable/` 픽셀 고르기 | 1 | |

Sponza·배치 앱(`layout/`)은 공용 PBR과 제 그림자 타깃을 쓴다.

## 바뀌는 렌더러 API

- 만들기: `new WebGPURenderer({ canvas, antialias, alpha })` 뒤 `await renderer.init()`. 실행 틀의 렌더러 만들기가 비동기가 된다.
- 셰이더: TSL(`three/tsl`) 노드로 쓴다. three.js의 GLSL→TSL 변환기(`three/examples/jsm/transpiler/`)를 초안 만들기에 쓸 수 있지만, 결과는 손으로 다듬는다.
- 후처리: `RenderPipeline`(r183에서 `PostProcessing`의 새 이름)과 `pass()`·노드. 멀티 렌더 타깃은 `mrt()`.
- 읽기: `readRenderTargetPixels` → `readRenderTargetPixelsAsync` (픽셀 고르기).
- GPU 시간: WebGL 타이머 쿼리 → `trackTimestamp: true`와 `resolveTimestampsAsync()` (프로파일러).
- 그림자: 층이 만든 깊이 타깃 그림자(Sponza, 메인 페이지 햇빛)는 `RenderTarget`의 `DepthTexture`와 TSL 비교 샘플(`texture(...).compare(...)`)로 옮긴다 (W4).

## 결정 (2026-12-14 사용자 결정: W1~W3은 추천대로, W4는 사용자 요청)

- **W1 셰이더 자리:** 공용 셰이더는 `lib/shading/`에 TSL 함수·노드 재질로 둔다. GLSL `#include <shading/…>` 대신 TS `import`다. 콘텐츠만의 셰이더는 그대로 `content/<id>/shaders/`(`.ts`)에 둔다. (규칙 "셰이더 파일에 `#version`을 쓰지 않는다"는 마지막 단계에서 지운다.)
- **W2 톤 매핑·sRGB:** sRGB 변환은 렌더러 출력에서 한 번 한다. 톤 매핑은 렌더러에서 끄고(`NoToneMapping`) 빛을 선형으로 계산하는 셰이더(PBR)가 지금 식(ACES 근사식·AgX, `PBR_TONE`)으로 한다 (2026-12-14 고침: WebGPU 렌더러의 톤 매핑은 화면 전체에 걸려 재질마다 끌 수 없고, three.js ACES 식이 지금 근사식과 달라 화면이 바뀐다).
- **W3 두 길 공존 범위:** 콘텐츠는 옮기는 PR에서 그 콘텐츠의 WebGL 길(GLSL)을 지운다. 공용 셰이더·후처리는 마지막 WebGL 콘텐츠가 떠날 때까지 GLSL판과 TSL판을 함께 둔다.
- **W4 그림자:** 지금처럼 콘텐츠가 `prepare`에서 빛 쪽 깊이 타깃을 직접 그리고, 공용 PBR이 비교 샘플로 읽는 방식을 TSL로 옮긴다. 렌더러 그림자(`shadowMap`)로 바꾸지 않는다 (2026-12-14 사용자 요청: "내장 그림자 말고 webgpu으로 옮기면 안돼?"). 범위 맞추기(`fitSunShadow`)·부드러움·창빛 가림이 그대로 남아 화면이 덜 바뀐다. 깊이 타깃은 색 첨부 없이 만든다 (`count: 0`, R8 색 버퍼 우회가 필요 없다).

## 단계

단계마다 PR 하나. 보이는 모습이 바뀌는 단계는 초안 PR로 열고 사용자가 로컬에서 화면을 본 뒤 병합한다.

1. **계획서** (이 문서).
2. **실행 틀 (끝남):** `GraphicsOptions.backend`(`'webgl' | 'webgpu'`, 기본 `'webgl'`), 비동기 `App.create`와 `createWebGPURenderer`, `Graphics.webgpu`(`webgl`은 그대로 두고 하나 더함), 장치 손실 안내, 프로파일러의 WebGPU 그리기 세기·타임스탬프 GPU 시간, `rules.md` 규칙 W1~W4. 구조는 [engine/rendering.md](../engine/rendering.md) "WebGPU 백엔드". 아직 이 백엔드를 쓰는 콘텐츠가 없어 화면 확인은 단계 4에서 한다.
3. **공용 셰이더 TSL판.** 쓰는 콘텐츠 차례로 둘로 나눴다 (상자 쌓기·기차·거인의 손은 툰만 쓴다).
   - **3a (끝남):** 색 변환, 툰·외곽선 (`lib/shading/node.ts`, [lib/shading.md](../lib/shading.md) "TSL판"). GLSL판과 픽셀 비교로 확인.
   - **3b (끝남):** PBR (`createPbrNodeMaterial`): 직사광·반구·환경 맵 읽기·보풀·비침·화면 빛·그림자·하늘 가림·빛 가림 그림·바탕·노멀·금속성 거칠기 그림·반투명. Sponza가 쓰는 것 모두.
   - **3c (끝남):** 재질 옵션 `surface`·`wear`, 환경 맵 만들기(`node/environment.ts`), 만들 때 비어 있는 공유 텍스처(빈 텍스처로 짠 뒤 값이 생기면 재질을 다시 지음), `pbrNodeLookSlot`(재질 프리셋), 정적 묶음 쌍둥이. GLSL판과 픽셀 비교 통과. 메시 묶기 자체는 이미 재질 종류만 보므로 쌍둥이만 더했다.
4. **첫 콘텐츠 (끝남):** 상자 쌓기, 기차, 거인의 손 (공용 툰만 쓴다). `graphics: { backend: 'webgpu' }`와 `createToonNodeMaterial`. 클라우드에서 WebGL2 대체 길의 실제 페이지를 옮기기 전(main)과 비교했다: 1픽셀 모서리 선의 안티에일리어싱 말고는 같다.
5. **Sponza** (끝남: 노드 PBR·색 첨부 없는 깊이 타깃·좌표계별 그림자 행렬, W4).
6. **후처리:** `ScreenPassChain`과 모듈 11개의 TSL판. 모듈 성질(`needsDepth` 등)과 `post.chain` 튜닝은 그대로 둔다. `RenderPipeline` 노드 대신 WebGL판 체인 구조(`QuadMesh`, 사이 타깃 두 자리, 내부 해상도, 키우기)를 그대로 옮겼다: 모듈 구조·순서 규칙·`renderScale`을 다시 짜지 않고, display 혼합이 필요해서다. 디퍼드 시험(`?deferred`)은 옮기지 않고 단계 8에서 지운다 (2026-12-14 사용자 결정).
   - **6a (끝남):** 체인 틀(`post/node/`)과 단발 모듈 5개(렌즈 왜곡·젖은 렌즈·레트로 열화·제목 카드·필름 룩).
   - **6b (끝남):** 블룸·렌즈 플레어·피사계 심도·빛줄기·SSAO (여러 패스, 깊이 읽기).
7. **구체 들판, 초원** (콘텐츠 셰이더 약 20개). 콘텐츠 GLSL은 옮길 때 지운다 (W3).
   - **7a (끝남):** 구체 들판·홀로그램 들판. 임포스터 구(`depthNode`로 깊이 쓰기)·도형·개체별 재질·홀로 재질을 `content/spheres/shaders/*.ts`로. `surfacePattern`(3c의 일부)을 `lib/shading/node/surface.ts`에 더함. 홀로 후처리는 TSL판 체인 모듈. 클라우드 확인: 실제 WebGPU가 WebGL2 대체와 같고(평균 0.05/255) 대체가 main(GLSL)과 같다.
   - **7b (끝남):** 초원: 땅·잔디·거인·하늘 텔레비전(본체·줄·번짐)·비·번개·캠코더 HUD를 `content/meadow/shaders/*.ts`로, 후처리는 TSL판 체인 모듈. 실제 WebGPU가 WebGL2 대체와 같고(평균 0.002/255, 모든 층) 대체가 main과 같다. 한 그리기에 꼭짓점 버퍼 8개 한도가 하늘 텔레비전에서 걸려 속성을 묶었다.
8. **메인 페이지와 배치 앱:** 메인 페이지(직접 그리기 길 `ContentInstance.draw`) 전체. 범위를 재 보니 큰 단계라 다섯으로 나눈다 (2026-12-14 조사). 메인 페이지는 지금 WebGL로 도는 채 두고, 주소 `?webgpu`(지금은 거울 실험)를 "메인 페이지 전체를 WebGPU로"로 바꿔 두 길을 함께 두며 옮긴다. 기본을 WebGPU로 바꾸는 것은 8e다. 그래서 8a~8d는 병합해도 보이는 화면이 바뀌지 않고, 사용자가 로컬에서 `?webgpu`로 단계마다 본다.
   - **조사 결과:** `content/home/handheld/graphics`는 파일 약 60개·2만 줄이다. 공용 PBR을 부르는 파일 28개(`createPbrMaterial`; `.uniforms`를 직접 만지는 곳 5군데), 직접 짠 GLSL 재질은 6곳(창밖 `outside.vert/frag`·먼지·머그 김·모니터 화면·창 빛 가림 그림·픽셀 고르기), WebGL 렌더 타깃을 쓰는 곳은 햇빛 그림자(`sunShadow.ts`)·창 빛 가림(`windowMaskGpu.ts`)·제목 가림(`titleMask.ts`)·모니터 화면(`deskMonitor.ts`)·후처리(`screenPasses.ts`)다.
   - **8a 재질 길 고르기 (끝남):** `graphics/pbr.ts`(백엔드를 보고 GLSL판·TSL판 PBR을 만드는 `pbr()`와 슬롯 `pbrLook()`, TSL판 모듈은 `usePbrBackend('webgpu')`가 그때 내려받는다)를 두고 소품 파일 26개가 이것을 부른다. `.uniforms`로 `uEmissive`를 바꾸던 두 곳(천장 등 유리·로봇 눈)은 `emissive` 옵션에 `Vector3`를 넘기는 것으로 바꿨다. 기본이 WebGL이라 화면은 그대로다. `?webgpu`를 메인 페이지 백엔드로 잇고 환경 맵(`createNodeRoomEnvironment`)을 쓰는 것은 뷰를 두 렌더러로 일반화하는 8c에서 한다.
   - **8b 직접 짠 재질 (끝남):** 일반 재질인 창밖(`content/home/shaders/outside.ts`)·먼지(`dust.ts`)·머그 김(`steam.ts`)의 TSL판을 GLSL판 옆에 두고 `pbrBackend()`로 고른다 (TSL판 모듈은 `usePbrBackend('webgpu')`가 내려받는다). 먼지는 WebGPU 점이 1px라 알갱이를 화면 크기로 키운 네모 실례로 그린다. 실화면 대조: 창밖은 WebGL2 대체와 1/255 안, 먼지·김은 모양이 같고 선형 혼합이라 김은 조금 더 밝고 따뜻하며 옅은 먼지는 조금 더 어둡다 (사용자 로컬 확인). 렌더 타깃을 그리는 모니터 화면·창 빛 가림(`windowMaskGpu`)·제목 가림은 렌더러와 함께 바뀌어야 해서 8c로 옮겼다. 
   - **8c-1 그림자·창 빛 가림 (끝남):** `sunShadow.ts`가 렌더러를 보고 WebGPU면 `count: 0` 깊이 타깃(`RenderTarget`)에 멈춘 것·움직이는 것을 한꺼번에 다시 그린다 (깊이 복사 없이). `SUN_SHADOW.texture`는 백엔드의 깊이 그림을 주는 getter이고 행렬은 좌표계별(깊이 0~1, y 뒤집기)로 다시 만든다. 창 빛 가림 그림은 `content/home/shaders/windowMask.ts`의 `WindowMaskNodeRenderer`(그늘 층 y 뒤집어 그리기 + 가로·세로 흐림에 창 구멍 곱하기)가 같은 인터페이스로 그린다 (`windowLight.ts`가 백엔드로 고른다). 실화면 대조: 상자·공 그림자는 GLSL과 1/255 안, 가림 그림은 같은 모양.
   - **8c-2 렌더 타깃·후처리·뷰 (끝남):** 모니터 화면 CRT(`shaders/crt.ts`, 타깃은 코어 `RenderTarget`이라 화면 메시 uv를 뒤집지 않는다)·제목 가림(`titleMaskNode.ts`, 가위 없이 화면 크기)·스크린 패스(`shaders/screenPasses.ts`: 기본 체인·초점 계산은 GLSL판과 같고 디퍼드는 뺌)를 WebGPU판으로 만들고, `createHandheldView`가 렌더러 종류를 보고 환경 맵(`createNodeSceneEnvironment`)·패스·마스크를 고른다. 주소 `?webgpu`가 홈의 백엔드를 `'webgpu'`로 고른다 (`index.ts`의 `homeBackend`, 기본은 여전히 WebGL). 거울 실험(`webgpuMirror.ts`·문서·CSS)은 지웠다. 클라우드 실화면(WebGPU 렌더러의 WebGL2 대체): 홈 전체가 열리고 GLSL 화면과 거의 같다. 다른 점: 책상 위 투명 유리잔이 안 보임(8e 확인 항목), 픽셀 고르기는 WebGPU에서 빈 답(8d). 모니터 화면 CRT는 GLSL과 1/255 안.
   - **8d 편집기 (끝남):** 픽셀 고르기는 WebGPU에서 번호 그림 대신 광선(`lib/editable/graphics/rayPicker.ts`)으로 한다 (한 픽셀을 동기로 읽을 수 없고, 고르기 인터페이스가 동기라서). 계획(`planPickPass`)은 같아 가리는 메시·반투명 건너뛰기 규칙이 같다. 배치 앱(`layout/`)은 9a에서 옮겼다. 정적 묶음은 재질 쌍둥이(3c)로 WebGPU에서도 돈다.
   - **8e 켜고 지우기 (끝남):** 메인 페이지 기본 백엔드를 `'webgpu'`로 (`homeBackend`, 주소 `?webgl`로 예전 길, 단계 9에서 지운다). `?deferred` 시험(`lib/shading/deferred/`·G버퍼 조각·`pbr.frag`의 갈래·`deferredLighting`·디퍼드 테스트·`docs/lib/deferred.md`)을 지우고 `isPbrMaterial`은 `pbrMaterial.ts`로 옮겼다. 투명 유리: GLSL판은 sRGB로 바꾼 미리 곱한 색을 sRGB 값에 더해 반사가 또렷한데 선형 혼합에서는 사라져, 반투명 PBR은 sRGB로 바꾼 값을 선형 값처럼 내 테두리가 보이게 했다 (클라우드 화면으로 유리잔 테두리가 돌아옴을 확인, 모양·밝기는 로컬 확인).
9. **WebGL 길 지우기:** 셋으로 나눈다. **9a (끝남):** 배치 앱을 `WebGPURenderer`로 (작업 화면·비율 띠 렌더러, 광선 고르기, 외곽선 TSL판, 등록부 `ready()`). 클라우드 WebGL2 대체 화면에서 열리고 비율 띠·평면 배치가 그려진다. **9b-1 (끝남):** 실행 틀·메인 페이지의 WebGL 길 삭제(`GraphicsOptions.backend`·`Graphics.webgl`·`?webgl`·메인 페이지 GLSL·`PixelPicker` 쓰임·GL 후처리 연결), 메인 페이지 첫 로딩의 모듈 내려받기를 한꺼번에. **9b-2:** `lib/shading`의 GLSL·GL 후처리·GL 프로파일러 삭제. **9c:** 문서 정리.
    GLSL 파일·`resolveShading`·GLSL 검사, `WebGLRenderer` 만들기, WebGL 전용 규칙과 함정을 지우고 문서를 정리한다. 이 계획서를 지우고 남길 결정을 [engine/rendering.md](../engine/rendering.md)로 옮긴다.

## 함정·확인할 것

- 렌더러 만들기가 비동기라 첫 프레임 전에 `init()`을 기다린다 (`App.create`, 단계 2). 노드 재질은 처음 그릴 때 컴파일하므로 첫 프레임이 끊길 수 있다 (`renderer.compileAsync`로 미리).
- WebGL2 백엔드는 WebGPU 백엔드와 기능이 조금 다르다 (타임스탬프, 일부 텍스처 형식). 두 백엔드 모두에서 본다 (`forceWebGL: true`로 시험).
- `alpha: true`·투명 바탕(메인 페이지)과 지우기 색의 색공간 처리가 바뀐다. W2와 함께 본다.
- 번들: `three/webgpu`는 `three`보다 크다. `'webgpu'` 콘텐츠만 동적으로 받는다. 첫 `'webgpu'` 콘텐츠(단계 4)에서 빌드 크기를 잰다.
- 프로파일러: WebGPU 길에는 GPU 대기·WebGL 호출 시간·인스턴스·정점 수가 없다. 타임스탬프 풀이는 비동기라 몇 프레임을 묶어 나눈다.
- 클라우드의 헤드리스 Chromium(SwiftShader)에서도 WebGPU와 WebGL2 대체가 돈다. 다만 WebGPU로 몇 초 넘게 계속 그리면 SwiftShader가 장치를 잃는다 (가장 작은 three.js 장면에서도 같다). 실제 WebGPU 길의 연속 그리기는 로컬에서 본다. 캔버스는 읽히지 않아 sRGB 렌더 타깃에 그려 `readRenderTargetPixelsAsync`로 읽어 GLSL판과 비교한다. 실제 기기 화면은 단계마다 로컬에서 본다.
- 톤 매핑은 화면 전체에 걸린다 (재질마다 `toneMapped`로 끌 수 없다). 그래서 렌더러는 끄고 PBR이 셰이더에서 한다 (W2).
- 반투명 PBR은 WebGPU에서 선형으로 섞여 GLSL 길(sRGB로 섞음)보다 투명하게 보인다. 메인 페이지 렌즈·유리(단계 8)에서 본다.
