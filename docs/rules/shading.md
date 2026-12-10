# 공용 셰이더 규칙

셰이더나 재질을 새로 만들거나 고칠 때 지키는 규칙이다.

- **적용 분석:** [analysis/shading.md](../analysis/shading.md)
- **관련 규칙:** [threejs.md](threejs.md)(렌더러와 셰이더 규약), [world.md](world.md)(계층)
- **색인:** [docs/README.md](../README.md)

## 공용 셰이더 엔진 먼저

- 툰, PBR, 외곽선처럼 여러 곳에 쓸 수 있는 셰이더는 게임·씬마다 따로 만들지 않고 공용 셰이더 엔진(`src/lib/shading/`)에 두고 먼저 쓴다. 공용에 없는 새 스타일이 필요할 때만 공용에 더한다 (2026-11-29 사용자 요청).
- 게임·씬에서 메시를 칠할 때는 먼저 공용 스타일(`createToonMaterial`, `createOutlineMaterial`, `createPbrMaterial`)로 되는지 본다. uniform 옵션(음영 경계·단계, 가장자리 띠, 빛 색 등)으로 맞출 수 있으면 셰이더를 새로 쓰지 않는다.
- 공용 스타일로 안 되는 모양이 여러 곳에 쓰일 만하면 `lib/shading/styles/<이름>/`에 새 스타일로 더한다. 절차는 [analysis/shading.md](../analysis/shading.md)의 "새 스타일 추가"에 있다.
- 한 곳에만 맞는 효과(물감 번짐, 잔디, 비, 사거리 원 같은)는 그 게임·씬의 `shaders/`에 둔다. 이때도 공용 조각에 있는 계산(톤 매핑·sRGB 변환, 툰 단계, 인스턴싱 행렬)은 `#include <shading/<조각>>`으로 가져다 쓰고 다시 정의하지 않는다. `src/lib/shading/shading.test.ts`가 저장소의 모든 GLSL 파일을 검사한다.
- 공용 셰이더를 다른 게임·씬 폴더로 복사하지 않는다. 고칠 것이 있으면 공용 스타일에 옵션을 더한다.

## 조절 값은 튜닝으로

- 콘텐츠 셰이더의 보이는 값(색, 세기, 거리, 크기)은 GLSL `const`나 층 코드의 상수로 두지 않고 그 콘텐츠의 튜닝 스키마(`tuning.ts`의 `defineTuning`, 값은 `tuning.json`)에 셰이더 한 장으로 밝혀 uniform으로 넘긴다. 편집기(개발 서버 `&edit`)에서 바꿀 수 있게 하기 위해서다. 게임 규칙 수치(속도, 점수, 판 크기)는 넣지 않는다. 계획은 [analysis/tuningEditor.md](../analysis/tuningEditor.md).
- 층은 `update()`에서 튜닝 값을 uniform으로 매 프레임 옮긴다. 정점 속성이나 지오메트리에 구운 값은 값이 바뀌었을 때만 다시 만들고, 그럴 수 없는 값은 `apply: 'reload'`로 밝힌다.
- 튜닝으로 옮겨도 기본값이 옛 상수와 같으면 화면은 그대로다. 이때는 `updated`와 미리 보기를 고치지 않는다.
- 오브젝트의 재질을 편집기에서 바꾸게 하려면 재질을 새로 만들지 말고 공용 PBR 재질 슬롯(`pbrLookSlot`)과 튜닝 `material` 값(공용 프리셋 목록 `materialPresets.ts`, 기본 `original`)을 쓴다 (2026-12-03, [analysis/tuningEditor.md](../analysis/tuningEditor.md) 결정 C6). 같은 스타일 안에서만 바꾼다.
- 빛·하늘·안개 값은 엔진이 아니라 씬의 튜닝이 `Environment`로 넘긴다. 엔진은 튜닝을 모른다.
- 공용 스타일(`toon`, `outline`)의 옵션에는 튜닝 값을 공유 uniform으로 넘긴다 (`{ value: 튜닝 배열 }`, `Tuning.uniform(페이지, 키)`). 배열을 그대로 넘기면 복사되어 편집기에서 바꿔도 따라가지 않는다.
- 튜닝으로 옮긴 콘텐츠: 초원(`content/meadow/`), 구체 들판·홀로그램(`content/spheres/`), Sponza(`content/sponza/`), 메인 페이지의 스크린 패스(`home/handheld/`, 2026-12-02). 지운 콘텐츠(행성, 미니 게임)는 [analysis/removedContents.md](../analysis/removedContents.md)에 있다.

## 후처리는 체인 모듈로

- 화면 전체 후처리(흐림, 빛줄기, 렌즈, 필름 룩, 색 보정 같은)는 콘텐츠마다 렌더 타깃과 셰이더를 따로 만들지 않고 스크린 패스 모듈(`lib/shading/post/passes/<이름>/`)로 만들어 `ScreenPassChain`에 늘어놓는다 (2026-12-02 사용자 요청). 엔진 씬은 `Graphics.setScreenPasses`, 엔진 밖은 체인을 직접 쓴다. 구조와 새 모듈 절차는 [analysis/screenPass.md](../analysis/screenPass.md)에 있다.
- 체인의 순서와 들어가는 모듈은 코드에 고정하지 않고 콘텐츠 튜닝의 `post.chain`(목록 값, `passChainParam`)에 둔다. 편집기에서 바꾸고 저장한다 (2026-12-03, [analysis/tuningEditor.md](../analysis/tuningEditor.md) 결정 C3).
- 모듈은 성질(`needsDepth`, `warps`, `needsMipmaps`, `needsHdr`)을 정직하게 밝힌다. 모듈 목록(`passes/modules.ts`의 `PASS_MODULES`)에도 같은 성질을 적는다 (테스트가 둘이 같은지 본다). 체인이 이 값으로 순서를 검사하고(휜 뒤에 깊이 읽기 금지, display는 맨 뒤) 깊이·밉맵을 붙인다.
- linear 모듈은 선형 RGB로 계산하고 입출력은 `screenRead`·`screenWrite`로만 한다. sRGB 변환을 모듈이 직접 하지 않는다. 알파는 가운데 픽셀 것을 그대로 낸다.
- 모듈의 보이는 값은 모듈 폴더의 `params.ts` 조각으로 두고, 쓰는 콘텐츠의 튜닝에 페이지로 넣는다. 한 콘텐츠에만 맞는 값(초점 구간 몫 같은)은 그 콘텐츠 페이지에 더한다.
- 체인 본체(`chain.ts`, `screenPass.ts`, `fullscreen.ts`, `screenPass` 조각)를 고치면 `npm test`(전부)를 돌리고 체인을 쓰는 콘텐츠(초원, 메인 페이지)를 브라우저에서 본다.

## 공용 셰이더 엔진 안

- `lib/shading/`은 `runtime/`, `content/`, `home/`을 가져오지 않는다. 누구나 가져올 수 있고, three.js를 가져와도 된다 (`src/layers.test.ts`).
- 조각(`chunks/`)은 함수만 담는다. uniform·속성·출력을 선언하지 않아서 `ShaderMaterial`과 `RawShaderMaterial` 어디에나 넣을 수 있다. `instancing` 조각만 three.js `ShaderMaterial`이 선언하는 `modelMatrix`, `instanceMatrix`, `instanceColor`를 읽는다.
- 스타일 재질의 uniform은 셰이더가 선언한 uniform과 같아야 한다. 테스트가 검사한다.
- 스타일마다 색공간을 밝힌다. 툰·외곽선은 sRGB 값을 그대로 받아 그대로 내고(게임 방식), PBR은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다(엔진 방식).
- 공용 스타일을 바꾸면 그 스타일을 쓰는 곳(분석 문서의 "쓰는 곳")을 모두 브라우저에서 본다.

## 공용에 두지 않은 것

- 엔진 툰 셰이더(`engine/render/shaders/toon.frag`)는 엔진 그리기 경로와 묶여 있어 공용으로 옮기지 않았고, 2026-12-10에 그 경로와 함께 지웠다 ([analysis/architecture.md](../analysis/architecture.md) "지운 엔진 그리기 경로").
- 체스는 three.js 그림자 맵(`castShadow`, `receiveShadow`)을 받으려고 내장 `MeshToonMaterial`을 쓴다. 공용 툰 스타일은 three.js 그림자를 받지 않는다.

## 완료 조건

- `npm run test:only shared`(공용 셰이더를 바꿨으면, 쓰는 곳 폴더도 바꿨으면 `npm test`)와 `npm run build`가 통과한다.
- 바꾼 스타일을 쓰는 화면에서 WebGL과 콘솔 오류가 없다.
