# 프로파일러 (lib/profiler)

모든 화면 왼쪽 위의 프레임 수 표시와, 같은 공용 모듈이 재는 CPU 시간·GPU 시간·메모리·그리기 호출과 그 정점·폴리곤 수를 다룬다. 인스턴싱 호출은 인스턴스 수를 곱해 센다 (2026-12-11 사용자 요청). 측정은 이 모듈 하나가 하고 다른 곳은 그 값을 읽는다.

- **기준:** main `9997db2` (2026-12-11, 그리기 세기를 그리기 API 자리로 옮김)
- **규칙:** [rules.md](../rules.md)의 "컨셉"(화면 글의 예외), "구조"

## 쓰는 법

- **보는 사람:** 어느 주소에든 `?profile`을 붙이면(`/?profile`, `/?content=meadow&profile`) 프레임 수 밑에 줄 다섯이 더 뜬다. 이 브라우저가 `localStorage` 열쇠 `gameblog.profile`로 기억해 다른 콘텐츠와 메인 페이지가 연 콘텐츠 틀(iframe)에도 계속 뜬다. `?profile=0`(또는 `off`)으로 끈다. 기본은 꺼져 있어 배포 사이트 모습은 그대로다.
- **콘텐츠·디버그 보기:** 따로 재지 말고 `latestFrameStats()`(프레임 수)나 `latestProfile()`(`ProfileStats`)를 읽는다. 0.25초(`FRAME_WINDOW_SECONDS`)마다 바뀐다. GPU·메모리·그리기 호출·CPU 부담까지 필요하면 `profiler.enable()`을 한 번 부른다 (켜면 끄지 않는다). 예: 구체 들판 `debugPanel.ts`.
- **실행 틀:** `runtime/app.ts`가 렌더러를 만든 뒤 `profiler.attach(webgl)`(렌더러 없는 콘텐츠는 `null`)을 부르고, 프레임마다 `beginFrame` → (콘텐츠 갱신) → `beginGpu` → (그리기) → `endGpu` → `endFrame`을 부른다. 콘텐츠가 예외를 던져도 `finally`로 닫는다. 콘텐츠는 이것을 부르지 않는다.
- **표시:** `main.ts`가 `main()` 맨 앞에서 `showFrameCounter()`를 불러 메인 페이지·씬 모두에 붙인다.
- **콘텐츠 줄:** 콘텐츠는 `profiler.note(이름, 내용)`으로 자세한 표시 맨 아래에 줄 하나를 적을 수 있다(`null`이면 지운다). 값이 바뀔 때만 부른다. 예: 메인 페이지 묶음 수 `BATCH 23  mesh 206  saved 183` ([batching.md](batching.md)).

```
60 FPS  16.7 ms
CPU  3.2 ms (max 6.1)  19%  fair
GPU  5.1 ms (max 7.0)
MEM  JS 48 / 4096 MB  geo 120  tex 34
DRAW 85  inst 3 (12k)
GEOM vtx 3.6M  tri 1.2M
```

`DRAW`는 한 프레임의 그리기 호출 수와 그중 인스턴싱 호출 수(괄호는 그 인스턴스 합), `GEOM`은 보낸 정점(`vtx`)·삼각형(`tri`) 수로 인스턴스 수를 곱한 한 프레임 평균이다. 선(`line`)·점(`pt`)은 있을 때만 적는다. `n/a`는 이 브라우저·기기에서 잴 수 없음, `--`는 아직 결과 없음, GPU `lost`는 WebGL 컨텍스트를 잃은 동안이다.

## 무엇을 재나, 얼마나 믿을 수 있나

브라우저는 기기의 CPU 사용률·GPU 사용률·GPU 메모리를 웹 페이지에 주지 않는다. 그래서 "이 페이지가 한 일에 걸린 시간"과 브라우저가 주는 값만 잰다.

| 줄 | 값 | 어떻게 | 정확도 | 되는 브라우저 |
|---|---|---|---|---|
| 첫 줄 | FPS, 평균 프레임 시간 | 공용 rAF 고리의 시각 간격 (`FrameMeter`) | 정확 (화면 갱신 빠르기 그대로) | 모두 |
| CPU | 실행 틀 한 프레임의 평균·최대 ms | `performance.now()`로 `beginFrame`~`endFrame` (콘텐츠 갱신 + 그리기 명령 만들기) | 정확. 다만 우리 고리만이다: 레이아웃·합성, 이벤트 처리, 가비지 수집은 빠진다. 시각은 보통 0.1 ms 안팎으로 거칠다 | 모두 |
| CPU `%` | 간격 동안 그 일이 메인 스레드를 차지한 몫 | CPU ms 합 ÷ 간격 길이 | 추정. 기기 CPU 사용률이 아니다 | 모두 |
| CPU 단계 | `nominal`·`fair`·`serious`·`critical` | Compute Pressure API (`PressureObserver`, 1초마다) | 기기 전체의 거친 단계 | Chromium 데스크톱(125 이후)만. 없으면 줄에서 빠진다 |
| GPU | 한 프레임 그리기 명령을 GPU가 처리한 평균·최대 ms | WebGL2 `EXT_disjoint_timer_query_webgl2` (`beginGpu`~`endGpu`). 결과는 몇 프레임 늦게 온다 | 가장 믿을 만하다. 그리기 사이 메인 스레드를 기다린 틈이 들 수 있고 브라우저가 정밀도를 낮출 수 있다. 끊김(disjoint) 결과는 버린다 | Chromium 데스크톱 대개. Firefox·Safari·많은 모바일은 `n/a` |
| MEM `JS` | 자바스크립트 힙 쓰는 양 / 상한 (MB) | 비표준 `performance.memory` | 추정. 거칠게 묶고 늦게 바뀐다. GPU 메모리가 아니다 | Chromium만 |
| MEM `geo`·`tex` | GPU에 올린 지오메트리·텍스처 수 | three.js `renderer.info.memory` | 정확한 개수. 바이트가 아니다 | WebGL2 렌더러가 있는 콘텐츠 |
| DRAW | 한 프레임 그리기 호출 수, 그중 인스턴싱 호출과 그 인스턴스 수 | WebGL 그리기 함수를 감싸 센다 (`DrawCounter`, 아래 "그리기 세기") | 정확 | WebGL2 렌더러가 있는 콘텐츠 |
| GEOM | 한 프레임에 보낸 정점·삼각형(·선·점) 수 | 같은 자리에서 호출의 정점 수와 모드로 세고 인스턴스 수를 곱한다 | 보낸 수로는 정확. GPU가 화면 밖·뒷면을 버리기 전이고, 정점은 인덱스 수라 같은 정점을 다시 쓰면 실제로 셰이딩한 정점은 더 적을 수 있다 | WebGL2 렌더러가 있는 콘텐츠 |

정밀한 메모리 API(`performance.measureUserAgentSpecificMemory`)는 교차 출처 격리(COOP·COEP 헤더)가 필요한데 GitHub Pages는 그 헤더를 붙일 수 없어 쓰지 않는다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `meter.ts` | `FrameMeter`: 프레임 시각으로 0.25초마다 FPS·평균·최대를 낸다. 1초보다 긴 틈(탭을 가렸다 돌아옴)은 버린다. `formatFrameStats` |
| `profiler.ts` | `Profiler`: 실행 틀이 넣는 시간과 렌더러 세기를 모아 `collect(frame)`로 `ProfileStats`를 낸다. 시계·CPU 부담·힙 읽기를 생성자로 받는다(테스트가 가짜를 넣음). `ProfiledRenderer`는 `WebGLRenderer`에서 쓰는 것만 적은 모습이다 (three.js를 가져오지 않는다). `formatProfileLines` |
| `gpuTimer.ts` | `GpuTimer`: 시간 쿼리를 프레임마다 열고 닫는다. 기다리는 쿼리는 넷까지. 상태 `measuring`·`unsupported`·`lost`(되찾으면 확장을 다시 켬) |
| `drawCounter.ts` | `DrawCounter`: 컨텍스트의 그리기 함수와 `WEBGL_multi_draw`를 감싸 프레임마다 호출·인스턴스·정점·도형을 센다 (`DrawTotals`). `primitivesOf` |
| `workWindow.ts`, `memory.ts`, `pressure.ts` | 작업 ms 평균·최대·합, `performance.memory` 읽기, `PressureObserver` 보기 |
| `frameCounter.ts` | 페이지의 공용 `profiler`, `showFrameCounter`(`.frame-counter` 표시, 한 번만 붙음), `detailFlag`, `latestFrameStats`, `latestProfile` |
| `src/style.css` `.frame-counter` | 왼쪽 위(안전 영역 안), `z-index` 최상(로딩 화면·편집기 위), `pointer-events: none`, `white-space: pre` |

## 새 값을 더하는 절차

1. 브라우저 API를 읽는 작은 함수는 `lib/profiler/<값>.ts`에 두고, 전역을 인자로 받아(`scope`, `source`) 테스트가 있는 경우와 없는 경우를 넣게 한다.
2. `ProfileStats`에 필드를 더하고 `Profiler.collect`에서 채운다. 잴 수 없으면 `null`.
3. 보일 값이면 `formatProfileLines`에 더하고 위 "무엇을 재나, 얼마나 믿을 수 있나" 표에 정확도와 되는 브라우저를 적는다.

## 그리기 세기

three.js `renderer.info.render`는 정점을 세지 않고, 삼각형은 `TRIANGLES` 모드만 센다(띠·부채는 빠짐). 여러 개 그리기(`BatchedMesh`의 `WEBGL_multi_draw`)는 호출 하나로 센다. 그래서 `enable()` 뒤에는 `DrawCounter`가 three.js가 쓰는 WebGL 컨텍스트 객체의 그리기 함수를 감싸 그 자리에서 센다 (세고 나서 원래 함수를 그대로 부른다).

| 함수 | 정점 수 | 인스턴스 |
|---|---|---|
| `drawArrays(mode, first, count)` | `count` | 1 |
| `drawElements(mode, count, …)`, `drawRangeElements(mode, start, end, count, …)` | `count` (인덱스 수) | 1 |
| `drawArraysInstanced(…, count, instances)`, `drawElementsInstanced(…, instances)` | `count` × `instances` | `instances` (`InstancedMesh.count`, `InstancedBufferGeometry.instanceCount`) |
| `WEBGL_multi_draw`의 `multiDraw…WEBGL` | 그리기마다 `counts[i]` (× `instanceCounts[i]`) | 인스턴싱 판이면 그리기마다 |

- 도형 수는 모드로 정한다: `TRIANGLES` `count/3`, `TRIANGLE_STRIP`·`TRIANGLE_FAN` `count-2`, `LINES` `count/2`, `LINE_STRIP` `count-1`, `LINE_LOOP` `count`, `POINTS` `count`. 모두 인스턴스 수를 곱한다.
- 호출 수는 API 호출 수다. 여러 개 그리기 확장은 그리기가 여럿이어도 호출 하나로 센다.
- 확장은 three.js가 `getExtension('WEBGL_multi_draw')`로 처음 받을 때 감싼다 (`getExtension`도 감쌌다). 확장을 미리 켜지 않는다.
- 감싸기는 `?profile`(`profiler.enable()`)일 때만 붙는다. 기본 배포 화면에서는 그리기 함수가 그대로다.
- 실행 틀 프레임 밖(`beginFrame` 전) 그리기는 세지 않는다. 편집기 픽셀 고르기([objects.md](../tools/editor/objects.md) "픽셀 고르기")가 이벤트·편집기 고리에서 그리는 1픽셀 번호 그림도 여기에 들어 값에 섞이지 않는다.

## 함정·한계

- 프레임 수는 콘텐츠 그리기 고리와 따로 rAF를 돌려 화면 갱신 빠르기를 잰다 (콘텐츠가 그리기를 건너뛰어도 그대로). CPU·GPU 시간은 실행 틀 프레임에서 잰다.
- 페이지마다 프로파일러가 하나다. 메인 페이지가 연 콘텐츠는 콘텐츠 틀 안에서 `main.ts`가 다시 돌아 제 표시를 갖고, 그동안 메인 페이지 표시는 숨는다 (`.has-content-frame`).
- 기본 표시(한 줄)는 콘텐츠의 왼쪽 위 버튼과 겹치지 않는다. 자세한 표시는 그 버튼과 디버그 패널을 덮지만 누르기는 막지 않는다.
- 그리기 세기는 실행 틀 프레임 처음에 지우고 끝에 모은다. 한 프레임에 여러 번 그리는 콘텐츠(후처리 체인, 그림자 깊이 그림)도 프레임 전체를 센다. three.js `renderer.info`는 건드리지 않는다.
- GPU 시간 쿼리(TIME_ELAPSED)는 한 번에 하나만 열 수 있다. 콘텐츠나 다른 모듈이 같은 쿼리를 쓰면 안 된다. 필요하면 이 모듈의 `GpuTimer`를 같이 쓰도록 키운다.
- DOM 요소라 캔버스 `toDataURL`로 찍는 미리 보기 그림([content/home.md](../content/home.md) "미리 보기 최신화")에는 들지 않는다. 랜딩 에이전트의 사이트 스크린샷에는 첫 줄이 보인다.
- 작업 브랜치 개발 서버에서는 기억 열쇠에 브랜치 이름 공간이 붙는다 ([save.md](save.md) "저장소 이름 공간").
