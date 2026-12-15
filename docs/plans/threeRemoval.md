# three.js 의존성 제거 계획

three.js를 걷어내고 WebGPU를 직접 쓰는 계획이다 (2026-12-15 사용자 요청: "어렵더라도 three.js의 의존성을 제거하도록 시도"). 코드는 아직 없다. 결정 T1~T10이 정해지면 단계 순서대로 PR을 낸다. 끝나면 남길 결정만 [engine/rendering.md](../engine/rendering.md)로 옮기고 이 문서는 지운다.

- **기준:** main `ca14f5f` (2026-12-15), `three` 0.187
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js", "문서". 먼저 읽을 문서: [engine/rendering.md](../engine/rendering.md), [lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md), [lib/loadTrace.md](../lib/loadTrace.md)

## 왜 하나

휴대폰 로딩 병목의 큰 몫이 three가 TSL 노드를 WGSL로 바꾸는 JS 단계(메인 페이지 컴파일 약 5초)다 ([plans/progressiveLoad.md](progressiveLoad.md)). 이 변환은 메인 스레드에서 돌아 워커로 못 옮기고, 우버 셰이더로 묶어도 휴대폰에서 이득이 없었다. WGSL을 직접 쓰면 변환이 없어지고, WGSL 텍스트와 파이프라인 구성은 우리가 캐시·순서 제어할 수 있다. 다만 컴파일된 GPU 바이너리는 꺼낼 수 없어, 드라이버가 WGSL을 기계어로 바꾸는 시간(GPU 프로세스, 비동기)은 그대로다. **이 계획이 아끼는 것은 JS 변환 시간이고, 얼마나 아끼는지는 단계 0 시험에서 먼저 잰다.**

## 지금 three가 하는 일

2026-12-15 조사 (코드 변경 없음). 비테스트 `src` 346파일 5.2만 줄 중 three를 가져오는 곳은 146파일 2.9만 줄(약 55%)이다. 테스트 16개도 가져온다.

| 덩어리 | 규모 | 비고 |
|---|---|---|
| 렌더 경로 (`three/tsl`·`three/webgpu`) | 약 1만 줄. TSL 43파일 4.9천 줄, NodeMaterial 44파일, 후처리 `lib/shading/post/node` 16파일 | GLSL·`ShaderMaterial`은 없다 |
| 수학·씬 그래프·지오메트리 (`'three'`만) | 약 1.9만 줄, 대부분 `content/home/handheld`(74파일) | `Mesh` 352, `BufferGeometry` 228, `Group` 217, `CanvasTexture` 115, `BoxGeometry` 63, `CylinderGeometry` 60 같은 사용 |
| 애드온 | `BufferGeometryUtils` 20, `RoundedBoxGeometry` 13, `GLTFLoader` 3, `RoomEnvironment` 1, `lil-gui`, `WebGL` 확인 | |
| 이미 three 없음 | `lib/math`(자체 벡터·행렬·사원수), `physics`, `rapier`, `cloth`, `character`, `profiler`, `save`, `tuning`, `runtime`의 `frame`·`loop`·`input`·`session` | 규칙 "three.js 안 씀"이 지켜진 곳 |

실행 틀에서 three를 쓰는 파일은 `runtime/app.ts`, `runtime/render/graphics.ts`, `runtime/render/renderer.ts` 셋뿐이다. 틀에서 three가 새는 곳은 셋이다: `Graphics.webgpu`(렌더러 노출), `RenderLayer.object`(`Object3D`), `RenderLayer.prepare(renderer)`.

three가 대신 해 주던 일을 우리가 맡아야 한다: GPU 자원 수명(버퍼·텍스처·샘플러), 파이프라인·바인드 그룹 만들기와 캐시, 변환 계층(씬 그래프)과 행렬 갱신, 컬링·정렬·인스턴싱, 조명 uniform, 렌더 타깃·MSAA·리사이즈, 후처리 렌더 그래프, 파일 로더, 장치 손실, WebGL2 대체.

## 방향

**가운데에 얇은 `gpu` 층을 두고, 콘텐츠를 하나씩 옮긴다.** WebGPU 전환 때와 같은 방식이다: 두 길이 콘텐츠 단위로 함께 있고, 마지막 콘텐츠가 옮겨지면 three 길을 지운다.

1. **`src/gpu/`(새):** 장치·캔버스, 자원 풀, 파이프라인 캐시(`createRenderPipelineAsync`), 프레임 그래프(패스·렌더 타깃), 그리기 목록. three를 모르고 DOM만 안다. 단위 시험은 GPU 없이 되는 부분(레이아웃 계산, 정렬, 캐시 키)만 한다.
2. **셰이더는 WGSL 텍스트**(`*.wgsl`)를 조각으로 조립한다 (T3). 변환 단계가 없고, 조립된 문자열이 캐시 키가 된다.
3. **지오메트리·수학·로더는 three 없이** 같은 모양(`positions/normals/uvs/indices` 배열)으로 만든다 (T5). 이 부분은 GPU와 무관해 단계 0 시험 결과와 상관없이 먼저 가도 된다.
4. **콘텐츠 이식은 렌더 경로부터.** 지금 `RenderLayer`가 `Object3D`를 갖는 틀을 `gpu`의 `DrawList`를 갖는 틀로 바꾸는 어댑터를 두어, 옮긴 콘텐츠와 안 옮긴 콘텐츠가 같은 틀에서 돈다.

## 단계

각 단계는 PR 하나(큰 것은 둘)이고 `npm test`·`npm run build`와 화면 비교(클라우드는 WebGL2 대체 불가이므로 WebGPU는 로컬 확인, 아래 "확인")를 통과한다.

| 단계 | 하는 일 | 끝났다는 기준 |
|---|---|---|
| 0 시험(spike) | 한 장면(box-stack의 PBR 상자·바닥)을 `gpu` 최소판(직접 WebGPU, WGSL 한 벌)으로 그려 three판과 견준다. 재는 것: 휴대폰 `loadTrace`(컴파일 JS 시간·파이프라인 시간), JS 번들 크기, 코드 줄 수 | 합격선(T1) 통과. 못 넘으면 여기서 접고 이유를 남긴다 |
| 1 `gpu` 코어 | 장치·자원 풀·파이프라인 캐시·프레임 그래프·그리기 목록, `loadTrace`·프로파일러(그리기 호출·삼각형·GPU 시간) 연결, 장치 손실 안내 | 시험 장면이 코어만으로 돈다. 프로파일러 수치가 three판과 같은 꼴로 나온다 |
| 2 수학·지오메트리·로더 | `lib/math` 확장(`Matrix4`·`Euler`·`Frustum`·광선), `lib/geometry/`에 빌더(Box·Cylinder·Sphere·Plane·Lathe·Tube·Extrude·Shape·RoundedBox·Torus·Ring·Circle·Capsule·Cone) 이식, `mergeGeometries`, 자체 GLTF 읽기(Sponza·캐릭터에 쓰는 만큼), 피킹 | 같은 입력에서 three판과 정점·인덱스가 같다는 시험 |
| 3 틀 어댑터 | `RenderLayer`가 `Object3D` 대신 `DrawList`를 갖는 틀 추가, `Graphics.webgpu`·`prepare(renderer)`를 `gpu` 핸들로 바꾸는 이행 어댑터, `Renderer`가 두 길을 한 프레임에 섞어 그리는 규칙(층 순서) | 옛 층과 새 층이 한 콘텐츠에서 섞여 돈다 |
| 4 공용 셰이더 WGSL | 툰·외곽선·PBR·환경·`wear`·그림자 깊이 비교·안개를 WGSL 조각으로. 튜닝 uniform은 레이아웃 생성기로 | 같은 입력의 픽셀이 TSL판과 허용 오차 안(T9) |
| 5 후처리 WGSL | 프레임 그래프 위의 패스: SSAO·DOF·빛줄기·블룸·`titleCard`·픽셀 액정 | 체인 모듈별 픽셀 비교 |
| 6 콘텐츠 이식 | 순서는 T7. 콘텐츠당 PR 하나(메인 페이지는 둘 이상). 옮길 때 그 콘텐츠의 TSL은 지운다 | 콘텐츠의 전후 화면·프로파일러 비교 |
| 7 도구 | 편집기 고르기, 추상화 보기(렌더러 둘), `lil-gui`, `RoomEnvironment` 대체 | `src/editor`·`src/layout`이 three 없이 돈다 |
| 8 끝내기 | `three` 의존성 제거, TSL 공용 셰이더 삭제, [rules.md](../rules.md)·문서 갱신, WebGL2 대체 정책(T2) 반영, 이 문서 지움 | `package.json`에 `three` 없음, 번들 비교 기록 |

단계 2는 1과 겹쳐 병렬로 가도 된다 (GPU와 무관). 단계 4·5는 이식 콘텐츠가 쓰는 만큼만 먼저 하고 나머지는 필요할 때 더한다.

## 이식 순서(T7 추천안)

가볍고 단순한 것부터 올라간다. 공용 셰이더를 필요한 만큼만 WGSL로 넓힌다.

1. **box-stack:** 상자·바닥·PBR 한 벌. 단계 0 시험과 같은 장면이라 첫 이식이 쉽다.
2. **train**, **giant-hand:** 툰·외곽선. PBR 불필요.
3. **sponza:** GLTF·PBR·직접 깊이 그림자·천. 로더와 그림자가 시험된다.
4. **spheres:** 인스턴싱·임포스터. 그리기 목록의 성능 시험.
5. **meadow:** 잔디·비·하늘 텔레비전·후처리.
6. **home:** 가장 크다(74파일, 후처리·거울·게임기 화면). 마지막. 점진 공개([plans/progressiveLoad.md](progressiveLoad.md))와 겹치므로 그 계획의 결과(1단/2단 나누기)를 먼저 받아 이식 때 구조를 잡는다.

## 결정

각 결정에 추천을 붙였다. 사용자가 고른다.

- **T1. 단계 0의 합격선.** 이 큰 일을 계속할지 가르는 숫자다. 후보: (a) 휴대폰에서 첫 장면 컴파일(JS+파이프라인)이 three판의 절반 이하이고 번들이 줄거나 비슷 (b) 시간 이득이 작아도 "의존성 제거" 자체를 목표로 계속. 추천: (a). 이득이 없는데 5만 줄 가까운 코드를 건드리는 것은 정당화가 안 된다. 합격선 미달이면 접고, 사용자가 (b)를 원하면 그때 다시 정한다.
- **T2. WebGL2 대체.** (a) 버린다: WebGPU 없는 브라우저는 안내만 (b) WGSL을 GLSL로 바꾸는 길을 둔다 (c) 한동안 three 길(그대로 WebGL2 대체)을 남기고 마지막에 정한다. 추천: (c)로 시작해 단계 8에서 (a). (b)는 변환기를 짜는 일이라 이 계획의 이득을 깎는다. 지금도 WebGL2 대체는 클라우드 화면 비교에만 쓰이고 사용자는 WebGPU로 본다. 단계 8 전에 접속 환경 정보가 필요하면 사용자에게 묻는다.
- **T3. 셰이더 쓰는 법.** (a) `*.wgsl` 텍스트 파일(`?raw` import)을 조각으로 `#include`처럼 조립하고, uniform·바인드 레이아웃은 텍스트 옆 TS 선언에서 만든다 (b) TS 안에서 템플릿 문자열로 조립 (c) 자체 작은 노드 DSL(TSL 대체). 추천: (a). 변환이 아예 없고 WGSL이 그대로 보이며 편집·캐시 키가 쉽다. (c)는 TSL을 다시 만드는 일이다. 튜닝 uniform(`lib/tuning`) 연결은 단계 4에서 레이아웃 생성기로 푼다.
- **T4. 씬 표현.** (a) 평평한 그리기 목록(항목 = 지오메트리·재질·변환 행렬·인스턴스)과 필요한 곳만 얇은 변환 계층(`Node`: 위치·회전·크기·자식) (b) `Object3D`와 같은 전체 씬 그래프. 추천: (a). 게임기 같은 계층이 깊은 모델은 `Node`를 쓰고, 나머지는 목록이 가볍다. 갱신(월드 행렬)은 바뀐 것만 계산한다.
- **T5. 지오메트리·로더를 어떻게.** (a) three의 빌더·로더 코드를 MIT 라이선스 표기와 함께 필요한 것만 이식해 `lib/geometry/`에 둔다 (b) 처음부터 새로 쓴다 (c) 의존성을 devDependency로 내리고 빌드 때 구워 JSON·바이너리로 둔다. 추천: (a). 같은 입력에서 같은 결과를 내야 화면이 안 바뀌고, 이식된 코드는 시험으로 three판과 비교할 수 있다. (c)는 모양이 코드로 정해지는 곳(핸드헬드 같은)이 많아 맞지 않고 리소스 규칙([rules.md](../rules.md) "리소스")과도 얽힌다.
- **T6. 후처리 구조.** (a) `gpu` 프레임 그래프에 패스를 등록하고 렌더 타깃을 풀에서 빌려 쓴다 (b) 지금 `NodeScreenPassChain` 모양을 그대로 WGSL로 옮긴다. 추천: (b)로 시작해 단계 5에서 모듈 인터페이스(`NodeScreenPass`)를 유지하고, 안은 프레임 그래프로 바꾼다. 콘텐츠의 `post.chain` 사용을 안 건드려 이식이 작아진다.
- **T7. 이식 순서.** 위 "이식 순서". 추천: 그대로. 메인 페이지는 `progressiveLoad` 결과 뒤.
- **T8. 파이프라인·WGSL 캐시.** (a) WGSL 조립 결과를 IndexedDB에 두지 않고 처음부터 조립 비용이 작게 한다 (b) 조립된 WGSL을 `lib/resourceCache`([lib/resourceCache.md](../lib/resourceCache.md))에 둔다. 추천: (a)로 시작한다. 조립이 문자열 이어 붙이기라 빠르다. 파이프라인 만들기는 `createRenderPipelineAsync`로 1단 것부터 순서대로 하고, 시간이 남으면 (b)를 단계 4 뒤에 잰다.
- **T9. 화면 같음의 기준.** (a) 같은 입력에서 픽셀이 허용 오차 안(오차는 단계마다 정해 문서에 둔다) (b) 눈으로 보고 같으면 된다. 추천: (a), 클라우드는 헤드리스 Chromium(SwiftShader) 렌더 타깃 읽기로, 반투명·톤 매핑처럼 실제 GPU가 다른 곳은 로컬에서 본다 ([engine/rendering.md](../engine/rendering.md) "함정·한계").
- **T10. 언제 three를 `package.json`에서 빼나.** (a) 모든 콘텐츠·도구가 옮겨진 단계 8에서 한 번에 (b) 콘텐츠가 다 옮겨지기 전에 `gpu`가 쓰는 곳만 three 없이 빌드되게 번들을 나눈다. 추천: (a). 공존 기간에 번들이 둘 다 싣는 것은 감수하되, 단계마다 번들 크기를 기록해 둔다.

## 위험

- **이득이 안 날 수 있다.** 컴파일 시간의 큰 몫이 GPU 프로세스의 WGSL 컴파일이면 JS 변환을 없애도 휴대폰 이득이 작다. 그래서 단계 0을 먼저 두고 T1로 가른다. 가장 큰 위험이다.
- **일이 크다.** 렌더 경로 약 1만 줄과 이식 대상 2.9만 줄을 모두 건드린다. 콘텐츠별 PR로 쪼개 어느 단계에서 멈춰도 main이 돈다. 두 길이 함께 있는 동안 번들·유지 비용이 는다.
- **three가 숨겨 둔 함정을 다시 만난다.** 그리기 하나에 꼭짓점 버퍼 8개 한도, 장치 손실, 텍스처 방향(canvas는 아래 원점·렌더 타깃은 위 원점), 깊이·그림자 행렬 좌표계, 톤 매핑 W2 같은 것은 직접 처리해야 하고 [engine/rendering.md](../engine/rendering.md)의 함정 목록이 출발점이다.
- **WebGPU 안 되는 환경이 떨어진다** (T2).
- **편집기·추상화 보기·`lil-gui`** 이전이 늦어지면 마지막에 병목이 된다 (단계 7).

## 확인

- 클라우드: 헤드리스 Chromium은 WebGPU 장치를 몇 초 뒤 잃는다. 단계 0~5의 픽셀 시험은 렌더 타깃 읽기(`readbackAsync`류)로 짧게 돌리고, 실화면·성능·휴대폰 수치는 로컬 세션과 `save trace`로 본다. 클라우드 PR에는 "로컬에서 화면·미리 보기 확인 필요"를 적는다.
- 성능은 공용 프로파일러(`?profile`, [lib/profiler.md](../lib/profiler.md))와 `loadTrace`로 같은 장면의 전후를 견준다.

## 다음

결정 T1~T10 검토 → 합격이면 단계 0(box-stack 시험 장면) PR.
