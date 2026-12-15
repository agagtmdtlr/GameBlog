# 로딩·초기화 계측 (lib/profiler/loadTrace)

페이지를 열고 첫 화면이 걷힐 때까지의 단계별 시간과 메모리를 재는 `src/lib/profiler/loadTrace.ts`의 구조와 읽는 법. 프레임 단위 계측([profiler.md](../lib/profiler.md))은 첫 프레임 뒤부터라 로딩 병목을 못 본다.

- **기준:** main (2026-12-15), 사용자 요청 "로딩 초기화 병목이 심하니 단계별로 처리되는 시간과 메모리도 측정"
- **규칙:** [rules.md](../rules.md)의 "구조"
- **관련:** 프레임 계측은 [profiler.md](profiler.md), 렌더러 첫 로딩은 [engine/rendering.md](../engine/rendering.md) "렌더러 설정"

## 쓰는 법

- 단계 하나: `loadTrace.time('이름', () => 일)`. 동기·비동기 일 모두 재고, 던져도 단계는 적는다. 길게 이어지는 일은 `const end = loadTrace.begin('이름'); … end()`.
- 시각 표시: `loadTrace.mark('이름')`. 이름이 `ready`면 로딩이 끝난 것으로 보고 힙 표본을 멈춘다. 첫 로딩 막이 걷힐 때 `handheldPage.ts`가 한 번 찍는다.
- 렌더러 값: `createWebGPURenderer`가 `setProbe`로 지오메트리·텍스처·컴파일된 프로그램 수와 three.js가 세는 GPU 메모리(`gpuMB`)를 정하면 단계가 끝날 때마다 함께 적는다. `setInfo('backend', …)`는 트레이스 머리에 WebGPU인지 WebGL2 대체인지 적는다.
- 켜고 끄는 단추는 없다. 비용은 단계마다 `performance.now()`와 힙 읽기 두 번뿐이라 늘 켜 둔다.

## 무엇을 재나

| 이름 | 뜻 |
|---|---|
| `prefetch:*`, `three/webgpu 내려받기` | 메인 페이지 첫 로딩에 병렬로 받는 모듈 (`main.ts`) |
| `boot:modules`, `boot:loadContent`, `boot:App.create` | 실행 틀과 콘텐츠 모듈을 받아 앱을 만들기까지 |
| `renderer:init`, `renderer:chain-import`, `renderer:create` | 장치·컨텍스트 준비와 후처리 체인 |
| `content:create(id)` | 콘텐츠 `create` (메인 페이지는 `showHandheld`까지) |
| `home:view-import`, `home:pbr-import`, `home:pbr-modules` | 게임기 보기·재질 모듈 내려받기와 TSL 모듈 준비 |
| `home:create-view` | 3D 방 장면을 짓는 동기 구간 (모델·재질 만들기) |
| `home:compile` | 로딩 막 뒤에서 재질을 미리 컴파일(`warmUp`, 그리는 동안은 그리지 않음, 최대 90초만 기다림). 이 시간만큼 `home:draw-N`이 줄어야 효과가 있다 |
| `cache:hit/miss <id>`, `cache:init` | 코드로 만드는 그림의 저장본 읽기·다시 그리기 ([resourceCache.md](resourceCache.md)) |
| `home:draw-1`~`3` | 처음 세 번 그리기. 파이프라인(셰이더) 컴파일이 몰리는 자리 |
| `home:view-ready`, `app:start`, `ready` | 표시. `ready`는 로딩 막이 걷힌 때 |

## 읽는 곳

- **`?profile`의 LOAD 줄:** 머리에 `ready` 시각과 렌더러 경로(`WebGPU` 또는 `WebGL2 대체`, 휴대폰은 콘솔을 보기 어려워 화면에 둔다), 가장 오래 걸린 단계 12개를 시작 순서로 `시작→끝 (ms) heap ±MB`, 마지막 표시 때의 받은 바이트(`PerformanceResourceTiming`)·힙·지오메트리·텍스처 수.
- **`save trace` 파일:** 프레임 줄(`tid` 1)과 같은 시계로 `load N` 줄(단계, 겹치면 다른 줄), `network (resources)` 줄(자원마다 시작·길이·전송 KB), 표시(점), `jsHeapMB` 값 선(0.5초마다, 최대 90초). Perfetto에서 열어 프레임 정지가 어느 단계와 겹치는지 본다. 머리 `metadata.backend`가 렌더러 백엔드다.
- 힙은 Chromium의 `performance.memory`라 거칠다 ([profiler.md](profiler.md) "무엇을 재나"). 휴대폰(Android 10 Chrome)은 값이 거의 안 바뀌어 믿기 어렵다 (2026-12-15 트레이스는 내내 9.54MB). 그래서 단계마다 three.js가 센 GPU 메모리·프로그램·지오메트리·텍스처 수를 함께 본다.

## 한계

- 로딩 기록은 페이지 안 프레임 계측과 별개라 편집기·콘텐츠 틀(iframe) 안에서는 그 문서의 것을 본다.
- 파이프라인 컴파일이 GPU 프로세스에서 비동기로 돌면 `home:draw-N`보다 뒤 프레임 정지로 나타난다. 그 정지는 프레임 줄의 `hitch`로 겹쳐 본다.

## 알려진 병목 (2026-12-15 휴대폰 트레이스)

- 첫 장면 그리기(`home:draw-1`)가 약 31초였다: 노드 재질(TSL) 변환·컴파일을 재질마다 하며(노드 빌더 약 243번, 프로그램 89개), 휴대폰 CPU에서 건당 약 0.13초다. `compileAsync`는 총 시간을 못 줄인다 (그리는 동안 같이 돌면 효과 없음, 따로 돌려도 총합은 같다).
- 소품 전체 PBR 재질에 표면 무늬 코드(`switchableSurface`)를 넣던 것을 슬롯이 있는 소품(`pbrSlotted`)에만 넣어 컴파일 시간이 클라우드 기준 약 28% 줄었다. 더 줄이려면 구조가 같은 재질이 노드 빌더 결과를 나눠 쓰게 하거나(재질마다 색을 uniform으로) 재질 수를 줄인다.
