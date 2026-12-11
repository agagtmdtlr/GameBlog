# Sponza 씬 분석

그래픽스 데모로 널리 쓰이는 Crytek Sponza 아트리움을 PBR로 그리고 자유 카메라로 둘러보는 씬(`src/content/sponza/`, `?content=sponza`)이다 (2026-12-04 사용자 요청).

- **규칙:** [rules/world.md](../rules/world.md), [rules/shading.md](../rules/shading.md), [rules/assets.md](../rules/assets.md)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/sponza` (2026-12-05, 커밋 `1c39a9a` 위에서 만듦)

## 놀이

- 중력·충돌 없이 난다: 마우스로 보고 W·S로 바라보는 쪽(위아래 포함) 앞뒤, A·D로 옆, E·Q로 곧장 위·아래로 난다. Shift를 누르면 세 배(`FLY.boost`) 빠르다 (모듈 `lib/camera/flyCamera.ts`, 구체 들판과 같음, 2026-12-05). 빠르기 4m/초.
- 아트리움 한쪽 끝 아치 아래, 사람 눈높이에서 긴 쪽(+X)을 보고 시작한다 (`SPONZA_START`).

## 모델 (리소스)

| 이름 | 내용 |
|---|---|
| 원본 `sponza-source` | [Khronos glTF-Sample-Assets의 Sponza](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Sponza) glTF 폴더(그림 69장, 약 53MB)를 zip으로 묶은 것. 비공개 원본 버킷 |
| `sponza/model` | `npm run assets:build -- sponza/model`(`tools/sponza/pack_sponza.py`)이 만드는 GLB 하나(약 21MB): 그림을 긴 변 1024(금속성·거칠기 512)로 줄이고, 알파 쓰는 바탕 그림은 PNG, 나머지는 JPEG로. 접선 속성은 버린다 |

- 라이선스: Crytek(Frank Meinl) 제작, CRYENGINE Limited License Agreement 표기. 메인 페이지 Credits(`src/content/home/credits.ts`)에 있다.
- 모델 단위는 미터(노드 배율 0.008). 둘레 구 반지름 약 18.5, 가운데 (-0.5, 5.2, -0.3).

## 그리기

| 자리 | 내용 |
|---|---|
| `index.ts` | 씬 정의, 자유 카메라 값(`SPONZA_FLY`, `SPONZA_START`), 하늘 상자 다시 그리기 |
| `graphics/sponzaLayer.ts` | GLB를 불러 메시마다 glTF 재질을 공용 PBR 재질로 바꾸는 `RenderLayer` (바탕·노멀·금속성 거칠기 그림, 알파 자르기, 양면). `prepare`에서 햇빛 그림자(4096²)를 해 방향이 바뀔 때만, 하늘 가림 깊이 그림(512² × 16칸)을 처음 한 번 그린다 |
| `graphics/skyFaces.ts` | 지평선 → 꼭대기 그라데이션 하늘 상자 (`setSkybox`) |
| `tuning.ts`, `tuning.json` | `environment`(해 방향·색·세기, 하늘·되비친 둘레 빛, 하늘 색, 노출, 시야각), `material`(노멀 맵 세기, 하늘 가림 세기·밀기, 그림자 치우침·법선 밀기) |

- 빛: 직사광 하나 + 반구 앰비언트(하늘 빛·되비친 빛). 전역 조명 대신 **하늘 가림**(공용 PBR `occlusion`)으로 회랑 안·기둥 뒤의 하늘 빛을 줄인다: 하늘 16방향에서 직교로 그린 깊이 그림으로 픽셀마다 하늘이 보이는 몫을 법선 쪽 방향에 무게를 두어 구한다. 되비친 빛은 그 절반만 줄인다.
- 그림자·하늘 가림 깊이 그림은 알파 자르는 재질(잎·천 가장자리)을 잘라 그리고 양면으로 그린다.

개발 콘솔: `__content.sponza.stats`(메시 103, 삼각형 26만, 그림자 다시 그린 수), `__content.camera`.

## 함정

- 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 푼다. 그래서 GLTFLoader가 붙인 `SRGBColorSpace`를 `NoColorSpace`로 바꿔 올린다 (그대로 두면 두 번 풀려 어두워진다).
- 노멀 맵 접선은 화면 미분으로 만든다. glTF 그림의 초록을 뒤집는 것은 셰이더가 한다 (three.js GLTFLoader의 접선 없는 경우와 같다).
- 그림자·하늘 가림 렌더 타깃은 색을 쓰지 않지만 three.js `WebGLRenderer`가 색 첨부 없는 타깃을 만들지 못해(`count: 0`은 WebGPURenderer 전용, r187) 색 버퍼를 R8(픽셀당 1바이트)로 줄여 둔다. RGBA8이면 4096² + 2048²에 약 84MB, R8이면 약 21MB다 (2026-12-05).
- 그림자·하늘 가림은 모델이 움직이지 않는다고 보고 다시 그리지 않는다. 움직이는 물체를 더하면 그림자를 프레임마다 그려야 한다.
- 시작·일시 정지 안내 글은 엔진 공용 문구(행성 걷기)를 그대로 쓴다 (구체 들판과 같다).
- 미리 보기(`preview/sponza`)는 시작 자리 조금 앞(-10.2, 1.5, -0.4)에서 +X를 위로 0.16 보고 1024 × 768을 10:9로 잘라 찍었다.
- 성능은 숨긴 미리 보기 창에서만 재서 확인하지 못했다.
