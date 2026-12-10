# three.js 적용: 포팅 기록

[threejs.md](../threejs.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

포팅 당시의 기록이다. 여기 나오는 툰 셰이더·그림자 패스·메시 풀·영상 화면(캔버스 구멍)은 2026-12-10에 지웠다 ([architecture.md](../architecture.md) "지운 엔진 그리기 경로").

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
| `uploadMesh`의 VAO와 버퍼 | `SphereGeometry(1, 96, 64)`, 표면 장면 객체(텔레비전·로켓, [지운 콘텐츠 기록](../removedContents.md))의 `BoxGeometry(1, 1, 1)`(2026-11-21), 텔레비전 모형의 `BoxGeometry`·`CylinderGeometry`·`ExtrudeGeometry`·`ShapeGeometry`를 색마다 합친 것(2026-11-22), 로켓 모형의 `LatheGeometry`·`CapsuleGeometry`·`TorusGeometry`·`SphereGeometry`를 `mergeGeometries`로 합친 것과 창 유리 `CircleGeometry`(2026-11-21), 해 궤적의 `TorusGeometry`(2026-11-21, [지운 콘텐츠 기록](../removedContents.md)), 위성의 `IcosahedronGeometry` + `mergeVertices`(2026-11-21, [지운 콘텐츠 기록](../removedContents.md)), 인공위성 접시 안테나의 `LatheGeometry`(2026-11-22, [지운 콘텐츠 기록](../removedContents.md)), 문어 외계인의 머리 `LatheGeometry`와 배열로 만든 눈가리개·촉수 지오메트리(2026-11-22, [지운 콘텐츠 기록](../removedContents.md)), `GLTFLoader`로 불러온 캐릭터 다리 부품(2026-11-21, [analysis/character.md](../character.md)). 포팅 직후에는 `BoxGeometry`도, 발판에는 `CylinderGeometry`도 썼으나 행성과 표면 작동 영역으로 바꾸면서 뺐다 |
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
