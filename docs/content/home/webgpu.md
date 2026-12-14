# 메인 씬 WebGPU 실험

메인 페이지 책상 장면을 WebGPU 렌더러로 그려 보는 실험 경로다. 주소에 `?webgpu`를 붙일 때만 켜지고, 기본은 WebGL 그대로다 (2026-12-14 사용자 요청: "메인 씬만 우선 실험적으로 webgpu를 도입하자").

- **기준:** main `e7b32ab` (2026-12-14)
- **규칙:** [rules.md](../../rules.md)의 "three.js"
- **함께 볼 문서:** [home.md](../home.md), [engine/rendering.md](../../engine/rendering.md), [lib/batching.md](../../lib/batching.md)

## 쓰는 법

- 메인 페이지 주소에 `?webgpu`(또는 `?webgpu=1`)를 붙인다. `0`·`off`·`false`는 끈다. 판정은 `webgpuMirror.ts`의 `webgpuRequested`.
- 콘솔에 `메인 씬 실험 렌더러: WebGPU`가 찍히면 WebGPU로, `WebGL2 대체`면 브라우저에 WebGPU가 없어 three.js가 WebGL2로 대신 그린 것이다.
- 비교: 그리기 호출은 `webgpuMirror`의 `drawCalls`. 프로파일러(`?profile`)의 GPU 시간은 WebGL 타이머라 이 경로를 재지 못한다.

## 구조 (`webgpuMirror.ts`)

- WebGL 장면을 그대로 두고, 프레임마다 보이는 메시를 거울 장면으로 옮겨 `three/webgpu`의 `WebGPURenderer`로 그린다. 지오메트리는 같은 객체를 함께 쓰고, 월드 행렬을 복사한다.
- 렌더러는 동적 가져오기로 `?webgpu`일 때만 받는다. 준비되면 WebGL 캔버스를 비우고 그 위에 WebGPU 캔버스(`.handheld-canvas-webgpu`)를 겹친다. 누르기는 아래 WebGL 캔버스가 그대로 받는다.
- 이 동안 `handheldView.ts`는 햇빛 그림자, 모니터 화면, 로파이 화면, 후처리 체인을 그리지 않는다. 묶음(`?batch=off`가 아니면)은 그대로 돌고 거울도 묶음 메시를 그린다.

## 재질과 빛 (1단계)

- **공용 PBR:** `MeshStandardNodeMaterial`로 옮기고 바탕색·거칠기·금속성·스스로 내는 빛·투명도·바탕 그림을 프레임마다 맞춘다. 바탕 그림은 sRGB로 적은 복사본을 쓴다 (공용 PBR은 셰이더에서 sRGB를 푼다).
- **three.js 내장 재질:** 그대로 넘기면 렌더러가 노드 재질로 바꾼다.
- **다른 셰이더 재질:** 하늘, 창밖, 모니터 화면, 외곽선, 커튼 같은 GLSL 재질은 그리지 않는다. 먼지 점과 인스턴스 메시(잎 등)도 아직 옮기지 않는다.
- **빛:** 공용 PBR uniform에서 읽는다. 햇빛 방향·색은 `DirectionalLight`, 하늘·땅 색은 `HemisphereLight`, 모니터·천장 등은 `PointLight`다. 공용 PBR은 빛 색 1이 바탕색 그대로 보이는 눈금이라 세기에 PI를 곱했다. 근사라 밝기가 WebGL과 다르다.
- **톤 매핑:** 튜닝 `toneMapping`의 방식과 노출로 렌더러 톤 매핑을 켠다. 규칙의 "렌더러 톤 매핑을 켜지 않는다"는 WebGL 공용 셰이더 경로의 규칙이고, 노드 재질은 렌더러 톤 매핑을 따르므로 이 실험만 예외다. 채도는 아직 없다.

## 없는 것과 다음 단계

- 햇빛 그림자, 창빛 가림(`uLightMask`), 하늘 가림, 환경 반사(WebGL에서 만든 큐브 맵은 다른 렌더러에서 못 쓴다), 표면 무늬·해진 느낌, 후처리와 제목 카드가 없다.
- 다음 단계 후보: 그림자(`DirectionalLight.castShadow`), 환경 맵을 WebGPU 쪽에서 다시 굽기, 표면 무늬를 TSL로 옮기기, 후처리를 노드 후처리로 옮기기.
- 브라우저에서 확인하지 않은 채 들어갔다 (클라우드 세션). 처음 켤 때 콘솔 경고와 화면을 함께 본다.


## 재질 길 고르기 (단계 8a)

소품 파일은 `createPbrMaterial`을 직접 부르지 않고 `handheld/graphics/pbr.ts`의 `pbr()`을 부른다 (슬롯은 `pbrLook()`). 백엔드는 `usePbrBackend`로 정하고 기본은 `'webgl'`(GLSL판)이다. `'webgpu'`면 TSL판 `createPbrNodeMaterial`을 만든다 (`switchableSurface`: 슬롯이 표면 무늬를 켤 수 있게). 이 실험(거울)은 아직 이 길을 쓰지 않는다: 메인 페이지 전체를 WebGPU로 여는 것은 8c, 거울 삭제는 8e다 ([plans/webgpu.md](../../plans/webgpu.md) 단계 8).
