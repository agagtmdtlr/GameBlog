# 디퍼드 렌더링 시험 (lib/shading/deferred)

공용 PBR 재질을 G버퍼에 한 번 그리고 화면 크기 조명 패스 하나로 빛을 합치는 시험 경로다. 메인 페이지에서 주소에 `?deferred`를 붙일 때만 켜지고, 기본은 지금까지의 포워드 그리기다 (2026-12-13 사용자 요청: "디퍼드 시도는 해보자", 값이 하나뿐인 성분은 한 텍스처의 채널로 나눠 담기).

- **기준:** main `7e834b1` (2026-12-13, 내부 해상도 낮추기 병합 뒤)
- **규칙:** [rules.md](../rules.md)의 "구조"
- **함께 볼 문서:** [shading.md](shading.md)(공용 PBR), [screenPass.md](screenPass.md)(후처리 체인), [profiler.md](profiler.md)(재는 법)

## 쓰는 법

- 메인 페이지 주소에 `?deferred`(또는 `?deferred=1`)를 붙인다. `?deferred=0`·`off`·`false`는 끈다. 판정은 `screenPasses.ts`의 `deferredRequested`.
- 비교는 `/?profile`과 `/?profile&deferred`의 GPU 시간(모바일은 CPU 시간)을 같은 시점에서 본다. 후처리 몫을 빼고 보려면 둘 다 `&post=off`를 붙인다.
- WebGL2와 실수 색 버퍼 확장(`EXT_color_buffer_float` 또는 `_half_float`)이 없으면 콘솔에 `[deferred]` 경고를 남기고 포워드로 그린다.
- 코드: `new DeferredRenderer(빛 재질)` 뒤 프레임마다 `render(renderer, scene, camera, 출력 타깃)`. 메인 페이지는 `materials.ts`의 `deferredLighting()`을 빛 재질로 넘긴다.

## 패스

1. **G버퍼:** 디퍼드로 그릴 물체만 G버퍼 판 재질(`PBR_GBUFFER`)로 바꿔 끼워 MRT 4장과 깊이에 그린다. 판 재질은 원래 재질의 `uniforms` 객체를 그대로 함께 쓰므로 값이 바뀌어도 따라간다. 원래 재질이 다시 지어지면(`version`) 판도 다시 만든다.
2. **조명:** 화면을 덮는 삼각형 하나를 장면 카메라로 그린다(`PBR_LIGHTING_PASS`). G버퍼에서 위치(깊이와 역 뷰·투영 행렬)·법선·재질을 읽어 포워드와 같은 `pbr.frag` 빛 계산을 돌리고, G버퍼 깊이를 `gl_FragDepth`로 써서 출력 타깃의 깊이를 채운다. 빈 곳(깊이 1)은 버린다.
3. **포워드:** 남은 물체(반투명, 천, 내장 재질, 빛이 다른 PBR)를 같은 출력에 그린다. 깊이가 채워져 있어 앞뒤가 맞는다.

`pbr.frag` 하나가 세 판을 모두 낸다. 재질 계산(지도·표면 무늬·해진 느낌)과 빛 계산을 지역 변수로 나눠, `PBR_GBUFFER`면 재질 계산 뒤 G버퍼에 쓰고, `PBR_LIGHTING_PASS`면 재질 계산 대신 G버퍼를 읽는다.

## G버퍼 배치

`GBUFFER_LAYOUT`에 같은 내용이 있다. 값이 하나뿐인 성분은 한 텍스처의 채널로 나눠 담는다.

| 자리 | 형식 | 채널 |
|---|---|---|
| 0 `base` | RGBA8 | RGB 바탕색 (`sqrt(색 / 2)`, 0~2) |
| 1 `normal` | RG16F | 팔면체로 접은 월드 법선 |
| 2 `material` | RGBA8 | R 거칠기, G 금속성, B 환경 빛 세기(0~2), A 표시 비트(1 그림자, 2 창 빛 가림, 4 화면 빛) |
| 3 `emissive` | RGBA8 | 스스로 내는 빛 RGBM (0~8) |

인코딩 함수는 조각 `chunks/gbuffer.glsl`(`gbufferEncode*`·`gbufferDecode*`·`gbufferFlags`·`gbufferFlag`), 쓰기·읽기는 `deferred/gbufferWrite.glsl`·`gbufferRead.glsl`에 있다. 텍스처는 최근접 필터, 밉맵 없음.

## 디퍼드로 그릴 재질 (`deferrable`)

조명 패스는 빛 재질 하나의 빛 값만 쓰므로, 빛 값이 그와 같은 공용 PBR만 디퍼드로 그린다. 판정은 프레임마다 재질별로 한 번 한다.

- 보이고, 불투명(`transparent` 꺼짐, 불투명도 1), 보통 섞기, 깊이 읽기·쓰기와 색 쓰기가 켜져 있다.
- 천 광택(`sheen`)·비침(`translucency`)·하늘 가림(`occlusion`)이 없다.
- 바탕색 2 이하, 스스로 내는 빛 8 이하, 환경 빛 세기 2 이하 (G버퍼가 담는 범위).
- 빛 방향·색, 하늘·땅 색, 위 방향, 노출, 환경 맵 밉 수가 같고, 환경 빛을 쓰면 같은 환경 맵이다.
- 그림자·창 빛 가림·화면 빛은 각각 안 쓰거나 빛 재질과 같은 것을 쓴다.
- 재질 배열을 쓰는 물체는 포워드로 그린다.

`lastSplit`이 지난 프레임의 디퍼드·포워드 물체 수를 준다.

## 함정·한계

- 클라우드 세션에서 만들어 셰이더를 실제 브라우저에서 컴파일해 보지 않았다. 처음 켤 때 콘솔의 셰이더 오류를 먼저 본다.
- 디퍼드 물체는 MSAA를 받지 않는다(G버퍼가 한 표본). 가장자리 계단이 보일 수 있다.
- 물체를 나누려고 장면을 한 번 훑고, G버퍼와 포워드로 장면을 두 번 그린다. 물체가 많으면 CPU 시간이 는다. 모바일처럼 CPU가 병목이면 오히려 느려질 수 있다.
- 재질마다 G버퍼 판 프로그램을 새로 컴파일하므로 처음 켤 때 끊김이 있다.
- 빛 재질과 화면 빛 값을 따로 갱신하는 재질은 값이 어긋나는 순간 포워드로 그려진다(틀린 빛으로 그리지 않는다).

## 남은 일

- 로컬에서 `?profile`과 `?profile&deferred`를 재 비교하고, 득이 없으면 경로를 지울지 사용자와 정한다.
