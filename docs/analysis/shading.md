# 공용 셰이더 엔진 분석

게임·씬이 함께 쓰는 셰이더 스타일(툰, 외곽선, PBR)과 GLSL 조각을 모아 둔 `src/lib/shading/`의 구조, 쓰는 법, 새 스타일을 더하는 절차를 정리한 문서다.

- **규칙:** [rules/shading.md](../rules/shading.md)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/shared-shading` (2026-11-29, 커밋 `c44aa12` 위에서 만듦)
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline c44aa12..HEAD -- src/lib/shading
```

## 왜 만들었나

게임마다 셰이더를 따로 만들다 보니 같은 셰이더가 여러 벌 생겼다 (2026-11-29 사용자 요청으로 정리).

| 복사본 | 있던 곳 |
|---|---|
| 툰 음영(세 단계 + 밝은 가장자리) | 뱀, 타워 뱀 (글자 하나 다르지 않은 사본), 색칠 놀이 칠하기 셰이더 안 |
| 외곽선(뒷면 껍데기 밀기) | 뱀, 타워 뱀, 색칠 놀이 |
| ACES 톤 매핑·sRGB 변환 함수 | 엔진 툰·빌보드, 초원 잔디·땅·텔레비전·거인, 행성 비눗방울 (7벌) |

게임(`games/`)은 `engine/`을 가져올 수 없으므로 엔진 셰이더를 같이 쓸 수 없었다. 그래서 누구나 가져올 수 있는 `lib/`에 공용 셰이더 엔진을 두었다.

## 파일

| 파일 | 내용 |
|---|---|
| `index.ts` | 공개 창구. 스타일 목록 `SHADING_STYLES`(설명, 조각을 푼 정점·조각 셰이더 원문), 스타일마다 재질을 만드는 함수, `resolveShading`, uniform 입력 타입을 내보낸다 |
| `chunks.ts` | 공용 조각 목록 `SHADING_CHUNKS`와 `#include <shading/<이름>>` 줄을 푸는 `resolveShading` |
| `chunks/color.glsl` | `acesFilm`, `linearToSrgb`, `srgbToLinear` |
| `chunks/toon.glsl` | `toonShade(ndl, edges, levels)`(N·L을 경계 두 개에서 끊은 세 단계 밝기), `toonRim(n, view, ndl, edge, minLight)`(빛 쪽 가장자리 띠) |
| `chunks/pbr.glsl` | `pbrF0`, `pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight)`(주어진 둘레 빛으로 비추기, 2026-11-30), `pbrDirect(n, v, l, base, metallic, roughness, lightColor)`(Cook-Torrance 직사광), `pbrAmbient(n, v, up, base, metallic, roughness, sky, ground)`(반구 앰비언트, 반사는 반사 방향의 반구 색과 밝은 지평선 띠). 선형 RGB (2026-11-29, PBR 스타일에서 뽑아냄) |
| `chunks/surface.glsl` | 절차 재질: `surfacePattern(kind, p, n, axis, …)`이 나무·마루·종이·금속·회벽·천·돌 타일·잎·풀·유리·흙·나무껍질·결 있는 무광 플라스틱(13)·매끈한 플라스틱(14)의 무늬 밝기·요철·거칠기·금속성을 만들고, `surfaceBump`가 화면 미분으로 법선을 기울인다. `surfaceNoise`, `surfaceFbm`, `surfacePlane`. 재질 번호는 `surfaceKinds.ts`의 `SURFACE_KINDS`(`index.ts`가 다시 내보냄, 2026-11-29) |
| `chunks/instancing.glsl` | `shadingModelMatrix()`(인스턴싱이면 조각 행렬을 곱한 모델 행렬), `shadingInstanceColor(fallback)` (three.js `ShaderMaterial` 정점 셰이더 전용) |
| `uniforms.ts` | 재질 옵션의 값 타입. 배열은 복사하고, `Vector2`·`Vector3`는 그 객체를, `{ value }` 공유 uniform은 그대로 참조한다. 공유 uniform의 값은 `Vector2`·`Vector3`나 숫자 배열이어도 된다 (three.js가 배열을 vec2·vec3로 올린다). 그래서 튜닝 값 배열을 `{ value: 배열 }`로 넘기거나 `Tuning.uniform(페이지, 키)`를 넘기면 편집기에서 바꾼 값이 바로 보인다 |
| `styles/toon/` | 툰 스타일 (`createToonMaterial`, `TOON_DEFAULTS`) |
| `styles/outline/` | 외곽선 스타일 (`createOutlineMaterial`) |
| `styles/pbr/` | PBR 스타일 (`createPbrMaterial`, `PBR_DEFAULTS`, 재질 슬롯 `pbrLookSlot`) |
| `surfaceKinds.ts` | 표면 무늬 번호 `SURFACE_KINDS` (셰이더 원문 없이 읽도록 따로 둠, 2026-12-03) |
| `materialPresets.ts` | 공용 재질 프리셋 목록 (아래 "재질 프리셋", 2026-12-03) |
| `environment.ts` | PBR 환경 큐브 맵 만들기 (`createRoomEnvironment`, `createSceneEnvironment`, 2026-11-30) |
| `post/`, `chunks/screenPass.glsl` | 스크린 스페이스 후처리 체인과 모듈 (2026-12-02, [screenPass.md](screenPass.md)) |
| `shading.test.ts` | 조각 풀기, 모르는 조각 예외, 조각에 uniform 없음, 저장소의 GLSL이 공용 함수를 다시 정의하지 않음, 쓰는 조각이 모두 있음, 재질 번호마다 surface 무늬가 있음, 스타일 재질 uniform = 셰이더 선언, 공유 uniform 참조 |

## 재질 프리셋 (2026-12-03)

콘텐츠 편집기의 재질 슬롯이 고르는 공용 목록이다 ([tuningEditor.md](tuningEditor.md) 결정 C6, 쓰는 법은 [tuningEditor/editor.md](tuningEditor/editor.md)의 "재질 바꾸기"). three.js 없이 수만 둔다 (`materialPresets.ts`).

- **프리셋:** 스타일 + 보이는 이름 + 표면 무늬(`SURFACE_KINDS` 이름 또는 `null`) + 바탕색(선형 RGB) + 거칠기 + 금속성. 무늬를 고르면 무늬가 밝기·요철·거칠기·금속성을 정하고 바탕색이 곱해진다.
- **목록 (PBR 13):** `paper.matte`, `paper.glossy`, `plastic.matte`, `plastic.glossy`, `plastic.black`, `metal.brushed`, `metal.chrome`, `metal.gold`, `wood.light`, `wood.dark`, `fabric`, `stone`, `clay`. 툰 프리셋은 툰 재질 슬롯이 생길 때 더한다 (슬롯은 자기 스타일만 받는다: 스타일마다 정점 속성과 빛 환경이 다르다).
- **처음 재질 `original`:** 콘텐츠가 만든 그대로다. 슬롯의 기본값으로 두면 화면이 바뀌지 않는다.
- **함수:** `materialOptions(style)`(`original` + 그 스타일 이름), `materialLabel(id)`, `presetLook(id)`(`PbrLook` 또는 `original`·모르는 이름이면 `null`).
- **PBR 슬롯 `pbrLookSlot(...materials)`:** 만들 때 재질마다 `uBaseColor`·`uRoughness`·`uMetallic`·`uSurface` uniform 객체를 기억한다. `apply(look)`은 그 넷을 새 uniform 객체로 바꿔 끼우고, `apply(null)`은 기억한 객체로 되돌린다 (함께 쓰던 uniform·튜닝 연결이 다시 산다). 둘 다 `uniformsNeedUpdate`를 켜고 셰이더는 다시 짓지 않는다. 바탕 그림(`map`)은 그대로라 그림 위에 바탕색이 곱해진다.
- 새 프리셋은 목록에 한 줄 더하면 편집기에 바로 나온다. 이름은 저장 값이 되므로 바꾸지 않는다.

## 스타일

모두 three.js `ShaderMaterial`(`glslVersion: GLSL3`)이다. 행렬과 `position`, `normal`, `instanceMatrix`, `instanceColor`는 three.js가 선언하고, `InstancedMesh`면 조각마다의 행렬과 색을 쓴다.

| 스타일 | 모습 | 색공간 | 옵션 (기본값) |
|---|---|---|---|
| `toon` | N·L을 세 단계로 끊은 음영, 빛 쪽 가장자리 밝은 띠, 종이색으로 바래기, 흰빛 번쩍임 | sRGB 입력 그대로 출력 | `color`, `lightDir`(필수), `shadeEdges`(0.35, -0.15), `shadeLevels`(1, 0.86, 0.72), `rim`(0.35), `paper`(흰색), `fade`(0), `flash`(0), `side` |
| `outline` | 뒷면 껍데기를 화면에서 법선 쪽으로 `thickness` 픽셀 밀어낸 선 그림 테두리 | sRGB | `thickness`, `resolution`(그리기 버퍼 크기), `ink` (모두 필수) |
| `pbr` | 금속성·거칠기 Cook-Torrance(GGX, Smith-Schlick, Schlick 프레넬, 계산은 `pbr` 조각), 직사광 하나 + 하늘·땅 반구 앰비언트(반사는 반사 방향, 지평선 띠) | 선형 입력, ACES·sRGB 출력 | `baseColor`(0.8 회색), `metallic`(0), `roughness`(0.5), `emissive`(0), `lightDir`(필수), `lightColor`(1.6), `skyColor`, `groundColor`, `up`(+Y), `exposure`(1), `side`, `surface`(-1 무늬 없음, `SURFACE_KINDS` 번호면 `surface` 조각 무늬가 밝기·요철·거칠기·금속성을 정함), `metersPerUnit`(1, 월드 단위 1의 미터), `opacity`(1, 1보다 작으면 반투명·프레넬로 비스듬히 불투명, 미리 곱한 알파라 반사는 불투명도에 줄지 않음), `envMap`(환경 큐브 맵, 공유 uniform 가능), `envIntensity`(0, 0보다 크면 반구 앰비언트 대신 환경 맵), `envMaxLod`(8), `map`(없음, sRGB 바탕 그림을 메시 `uv`로 읽어 선형으로 풀어 바탕색에 곱함. 텍스처의 `repeat`·`offset`은 쓰지 않으니 uv를 직접 늘린다), `mapBump`(0, 미터. 바탕 그림 밝기의 제곱근을 요철 높이로 씀), `lightMask`(없음, `{ texture, matrix }`: 월드 자리를 `matrix`로 옮긴 xy(0~1)에서 그림의 빨강 값을 읽어 직사광에 곱함, 그림 밖은 가림), `normalMap`·`normalScale`(1), `metalRoughMap`, `alphaTest`(0), `shadow`(없음, `PbrShadow`), `occlusion`(없음, `PbrOcclusion`) (아래 "glTF 그림·그림자·하늘 가림") |

- 외곽선은 인스턴싱이 아니면 `normalMatrix`로 법선을 돌려, 늘인 상자도 테두리 방향이 맞다. 인스턴싱이면 `mat3(viewMatrix) * mat3(모델)`이다. 지오메트리는 꼭짓점을 합친 부드러운 법선을 가져야 모서리에서 끊기지 않는다 (`mergeVertices` 뒤 `computeVertexNormals`).
- 외곽선은 같은 지오메트리를 툰 메시와 함께 한 번 더 그린다. 뒷면만 그리므로(`BackSide`) 앞의 툰 메시가 가운데를 덮는다.
- PBR의 표면 무늬·반투명은 2026-11-30 게임기 재질(사용자 요청: 거친 케이스, 매끈한 버튼, 반투명 화면)을 위해 더했다. 무늬 자리는 물체 자체 좌표에 모델 배율을 곱한 값(월드 크기)에 `metersPerUnit`을 곱해 쓰고, 요철 높이(미터)는 `metersPerUnit`으로 나눠 월드 단위로 넘긴다. 기본값이면 화면이 예전과 같다.
- PBR 환경 반사(2026-11-30 사용자 요청, 게임기의 사실감 있는 반사광): `envIntensity`가 0보다 크면 둘레 빛을 환경 큐브 맵에서 읽는다. 반사는 반사 방향을 `sqrt(거칠기) × envMaxLod` 밉에서, 퍼지는 빛은 법선 방향을 `envMaxLod - 2` 밉에서 읽고, 둘 다 `pbr` 조각의 `pbrAmbientLit`(거칠기를 고려한 Schlick 프레넬로 나누기)으로 비춘다. `pbrAmbient`(반구 앰비언트)도 같은 함수로 나눠 계산은 예전과 같다. 맵은 `createRoomEnvironment(renderer)`(`environment.ts`)가 three.js `RoomEnvironment`(회색 스튜디오 방과 밝은 조명 판)를 `CubeCamera`로 256 큐브(반정밀 실수, 상자 필터 밉맵)에 한 번 그려 만든다. 직접 꾸민 장면은 `createSceneEnvironment(renderer, scene, size)`로 같은 큐브 맵을 만든다 (게임기의 해 질 녘 방). 밉맵이 상자 필터라 아주 거친 면의 반사는 실제 사전 필터보다 덜 고르다.
- PBR 빛 가림 그림(2026-11-30 사용자 요청, 창 틈새로만 드는 햇빛): `lightMask`를 주면 직사광 색에 그림의 빨강 값을 곱한다 (반투명 재질의 반사 빛도). 그림자 지도가 아니라 해 방향으로 곧게 비춘 무늬(라이트 쿠키)라 물체가 스스로 가리는 그림자는 따로(그림자 판 등) 만든다. 그림 자리는 `matrix`로 월드 자리를 옮긴 xy이고 0~1 밖은 가려진다.
- 반투명 반사 (2026-11-30 수정): 처음엔 보통 알파 섞기라 렌즈 반사까지 불투명도(0.16)가 곱해져 거의 보이지 않았다. 지금은 `opacity < 1`이면 `premultipliedAlpha`로 그리고, 셰이더가 몸체 색(직사광·둘레 빛을 받은 바탕색)만 알파를 곱하고 반사(바탕색 0, 금속성 0으로 구한 직사·둘레 반사)는 그대로 더한다. 그래서 투명한 판은 바탕색을 어둡게 두어야 뿌옇지 않다. `createRoomEnvironment(renderer, { size, rotation, extras })`: `rotation`은 방을 돌려 조명 자리를 옮기고, `extras`는 방에 더 놓을 물체(예: 반사띠 판)다.
- PBR 바탕 그림(2026-11-30 사용자 요청, 책상 나뭇결과 잡지 표지를 PBR로): `map`을 주면 `uHasMap`이 1이 되어 그림을 바탕색에 곱하고, `mapBump`가 0보다 크면 그림 밝기로 `surfaceBump`를 한 번 더 건다. `map`이 없으면 화면이 예전과 같다. `handheldView`의 정리(`dispose`)는 `uniforms.uMap` 텍스처도 버린다.
- PBR은 법선을 모델 행렬의 역전치로 돌려 늘인 물체도 맞다. 앰비언트의 위쪽(`up`)을 줄 수 있어 행성 위에서도 쓸 수 있다. 그림자는 받지 않는다.
- 여러 재질이 같은 값을 따라가야 하면 `{ value }` 객체 하나를 만들어 옵션에 넘긴다 (뱀의 `fade`, `flash`). 해상도는 `Vector2` 하나를 넘기고 화면 크기가 바뀔 때 그 객체를 고친다.

### glTF 그림·그림자·하늘 가림 (2026-12-05, Sponza)

glTF 모델을 공용 PBR로 그리려고 더했다. 모두 주지 않으면 화면이 예전과 같다.

- `normalMap`: 접선 공간 노멀 맵(선형). 접선 틀은 정점 속성 없이 위치·uv의 화면 미분으로 만들고(cotangent frame), glTF 그림의 초록을 뒤집는다. `normalScale`로 세기.
- `metalRoughMap`: glTF 금속성·거칠기 그림(초록 거칠기, 파랑 금속성)을 `roughness`·`metallic`에 곱한다.
- `alphaTest`: 바탕 그림 알파가 이보다 작으면 버린다 (alphaMode MASK).
- `shadow: { texture, matrix, bias?, normalBias?, texel }`: 비교 함수 단 `DepthTexture`(sampler2DShadow)를 `matrix`(월드 → 0~1)로 3 × 3 하드웨어 비교해 직사광을 가린다. 그림 밖은 가리지 않는다. 엔진 툰 셰이더의 그림자와 따로, 깊이 그림은 쓰는 쪽이 그린다.
- `occlusion: { texture, matrices, directions, views, bias?, strength? }`: 하늘 여러 방향(최대 `PBR_OCCLUSION_VIEWS` 16)에서 그린 깊이 그림을 한 텍스처의 칸에 모으고, 방향마다 보이는지를 N·방향 무게로 평균해 하늘이 보이는 몫을 구한다. 반구 앰비언트에서는 하늘 빛에 그 몫을, 땅 빛에 그 반을 곱하고, 환경 맵이면 둘 다에 곱한다.
- 배열 uniform(`uOcclusionMatrices[PBR_OCCLUSION_VIEWS]`)은 재질 `defines`로 길이를 넣는다. 테스트의 uniform 선언 검사가 배열도 센다.

## 조각 쓰기

셰이더 원문에 `#include <shading/<이름>>` 줄을 쓰고 원문을 `resolveShading`으로 풀어 재질에 넘긴다. 같은 조각은 한 번만 들어가고, 모르는 이름이면 예외가 난다. three.js 내장 `#include <common>` 같은 줄은 건드리지 않는다.

```ts
import { resolveShading } from '../../../lib/shading';
import paintFrag from '../shaders/paint.frag?raw';

const PAINT_FRAGMENT_SHADER = resolveShading(paintFrag);
```

- `RawShaderMaterial` 조각 셰이더는 `precision` 선언 뒤에 `#include`를 둔다 (정밀도 없이 함수를 정의하면 컴파일이 실패한다).
- 엔진 렌더러는 `Graphics.defineShader`로 받은 `ShaderSpec`의 원문을 재질을 만들 때 스스로 푼다 (`engine/render/renderer.ts`). 그래서 씬 셰이더도 `#include <shading/...>`만 쓰면 된다. `RenderLayer`로 직접 재질을 만드는 곳은 `resolveShading`을 부른다.
- 엔진 툰 셰이더 원문 `TOON_FRAGMENT_SHADER`(`engine/render/toonShader.ts`)는 이미 풀려 있다.

## 쓰는 곳 (2026-11-29)

| 곳 | 쓰는 것 |
|---|---|
| 뱀 (`games/snake/graphics/snakeView.ts`) | `toon`(바래기·번쩍임), `outline` |
| 타워 뱀 (`games/towerSnake/graphics/towerSnakeView.ts`) | `toon`, `outline`. 사거리 원(`shaders/ring.*`)은 게임 셰이더 |
| 색칠 놀이 (`games/coloring/graphics/houseView.ts`) | `outline`. 칠하기 셰이더(`shaders/paint.frag`)가 `color`, `pbr`, `surface` 조각 (2026-11-29, 툰에서 PBR로) |
| 엔진 툰·빌보드 (`engine/render/`) | `color` 조각 |
| 초원 잔디·땅·텔레비전·거인 (`content/meadow/`) | `color` 조각 |
| 행성 비눗방울 (`content/planet/`) | `color` 조각 |
| `pbr` 스타일 (glTF 그림·그림자·하늘 가림) | Sponza 씬 (`content/sponza/graphics/sponzaLayer.ts`, 2026-12-05) |
| `pbr` 스타일 | 메인 페이지 게임기 (`home/handheld/graphics/materials.ts`): 케이스·테두리 `plastic`, 버튼 `glossyPlastic`, 화면 렌즈 `glass` + `opacity` 0.16, 모두 해 질 녘 방 환경 맵(`envIntensity` 0.8, `createSceneEnvironment`)과 창 틈새 빛 가림 그림(`lightMask`, `windowLight.ts`, 책상·잡지도 같음). 나무 책상(`woodDesk.ts`)은 캔버스 결 그림 `map` + `mapBump`, 잡지(`deskMagazine.ts`) 표지는 표지 그림 `map`(광택 코팅, 거칠기 0.3), 옆면은 `paper` 무늬 (2026-11-30) |

체스는 three.js 그림자 맵을 받으려고 내장 `MeshToonMaterial`을 쓴다 ([rules/shading.md](../rules/shading.md)의 "공용에 두지 않은 것").

## 새 스타일 추가

1. `src/lib/shading/styles/<이름>/`에 `<이름>.vert`, `<이름>.frag`를 둔다. three.js `ShaderMaterial` 규약을 따르고(`#version` 없음, `out vec4 fragColor` 직접 선언), 공용 조각은 `#include <shading/...>`로 쓴다. 인스턴싱을 받으려면 `instancing` 조각을 쓴다.
2. 같은 폴더의 `<이름>Material.ts`에 조각을 푼 원문(`resolveShading`)과 `create<이름>Material(options)`를 둔다. 옵션 값은 `uniforms.ts`의 `Vec3Input`, `FloatInput` 같은 타입으로 받아 공유 uniform을 쓸 수 있게 한다. 색공간을 주석에 밝힌다.
3. `index.ts`의 `SHADING_STYLES`에 설명과 원문을 올리고 만드는 함수를 내보낸다.
4. `shading.test.ts`의 `materials`에 기본 옵션으로 만든 재질을 더한다. uniform과 셰이더 선언이 같은지 테스트가 검사한다.
5. 브라우저에서 그 스타일로 메시를 그려 `getError()`와 콘솔을 본다 (아래 확인 방법).
6. 이 문서의 "스타일"과 "쓰는 곳"을 고친다.

여러 스타일이 함께 쓸 계산은 `chunks/<이름>.glsl`에 함수로 두고 `chunks.ts`의 `SHADING_CHUNKS`에 올린다. uniform은 선언하지 않는다.

## 브라우저 확인 (2026-11-29, 개발 서버)

| 항목 | 결과 |
|---|---|
| 뱀, 타워 뱀, 색칠 놀이 | 옮기기 전과 같은 툰 음영·테두리, 콘솔 오류 없음 |
| 행성 씬 (툰, 하프톤, 빌보드, 비눗방울) | 같은 장면, `gl.getError()` 0 |
| 초원 씬 (잔디, 땅, 텔레비전, 비) | 같은 장면, `gl.getError()` 0 |
| PBR: 개발 콘솔에서 `import('/src/lib/shading/index.ts')`로 금속·비금속 구를 거칠기 다섯 단계로, 인스턴싱 구 하나 | 컴파일 오류 없음, 거칠기에 따라 하이라이트가 퍼지고 인스턴스 색이 들어감, `getError()` 0 |

확인하지 않은 것: 공용 PBR을 실제 게임·씬에 넣은 모습.

## 남은 일

- 엔진 툰 셰이더의 조명 계산(4단계 툰, 하프톤)도 조각으로 나누면 게임 툰과 하나로 합칠 수 있다. 그림자 맵과 `FRAME_UNIFORMS` 규약이 엮여 있어 이번에는 톤 매핑만 공용으로 옮겼다.
- 공용 툰이 three.js 그림자 맵을 받게 하면 체스도 공용 스타일로 옮길 수 있다.
