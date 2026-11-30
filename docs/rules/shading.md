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
- 엔진 툰 셰이더의 값은 엔진이 아니라 씬의 튜닝이 `Environment`와 재질(`Material`)로 넘긴다. 엔진은 튜닝을 모른다.
- 공용 스타일(`toon`, `outline`)의 옵션에는 튜닝 값을 공유 uniform으로 넘긴다 (`{ value: 튜닝 배열 }`, `Tuning.uniform(페이지, 키)`). 배열을 그대로 넘기면 복사되어 편집기에서 바꿔도 따라가지 않는다.
- 튜닝으로 옮긴 콘텐츠: 초원(`content/meadow/`), 행성(`content/planet/`), 뱀·타워 뱀·색칠 놀이·체스·어항(`games/`). 2048은 셰이더가 없다(DOM).

## 공용 셰이더 엔진 안

- `lib/shading/`은 `engine/`, `content/`, `games/`, `home/`을 가져오지 않는다. 누구나 가져올 수 있고, three.js를 가져와도 된다 (`src/layers.test.ts`).
- 조각(`chunks/`)은 함수만 담는다. uniform·속성·출력을 선언하지 않아서 `ShaderMaterial`과 `RawShaderMaterial` 어디에나 넣을 수 있다. `instancing` 조각만 three.js `ShaderMaterial`이 선언하는 `modelMatrix`, `instanceMatrix`, `instanceColor`를 읽는다.
- 스타일 재질의 uniform은 셰이더가 선언한 uniform과 같아야 한다. 테스트가 검사한다.
- 스타일마다 색공간을 밝힌다. 툰·외곽선은 sRGB 값을 그대로 받아 그대로 내고(게임 방식), PBR은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다(엔진 방식).
- 공용 스타일을 바꾸면 그 스타일을 쓰는 곳(분석 문서의 "쓰는 곳")을 모두 브라우저에서 본다.

## 공용에 두지 않은 것

- 엔진 툰 셰이더(`engine/render/shaders/toon.frag`)는 엔진 씬 렌더러의 조명 모델(그림자 맵, 하프톤 점, 달빛, 안개, 행성 땅 무늬)과 묶여 있어 엔진에 둔다. 톤 매핑·sRGB 변환은 공용 조각을 쓴다.
- 체스는 three.js 그림자 맵(`castShadow`, `receiveShadow`)을 받으려고 내장 `MeshToonMaterial`을 쓴다. 공용 툰 스타일은 three.js 그림자를 받지 않는다.

## 완료 조건

- `npm run test:only shared`(공용 셰이더를 바꿨으면, 쓰는 곳 폴더도 바꿨으면 `npm test`)와 `npm run build`가 통과한다.
- 바꾼 스타일을 쓰는 화면에서 WebGL과 콘솔 오류가 없다.
