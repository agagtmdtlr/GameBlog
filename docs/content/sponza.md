# Sponza

Crytek Sponza 아트리움을 공용 PBR로 그리고 자유 카메라로 둘러보는 씬 `sponza`(`src/content/sponza/`, `?content=sponza`)와 그 모델 리소스를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "공용 셰이더", "리소스"

## 놀이

- 중력·충돌 없이 난다: 마우스로 보고 W·S 바라보는 쪽 앞뒤, A·D 옆, E·Q 곧장 위·아래, Shift 세 배. 공용 `lib/camera/flyCamera.ts`에 씬 값 `SPONZA_FLY`(빠르기 4m/초)를 넘긴다 (구체 들판과 같은 조작).
- 아트리움 한쪽 끝 아치 아래 사람 눈높이에서 긴 쪽(+X)을 보고 시작한다 (`SPONZA_START`). 먼 면은 120m.

## 모델 (리소스)

| 이름 | 내용 |
|---|---|
| 원본 `sponza-source` | [Khronos glTF-Sample-Assets의 Sponza](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Sponza) glTF 폴더를 zip으로 묶은 것. 비공개 원본 버킷 |
| `sponza/model` | `npm run assets:build -- sponza/model`(`tools/sponza/pack_sponza.py`)이 만드는 GLB 하나: 그림을 긴 변 1024(금속성·거칠기 512)로 줄이고, 알파 자르는 바탕 그림은 PNG, 나머지는 JPEG. 접선(TANGENT)은 버린다 |

- 라이선스: Crytek(Frank Meinl) 제작, CRYENGINE Limited License Agreement. 메인 페이지 Credits(`src/content/home/credits.ts`)에 있다.
- 모델 단위는 미터(노드 배율 0.008). 둘레 구 반지름 약 18.5. 리소스 명령은 [assets.md](../tools/assets.md).

## 구조

| 자리 | 하는 일 |
|---|---|
| `index.ts` | 씬 정의, 자유 카메라 값, 엔진 환경(배경색만 엔진이 쓴다), 하늘 상자 다시 그리기 |
| `graphics/sponzaLayer.ts` | GLB를 불러 glTF 재질을 같은 그림·값의 공용 PBR 재질로 바꾸는 `RenderLayer` (바탕·노멀·금속성 거칠기, 알파 자르기, 양면). `prepare`에서 햇빛 그림자(4096²)를 해 방향이 바뀔 때만, 하늘 가림 깊이 그림(512² × 16칸)을 처음 한 번 그린다 |
| `graphics/skyFaces.ts` | 지평선 → 꼭대기 그러데이션 하늘 상자 (`setSkybox`) |
| `tuning.ts`, `tuning.json` | `environment`(해 방향·색·세기, 하늘·되비친 빛, 하늘 색, 노출, 시야각), `material`(노멀 맵 세기, 하늘 가림 세기·밀기, 그림자 치우침·법선 밀기) |

- **빛:** 직사광 하나 + 반구 앰비언트. 전역 조명 대신 **하늘 가림**(공용 PBR `occlusion`, [shading.md](../lib/shading.md))으로 회랑 안·기둥 뒤의 하늘 빛을 줄인다: 하늘 16방향에서 직교로 그린 깊이 그림으로 픽셀마다 하늘이 보이는 몫을 구한다. 되비친 빛은 그 절반만 줄인다.
- 그림자·하늘 가림 깊이 그림은 알파 자르는 재질(잎·천 가장자리)을 잘라 양면으로 그린다.

개발 콘솔: `__content.sponza.stats`(메시 수, 삼각형 수, 그림자 다시 그린 수), `__content.camera`.

## 함정

- 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 푼다. GLTFLoader가 붙인 `SRGBColorSpace`를 `NoColorSpace`로 바꿔야 두 번 풀려 어두워지지 않는다.
- 노멀 맵 접선은 화면 미분으로 만들고 glTF 그림의 초록 뒤집기는 셰이더가 한다.
- three.js `WebGLRenderer`는 색 첨부 없는 렌더 타깃을 만들지 못한다(`count: 0`은 WebGPURenderer 전용, r187). 그래서 깊이 그림 타깃의 색 버퍼를 R8로 줄여 RGBA8의 1/4만 쓴다.
- 그림자·하늘 가림은 모델이 움직이지 않는다고 보고 다시 그리지 않는다. 움직이는 물체를 더하면 그림자를 프레임마다 그려야 한다.
- 시작·멈춤 안내 글은 엔진 공용 문구를 그대로 쓴다.
- **미리 보기:** 시작 자리 조금 앞 `(-10.2, 1.5, -0.4)`에서 +X를 위로 0.16 보고 1024 × 768 화면에서 찍었다.

## 한계

- 성능(특히 내장 그래픽)은 재지 않았다.
