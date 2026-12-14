# 스크린 패스 체인 (lib/shading/post)

화면 후처리를 모듈(`ScreenPass`)로 나눠 콘텐츠가 순서대로 늘어놓는 `src/lib/shading/post/`의 구조, 쓰는 법, 새 모듈을 더하는 절차를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **결정:** 맨 아래 "결정" (P). 체인 순서 편집은 결정 C3·C7 ([tools/editor.md](../tools/editor.md))
- **관련:** 엔진이 체인을 돌리는 자리는 [engine/rendering.md](../engine/rendering.md), 공용 셰이더는 [shading.md](shading.md)

## 한눈에

```
메인 패스 ─▶ 메인 타깃 (MSAA 4, sRGB 값, 필요하면 깊이 텍스처)
          ─▶ [입구 변환: 첫 모듈이 밉맵을 읽을 때만]
          ─▶ linear 모듈 1 ─▶ 사이 타깃 (Half-float, 선형) ─▶ … ─▶ 마지막 linear 모듈 ─▶ 캔버스 (sRGB)
          ─▶ display 모듈들 (캔버스 위에 혼합)
```

- 엔진 씬은 `Graphics.setScreenPasses([...])`로 넘기고 렌더러가 체인을 돌린다. 엔진 밖(메인 페이지)은 체인을 직접 쓴다.
- 순서와 들어가는 모듈은 콘텐츠 튜닝의 목록 값 `post.chain`이 정한다. 편집기에서 바꾸고 저장한다.

```ts
writeSrgbToTargets(scene); // 장면을 다 꾸민 뒤
const chain = new ScreenPassChain([dof, lightShafts]);
// 매 프레임
renderer.setRenderTarget(chain.begin(renderer)); // 켜진 linear 모듈이 없으면 null(캔버스)
renderer.render(scene, camera);
chain.end(renderer, camera);
```

## 파일

| 자리 | 하는 일 |
|---|---|
| `post/screenPass.ts` | 타입, 순서 검사 `validatePassOrder`, GPU 없이 차례를 정하는 `planChain` |
| `post/chain.ts` | `ScreenPassChain`(메인 타깃, 사이 타깃 두 자리 × 밉맵 여부, 입구 변환, 덧입히기), 시험용 `createCopyPass` |
| `post/fullscreen.ts` | 모듈 재질 `createPassMaterial(kind, fragment, uniforms)`, `bindPassIO`, `FullscreenQuad`, `PASS_PRECISION`, `PASS_UNIFORMS` |
| `post/srgbTarget.ts` | `writeSrgbToTargets(root)`, `writeSrgbToTarget(material)`: three.js 내장 재질이 렌더 타깃에도 sRGB 값을 쓰게 고친다 |
| `post/passList.ts` | `ScreenPassList`(이름 목록 → 모듈 배열), `standalonePassFactories`(튜닝 값만으로 만드는 모듈) |
| `post/passes/modules.ts` | 모듈 목록 `PASS_MODULES`(이름표, 성질, 튜닝 조각, 셰이더 파일, `standalone`), `passOrderProblem`, `passChainParam`. GPU 없음 |
| `post/passes/<이름>/` | 모듈 하나: `params.ts`(튜닝 조각, three.js 없음), `<이름>.frag`, `index.ts`(`create<이름>`) |
| `post/passes/random.ts`, `chunks/screenPass.glsl` | 고정 시드 난수 `createPassRandom`, 모듈 입출력 `screenRead`·`screenReadLod`·`screenWrite` |
| `post/post.test.ts` | 순서, 차례, 재질 머리말·혼합, sRGB 고침, 렌즈 계산, 모듈 성질, 순서 값, 목록 |

## 체인 규칙

- **색:** 엔진·콘텐츠 셰이더는 화면 출력값(sRGB)을 쓰므로 메인 타깃에도 sRGB 값이 담긴다. 내장 재질은 `writeSrgbToTargets`로 고친다 (부른 뒤에 더한 재질은 안 고쳐진다). linear 모듈은 늘 선형으로 계산하고 변환은 체인이 `uInputSrgb`·`uOutputSrgb`로 정한다.
- **HDR 대체:** Half-float 타깃을 못 만드는 기기는 사이 타깃이 8비트 sRGB이고 `needsHdr` 모듈은 빠진다.
- **display:** 출구 뒤에 캔버스 위에 미리 곱한 덮기(`One`, `OneMinusSrcAlpha`)로 혼합만 한다. 값은 sRGB 기준이고 캔버스 알파는 지킨다.
- **켜진 linear 모듈이 없으면** `begin`이 `null`을 돌려 메인 패스를 캔버스에 바로 그린다. display 모듈은 그래도 그린다.
- **순서 (`validatePassOrder`, 켜짐과 상관없이 전체 목록):** 깊이를 읽는 모듈(`needsDepth`)은 화면을 휘는 모듈(`warps`) 뒤에 올 수 없다. display는 맨 뒤에만 오고 `needsDepth`·`needsMipmaps`·`warps`를 가질 수 없다. 같은 이름을 두 번 넣을 수 없다. 어기면 예외다. 성질(`PassTraits`)만 있으면 만든 모듈이 아니어도 검사한다.
- **내부 해상도 (`renderScale`, 2026-12-14 사용자 요청: GPU 줄이기):** 1보다 작으면(0.25~1, `scaledSize`) 메인 타깃을 그리기 버퍼 × 배율로 만들고, 마지막 `needsDepth` 모듈까지(`scaledStepCount`) 그 크기로 돌린다. 그 모듈들의 `ctx.size`는 작은 크기다. 이어 키우기 단계가 쌍선형으로 그리기 버퍼 크기로 키우며 상하좌우 이웃과 견줘 `upscaleSharpness`만큼 선명하게 하고(이웃 최솟값~최댓값으로 잘라 테 없음), 뒤 모듈과 display는 그리기 버퍼 크기로 돈다. 켜진 linear 모듈이 없으면 배율이 들지 않는다. 메인 패스에 그리는 것 중 픽셀 크기를 쓰는 것(점 크기 등)은 콘텐츠가 작은 크기에 맞춘다. 기본 1이라 엔진은 그대로다.
- **알파:** linear 모듈은 가운데 픽셀의 알파를 그대로 낸다 (캔버스 알파로 뚫은 구멍을 지킨다).
- **소유:** 체인은 모듈을 빌려 쓰기만 한다. `ScreenPassChain.dispose`는 자기 타깃과 입구 변환 재질만 지운다. 엔진 `setScreenPasses`로 넘긴 모듈은 엔진이 맡는다 (목록에서 빠질 때와 콘텐츠를 바꿀 때 지운다).

## 인터페이스

`ScreenPass`: `name`, `kind`, 성질(`needsDepth`, `needsMipmaps`, `warps`, `needsHdr`), `enabled`(보통 튜닝 `enabled`), `render(ctx, io)`, `dispose()`. `ctx`(`PassContext`)는 `renderer`, `size`, `depth`, `camera`이고, `io`(`PassIO`)는 `input`, `inputSrgb`, `output`(`null`이면 캔버스), `outputSrgb`다 (display는 `io`가 `null`). 모듈 안에서 렌더 타깃을 더 써도 된다.

## 체인 순서 데이터

콘텐츠는 튜닝 `post.chain`으로 `ScreenPassList.update(names)`를 불러 모듈 배열을 얻고, 값이 바뀌면(편집기) 다시 불러 체인에 넘긴다. `update`는 새로 들어온 모듈만 만들고 남은 모듈은 그대로 쓴다.

- **넣을 수 있는 모듈:** `passChainParam(options, defaults)`의 `options`. 튜닝에는 `options`의 모든 모듈 페이지를 미리 두고, 체인에 없는 페이지는 `setActive(false)`로 꺼짐을 보인다. 목록 값의 `check`가 `passOrderProblem`이라 규칙을 어긴 순서는 저장 파일에서도 받지 않고 기본 순서를 쓴다.
- **혼자 도는 모듈 (`standalone`):** SSAO, 렌즈 왜곡, 젖은 렌즈, 렌즈 플레어, 블룸, 레트로 열화, 필름 룩. 튜닝 값만으로 만들고(`standalonePassFactories`), 시각은 `ScreenPassList.tick({ clock, scene, still })`이 넣는다 (필름 룩·레트로 열화 `setClock` ← `clock`, 젖은 렌즈 `setTime` ← `scene`, 없으면 `clock`, 레트로 열화 `setStill` ← `still`). 움직임 줄이기(`prefers-reduced-motion`)면 콘텐츠가 `clock: 0, still: true`를 넘겨 그레인·떨림·줄 흔들림을 멈춘다. 어느 콘텐츠에나 더할 수 있다 (결정 C7).
- **콘텐츠가 먹이는 모듈:** 피사계 심도(매 프레임 `setFocus`), 빛줄기(만들 때 빛 상자·가림 그림), 제목 카드(만들 때 제목 그림). 콘텐츠가 만드는 함수를 넘기고 `list.get('depthOfField')`로 찾아 값을 넣는다 (빠져 있으면 `undefined`).
- **빠진 모듈:** `new ScreenPassList(factories, owns)`의 `owns`가 `true`면 목록이 지우고(체인을 직접 쓰는 메인 페이지), `false`면 잊기만 한다(엔진 `setScreenPasses`가 지움). 다시 들어오면 새로 만든다.

| 콘텐츠 | `options` | 처음 순서 | 자리 |
|---|---|---|---|
| 초원 | `lensDistortion`, `wetLens`, `filmLook` | 같음 | `content/meadow/graphics/screenPasses.ts`, 엔진 ([content/meadow.md](../content/meadow.md)) |
| 메인 페이지 | `ssao`, `depthOfField`, `lightShafts`, `titleCard`, `lensDistortion`, `wetLens`, `retro`, `filmLook` | `ssao`, `lightShafts`, `titleCard`, `retro`, `filmLook` (`?retro=off`면 뒤 둘을, `?post=off`면 `titleCard` 말고 모두 뺀다) | `content/home/handheld/graphics/screenPasses.ts`, 체인 직접 ([content/home.md](../content/home.md)) |
| 홀로그램 들판 | `lensFlare`, `bloom`, `lensDistortion`, `filmLook` | `lensFlare`, `bloom` | `content/spheres/holo/index.ts`, 엔진 ([content/spheres.md](../content/spheres.md)) |

## 모듈

| 모듈 | 종류·성질 | 콘텐츠가 넣는 것 | 하는 일 |
|---|---|---|---|
| `ssao` | linear, `needsDepth` | 없음 | 깊이로 되살린 면의 반구 표본 → 작은 그림(RGBA8, 그리기 버퍼의 `resolution` 몫, 기본 반. R 보이는 몫, G·B 16비트 뷰 거리) → 같은 크기에서 거리를 따르는 4 × 4 흐림 → 화면 크기에서 둘레 텍셀 넷을 쌍선형·거리 무게로 섞어 곱하기 (2026-12-14 후처리 병목 줄이기: 화면 크기 읽기 33번 → 6번, 행렬 곱 없음). `radius`·`bias`는 월드 단위. 흐림·빛 더하기 모듈보다 앞에 |
| `depthOfField` | linear, `needsDepth` | 매 프레임 `setFocus(near, far)`, `setBlurScale` | 초점 구간 밖을 디옵터 차이에 따라 흐린다 |
| `lightShafts` | linear, `needsDepth` | 만들 때 빛 상자, 가림 그림, 빛 색(선형) | 작은 Half-float 타깃에 빛을 레이마칭해 더한다. 걸음마다 상자 좌표와 가림 그림 좌표를 더하기로만 옮긴다(2026-12-14, 걸음마다 행렬 곱 둘을 뺌). 피사계 심도 뒤에 |
| `lensDistortion` | linear, `warps` | 없음 | 배럴 왜곡과 색 번짐. `lensSourceScale`로 같은 휨을 CPU에서 계산할 수 있다 |
| `wetLens` | linear, `warps`, `needsMipmaps` | 매 프레임 `setTime` | 흐린 장면 위 빗방울 속은 또렷하게 (Élie Michel의 셰이더를 옮김, CC BY 3.0) |
| `lensFlare` | linear | 없음 | 밝은 점 그림(Half-float, 밉맵) → 별빛 갈래·고스트·고리 → 더하기. `threshold`로 고른다 |
| `bloom` | linear | 없음 | 문턱 거르기 → 단마다 반씩 줄이기(13탭, 최대 8단) → 텐트 필터로 키워 더하기. 단 타깃 Half-float. `threshold`로 고른다 |
| `titleCard` | linear | 만들 때 제목 그림 텍스처 | 캔버스 제목 그림을 화면 위쪽에 덮는다. 뒤 모듈(렌즈 왜곡·필름 룩)이 글자에도 걸린다 ([titleCard.md](titleCard.md)) |
| `retro` | linear, `warps` | 매 프레임 `setClock`, `setStill` | 레트로 열화. 셰이더 한 장(입력 8번 읽기)에 줄 흔들림 → 색 어긋남 → 밝기 흐림 → YIQ 색 번짐 → 화면 출력값 기준 색 단계 줄이기와 4×4 바이어 디더링. 밝은 곳을 1로 자르므로 linear 맨 뒤에. 픽셀 값은 기준 높이 화면 기준 (`filmLookUnit`) |
| `filmLook` | display | 매 프레임 `setClock` | 그레인·주사선·비네트·물빠짐·밝기 떨림·트래킹 띠. 크기 단위 `filmLookUnit` |

각 모듈의 튜닝 조각(`*_PARAMS`)은 콘텐츠 `tuning.ts`가 모듈 이름을 id로 페이지에 넣는다. 표본·걸음 수처럼 `#define`으로 굽는 값은 `apply: 'reload'`다.

## 새 모듈 추가

1. `passes/<이름>/params.ts`에 튜닝 조각 `<이름>_PARAMS`(`enabled` bool 포함, `satisfies Record<string, Param>`)과 값 타입을 둔다. three.js를 가져오지 않는다.
2. `<이름>.frag`: 자기 uniform과 `main`만 쓴다. `precision`, `vUv`, `fragColor`, 체인 uniform(`PASS_UNIFORMS`)은 `createPassMaterial`이 머리말로 넣는다. linear는 `screenRead`로 읽어 `screenWrite`로 내고 알파는 가운데 픽셀 것을 그대로 낸다. display는 미리 곱한 색과 덮는 몫을 낸다.
3. `index.ts`에 `create<이름>(values, …)`. `createPassMaterial`과 `FullscreenQuad`로 그리고 linear는 `bindPassIO`로 입출력을 넣는다. 성질을 정직하게 밝힌다 (순서 검사가 믿는다).
4. `passes/index.ts`에서 내보내고 `PASS_MODULES`에 성질·조각·셰이더 파일·`standalone`을 적는다. 튜닝 값만으로 만들 수 있으면 `standalonePassFactories`(시각을 따르면 `tick`)에 더한다.
5. `post.test.ts`의 "모듈 성질" 목록에 더한다 (모듈과 `PASS_MODULES`의 성질이 같은지 본다). 계산 함수는 따로 시험한다.
6. 쓰는 콘텐츠의 `tuning.ts`에 페이지(`files`에 셰이더 경로)를 넣고 `passChainParam`의 `options`에 더하고 `tuning.json`을 고친다. 콘텐츠가 먹이는 모듈이면 그 콘텐츠의 만드는 함수에 더한다.
7. 브라우저에서 콘솔과 화면을 보고 이 문서의 "모듈" 표를 고친다.

## WebGPU판

WebGPU 백엔드(`graphics: { backend: 'webgpu' }`, [plans/webgpu.md](../plans/webgpu.md) 단계 6)는 같은 모듈 성질·순서 규칙·`post.chain` 튜닝을 TSL로 다시 만든 `NodeScreenPass`를 쓴다. 진입점은 `post/node.ts`(`three/webgpu`를 받으므로 `post/index.ts`와 따로), 코드는 `post/node/`.

- **체인:** `NodeScreenPassChain`(`begin`·`end`, 내부 해상도 `renderScale`, 키우기, 입구 변환)은 WebGL판 `ScreenPassChain`과 같은 모양이다. 차례는 같은 `planChain`이 정하고(늘 `hdr: true`), 엔진 `setScreenPasses`가 백엔드에 맞는 쪽으로 보낸다 (모듈의 `tsl: true` 표지로 맞는지 본다).
- **색은 늘 선형:** 메인 패스도 사이 타깃도 Half-float 선형이고 캔버스로 낼 때 렌더러가 sRGB로 바꾼다. 그래서 `inputSrgb`·`outputSrgb`·8비트 대체가 없다. 모듈 안에서 화면 출력값이 필요한 곳(레트로 디더링)은 `linearToSrgb`로 바꿔 읽고 `srgbToLinear`로 되돌려 낸다.
- **display 모듈:** WebGPU 렌더러는 화면 전체를 선형으로 모아 한 번에 sRGB로 바꾸므로 캔버스 위에 직접 혼합하면 선형 값에 섞여 비네트·주사선이 약해진다. 그래서 display 모듈도 앞 결과를 입력으로 읽어 sRGB 값 위에 미리 곱한 혼합을 식에서 직접 하고 `srgbToLinear`로 낸다. display만 켜져도 장면은 메인 타깃에 그린다.
- **좌표:** `post/node/quad.ts`의 `vUv`·`fragCoord`·`quad.read(uv)`가 GLSL판과 같은 왼쪽 아래 원점이다. WebGPU 화면·텍스처는 왼쪽 위 원점이라 한 번 뒤집어 식을 `.frag`에서 그대로 옮긴다. 캔버스·이미지 텍스처(제목 그림)는 WebGL처럼 읽고 렌더 타깃(입력·가림 그림)만 위에서 읽는다.
- **모듈:** `NodePassQuad`(`QuadMesh` + `MeshBasicNodeMaterial`)에 `material.fragmentNode`를 채운다. 열한 모듈 모두 있다 (`post/node/passes/`). 여러 패스가 얽힌 블룸·렌즈 플레어·SSAO·빛줄기는 모듈 안에 작은 `NodePassQuad`와 `RenderTarget`을 갖는다.
- **깊이:** 깊이를 읽는 모듈(피사계 심도·빛줄기·SSAO)은 `post/node/passes/depth.ts`의 `createDepthReader`로 읽는다. NDC 깊이를 카메라 좌표계에 맞추고(WebGPU 0~1, WebGL2 대체 -1~1), 작은 타깃(SSAO)의 픽셀 가운데가 깊이 텍셀 경계에 걸려 이웃 텍셀로 뒤집히지 않게 1/4 텍셀 밀어 읽는다 (안 밀면 먼 바닥에 가로 줄무늬가 진다). 메인 타깃의 깊이 텍스처는 `FloatType`이다.
- **TSL 함정:** 분기 안에서 읽는 텍스처는 `.level()`로 단계를 정해야 한다 (WGSL이 비균일 흐름의 암묵 미분 표본을 막는다). 반복 횟수가 uniform이면 상한으로 `Loop`를 돌리고 안에서 `Break`한다.
- **확인:** 헤드리스 Chromium(SwiftShader)에서 같은 입력 그림을 GLSL 체인과 TSL 체인(WebGPU, WebGL2 대체)에 넣어 비교했다. 단발 모듈은 평균 차이 0.5/255 안쪽이고 차이는 샘플 위치 가장자리뿐이다 (복사+필름 룩은 최대 1). 깊이 장면(상자·구·바닥)에서 블룸·렌즈 플레어·피사계 심도·빛줄기·SSAO도 복사 차이(평균 0.26)와 거의 같았고(SSAO 0.62), 열 모듈을 모두 이은 체인과 내부 해상도 0.5도 평균 2/255 안쪽이다.

## 함정·한계

- 모듈 안에서 따로 만드는 `RawShaderMaterial`은 머리에 `PASS_PRECISION`(`precision highp float; precision highp sampler2D;`)을 붙인다. GLSL ES 3.00 조각 셰이더의 샘플러 기본 정밀도가 lowp라, 빼면 모바일 GPU에서 깊이가 계단이 되어 가로 줄무늬가 생긴다.
- 젖은 렌즈 흐림은 밉맵을 선형으로 평균한다 (sRGB 평균보다 밝은 곳이 조금 더 밝다).
- 블룸과 렌즈 플레어는 따로 밝은 곳을 거른다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| P1 | 모듈 자리는 `lib/shading/post/` (2026-12-02) |
| P2 | 모듈 사이 색은 선형 Half-float. 체인 입구·출구에서 변환하고, 화면 출력값 기준 효과는 출구 뒤 덧입히기(display)로 (2026-12-02) |
| P3 | 엔진 API는 `setScreenPasses` 하나다. 옛 단일 후처리 API는 남기지 않는다 (2026-12-02) |
| P4 | 체인은 엔진 없이도 쓸 수 있게 둔다 (메인 페이지가 직접 쓴다) (2026-12-02) |
| P5 | 렌즈는 왜곡(색 번짐 포함)과 젖은 렌즈(흐림 + 빗방울) 둘로 나눈다 (2026-12-02) |
| P6 | 그레인 등은 display 모듈 `filmLook`으로, HUD만 초원 캠코더 층에 남긴다 (2026-12-02) |
| P7 | 잘못된 순서(`warps` 뒤 `needsDepth`)는 오류다 (2026-12-02) |
| P8 | 편집기는 모듈 값, 켜고 끄기, 순서 바꾸기를 다룬다 (순서는 C3·C7로 더함) (2026-12-02, 2026-12-03) |
| P9 | 피사계 심도·빛줄기 값은 튜닝에 둔다 (2026-12-02) |

## 남은 일

- 프레임 시간을 재어(`?profile`, [profiler.md](profiler.md)) 느리면 가벼운 linear 모듈을 한 셰이더로 합친다. 첫 후보는 메인 페이지의 피사계 심도 + 빛줄기 (모듈과 튜닝 페이지는 나눈 채로).
- 톤 매핑·색 보정 같은 새 모듈. 블룸과 렌즈 플레어의 밝은 곳 거르기를 합치면 패스 하나를 줄일 수 있다.
