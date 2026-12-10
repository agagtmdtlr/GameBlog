# 스크린 스페이스 후처리 체인 분석

화면 후처리를 모듈(`ScreenPass`)로 나눠 콘텐츠가 순서대로 늘어놓는 `src/lib/shading/post/`의 구조, 쓰는 법, 새 모듈을 더하는 절차를 정리한 문서다.

- **규칙:** [rules/shading.md](../rules/shading.md)의 "후처리는 체인 모듈로", [rules/threejs.md](../rules/threejs.md)
- **결정:** 맨 아래 "결정" (P1~P11, 2026-12-02)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `main` 커밋 `23a0770` (2026-12-02, 단계 3 병합 뒤). 모듈 목록·체인 순서 데이터는 `feature/post-chain-editor` (2026-12-03)
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline 23a0770..HEAD -- src/lib/shading/post src/lib/shading/chunks/screenPass.glsl
```

## 왜 만들었나

2026-12-02까지 화면 후처리는 콘텐츠마다 따로였다. 초원은 엔진의 단일 후처리(`setPostProcess`, 셰이더 하나에 렌즈 왜곡·젖은 렌즈를 다 넣음)와 캠코더 층(필름 그레인·스캔라인·비네트)을 썼고, 메인 페이지는 엔진 밖에서 피사계 심도 패스 하나가 부피 빛줄기 그림까지 더해 냈다. 효과를 다른 콘텐츠에서 다시 쓰거나 순서를 바꿀 수 없었다. 사용자가 효과마다 모듈로 나눠 자유롭게 늘어놓고 여러 콘텐츠에 쓰기를 원했다 (2026-12-02).

## 파일

| 파일 | 내용 |
|---|---|
| `post/index.ts` | 공개 창구. 아래 전부와 모듈(`passes/`)을 내보낸다 |
| `post/screenPass.ts` | 타입 `PassKind`, `PassContext`, `PassIO`, `ScreenPass`, 순서 검사 `validatePassOrder`, GPU 없이 프레임 차례를 정하는 `planChain` |
| `post/passes/modules.ts` | 모듈 목록 `PASS_MODULES`(이름 → 이름표, 성질, 튜닝 조각, 셰이더 파일, `standalone`), 이름 목록의 순서 문제 `passOrderProblem`, 콘텐츠 튜닝의 체인 순서 값 `passChainParam`. GPU 없이 읽는다 |
| `post/passList.ts` | `ScreenPassList`(이름 목록 → 모듈 배열, 새로 들어온 모듈만 만들고 빠진 모듈은 지우거나 잊음, `tick`으로 시각 넣기), `standalonePassFactories`(튜닝 값만으로 만드는 모듈) |
| `post/chain.ts` | `ScreenPassChain`(메인 타깃, 사이 타깃 두 자리 × 밉맵 여부, 입구 변환, 덧입히기), 시험용 `createCopyPass` |
| `post/fullscreen.ts` | 화면을 덮는 삼각형 정점 셰이더 `FULLSCREEN_VERTEX`, 모듈 재질 `createPassMaterial(kind, fragment, uniforms)`, 체인 입출력 넣기 `bindPassIO`, 공용 삼각형을 그리는 `FullscreenQuad`, 체인 uniform 이름 `PASS_UNIFORMS` |
| `post/srgbTarget.ts` | `writeSrgbToTargets(root)`, `writeSrgbToTarget(material)`: three.js 내장 재질이 렌더 타깃에도 sRGB 값을 쓰게 고치기 |
| `chunks/screenPass.glsl` | `screenRead(uv)`, `screenReadLod(uv, lod)`, `screenWrite(c)`, `screenDecode(c)` (조각, `#include <shading/screenPass>`) |
| `post/passes/<이름>/` | 모듈 하나: `params.ts`(튜닝 조각, GPU 없이 읽음), `<이름>.frag`, `index.ts`(`create<이름>`) |
| `post/passes/random.ts` | 모듈이 쓰는 고정 시드 난수 `createPassRandom` (`lib/math/random`과 같은 mulberry32) |
| `post/post.test.ts` | 순서 검사, 차례 계산, 재질 머리말·혼합, sRGB 고침, 렌즈 계산, 모듈 성질 |

## 구조

### 데이터 흐름

```
메인 패스 ─▶ 메인 타깃 (MSAA 4, sRGB 값, 필요하면 깊이 텍스처)
          ─▶ [입구 변환: 첫 모듈이 밉맵을 읽을 때만]
          ─▶ linear 모듈 1 ─▶ 사이 타깃 (Half-float, 선형) ─▶ … ─▶ 마지막 linear 모듈 ─▶ 캔버스 (sRGB)
          ─▶ display 모듈들 (캔버스 위에 혼합)
```

- 엔진·콘텐츠 셰이더는 화면 출력값(sRGB)을 직접 쓰므로 메인 타깃에도 sRGB 값이 담긴다. three.js 내장 재질은 렌더 타깃에 선형 값을 쓰므로 `writeSrgbToTargets`로 고친다 (부른 뒤에 더한 재질은 고쳐지지 않는다).
- linear 모듈은 늘 선형 RGB로 계산한다. 입력이 sRGB인지, 출력을 sRGB로 묶을지는 체인이 `uInputSrgb`, `uOutputSrgb`로 알리고, 모듈 셰이더는 `screenRead`·`screenWrite`만 쓴다. 첫 모듈은 sRGB를 읽고 마지막 모듈은 sRGB로 쓴다.
- Half-float 타깃을 못 만드는 기기(`EXT_color_buffer_float`·`EXT_color_buffer_half_float` 둘 다 없음)는 사이 타깃이 8비트 sRGB이고 `needsHdr` 모듈은 빠진다.
- display 모듈은 출구 뒤에 캔버스 위에 혼합만 한다. 값은 sRGB 기준이고, 혼합은 미리 곱한 덮기(`One`, `OneMinusSrcAlpha`)이며 캔버스 알파는 지킨다 (`blendSrcAlpha` 0, `blendDstAlpha` 1).
- 켜진 linear 모듈이 없으면 `begin`이 `null`을 돌려 메인 패스를 캔버스에 바로 그린다 (display 모듈은 그래도 그린다).

### 규칙 (체인이 강제한다)

- **순서 (`validatePassOrder`, 켜짐과 상관없이 전체 목록으로 검사):** 깊이를 읽는 모듈(`needsDepth`)은 화면을 휘는 모듈(`warps`) 뒤에 올 수 없다. display 모듈은 맨 뒤에만 오고 `needsDepth`·`needsMipmaps`·`warps`를 가질 수 없다. 같은 모듈을 두 번 넣을 수 없다. 어기면 예외를 던진다.
- **알파:** linear 모듈은 가운데 픽셀의 알파를 그대로 낸다. 캔버스 알파로 뚫은 구멍(행성 텔레비전의 YouTube 화면)을 지키기 위해서다.
- **소유:** 체인은 모듈을 빌려 쓰기만 한다. `ScreenPassChain.dispose`는 자기 타깃과 입구 변환 재질만 지우고, 모듈은 만든 쪽이 지운다. 엔진 `setScreenPasses`로 넘긴 모듈은 엔진이 맡는다 (목록을 바꿀 때 빠진 모듈과 `resetContent` 때 전부를 지운다).

### 인터페이스

```ts
interface ScreenPass {
  readonly name: string;
  readonly kind: 'linear' | 'display';
  readonly needsDepth?: boolean;   // 메인 패스 깊이를 읽는다 (ctx.depth)
  readonly needsMipmaps?: boolean; // 입력을 screenReadLod로 흐리게 읽는다
  readonly warps?: boolean;        // 화면 좌표를 휜다
  readonly needsHdr?: boolean;     // 1 넘는 값이 필요하다
  readonly enabled: boolean;       // 보통 튜닝 페이지의 enabled
  render(ctx: PassContext, io: PassIO | null): void; // display는 io가 null
  dispose(): void;
}
```

`PassContext`는 `renderer`, `size`(그리기 버퍼 px), `depth`(깊이 텍스처 또는 `null`), `camera`(`near`, `far`, `projectionMatrixInverse`, `matrixWorld`)다. `PassIO`는 `input`, `inputSrgb`, `output`(`null`이면 캔버스), `outputSrgb`다. 모듈 안에서 렌더 타깃을 더 써도 된다 (빛줄기의 절반 크기 빛 그림).

### 체인 순서 데이터 (2026-12-03)

체인의 순서와 들어가는 모듈은 콘텐츠 튜닝의 목록 값 `post.chain`이 정한다 (결정 C3). 콘텐츠는 그 목록으로 `ScreenPassList.update`를 불러 모듈 배열을 얻고, `post.chain`이 바뀌면(편집기) 다시 불러 체인에 넘긴다.

- **넣을 수 있는 모듈:** 콘텐츠가 `passChainParam(options, defaults)`의 `options`로 밝힌다. 튜닝에는 `options`의 모든 모듈 페이지를 미리 두고, 체인에 없는 페이지는 `setActive(false)`로 꺼짐을 보인다.
- **혼자 도는 모듈 (`standalone`):** SSAO, 렌즈 왜곡, 젖은 렌즈, 렌즈 플레어, 블룸, 필름 룩. 튜닝 값만으로 만들고(`standalonePassFactories`), 시각은 `ScreenPassList.tick({ clock, scene })`이 넣는다 (필름 룩 `setClock` ← `clock`, 젖은 렌즈 `setTime` ← `scene`, 없으면 `clock`). 어느 콘텐츠에나 더할 수 있다 (결정 C7).
- **콘텐츠가 먹이는 모듈:** 피사계 심도(매 프레임 `setFocus`), 빛줄기(빛 상자·가림 그림). 콘텐츠가 만드는 함수를 넘기고, 매 프레임 `list.get('depthOfField')`로 찾아 값을 넣는다 (빠져 있으면 `undefined`).
- **소유:** 메인 페이지는 `new ScreenPassList(…, true)`로 빠진 모듈을 목록이 지운다. 초원(엔진)은 `false`로 잊기만 하고, 엔진 `setScreenPasses`가 지운다. 다시 들어오면 새로 만든다.
- **순서 검사:** `validatePassOrder`는 만든 모듈이 아니어도 성질(`PassTraits`)만 있으면 검사하고, 같은 **이름**을 두 번 넣지 못하게 한다. 튜닝 목록 값은 `passOrderProblem`(모듈 목록의 성질로 검사)을 `check`로 쓰므로 규칙을 어긴 순서는 저장 파일에서도 받지 않고 기본 순서를 쓴다.

| 콘텐츠 | `options` | 처음 순서 |
|---|---|---|
| 초원 | `lensDistortion`, `wetLens`, `filmLook` | 같음 |
| 메인 페이지 | `ssao`, `depthOfField`, `lightShafts`, `lensDistortion`, `wetLens`, `filmLook` | `ssao`, `depthOfField`, `lightShafts` |
| 홀로그램 들판 | `lensFlare`, `bloom`, `lensDistortion`, `filmLook` | `lensFlare`, `bloom` |

### 쓰는 법

엔진 씬은 `Graphics.setScreenPasses([...])`로 넘긴다 (렌더러가 체인을 돌린다, [threejs.md](threejs.md)). 엔진 밖(메인 페이지)은 체인을 직접 쓴다.

```ts
writeSrgbToTargets(scene); // 장면을 다 꾸민 뒤
const chain = new ScreenPassChain([dof, lightShafts]);
// 매 프레임
renderer.setRenderTarget(chain.begin(renderer));
renderer.render(scene, camera);
chain.end(renderer, camera);
```

## 모듈 (2026-12-02)

| 모듈 | 종류·성질 | 콘텐츠가 넣는 것 | 쓰는 곳 |
|---|---|---|---|
| `ssao` | linear, `needsDepth` | 없음 (2026-12-05). 깊이로 뷰 공간 자리·면 법선(좌우·위아래 중 깊이 차이 작은 이웃)을 되살려 법선 쪽 반구에 `samples`개 표본(4 × 4 픽셀마다 도는 각) → 가림 그림(R8, 화면 크기) → 깊이를 따르는 4 × 4 흐림으로 고르며 입력 선형 RGB에 곱하기. `radius`·`bias`는 월드 단위라 콘텐츠 크기에 맞춘다. 흐림·빛 더하기 모듈보다 앞에 둔다 | 메인 페이지 |
| `depthOfField` | linear, `needsDepth` | 매 프레임 `setFocus(near, far)`(선명한 구간, 시선 방향 거리), `setBlurScale` | 메인 페이지 |
| `lightShafts` | linear, `needsDepth` | 만들 때 빛 상자(`box` 물체 좌표의 `min`~`max`), 빛 가림 그림과 행렬, 빛 색(선형) | 메인 페이지 |
| `lensDistortion` | linear, `warps` | 없음 (`lensSourceScale`로 같은 휨을 CPU에서 계산할 수 있다) | 초원 |
| `wetLens` | linear, `warps`, `needsMipmaps` | 매 프레임 `setTime` (Élie Michel의 셰이더를 옮김, CC BY 3.0) | 초원 |
| `filmLook` | display | 매 프레임 `setClock` (그레인·스캔라인·비네트·물빠짐·깜빡임·트래킹 띠, 크기 단위 `filmLookUnit`) | 초원 |
| `lensFlare` | linear | 없음 (2026-12-05). 밝은 점 그림(Half-float, 밉맵, `resolution` 크기, 4 × 4 픽셀을 이중 선형 4번으로 모음) → 플레어 그림(별빛 `rays` 갈래 24걸음, 밉맵 번짐, 화면 가운데를 지나는 고스트·색 갈라진 고리) → 입력에 더하기. 입력이 8비트라 `threshold`로 고른다 | 홀로그램 들판 |
| `bloom` | linear | 없음 (2026-12-05). 반 크기 문턱·무릎 거르기(4 × 4 픽셀을 이중 선형 4번) → 단마다 반씩 줄이기(13탭, `levels`단, 최대 8) → 작은 단부터 텐트 9탭으로 키워 위 단에 더하기(`radius`) → 합 ÷ 단 수 × `intensity`를 입력에 더하기. 단 타깃은 Half-float. 입력이 8비트라 `threshold`로 고른다 | 홀로그램 들판 |

각 모듈의 튜닝 조각(`*_PARAMS`)은 콘텐츠의 `tuning.ts`가 페이지로 넣는다 (초원 `lensDistortion`·`wetLens`·`filmLook`, 메인 페이지 `depthOfField`·`lightShafts`). 표본·걸음 수처럼 셰이더 `#define`으로 굽는 값은 `apply: 'reload'`다.

| 콘텐츠 | 체인 | 자리 |
|---|---|---|
| 초원 | 튜닝 `post.chain` (처음 `[lensDistortion, wetLens, filmLook]`) | `content/meadow/graphics/screenPasses.ts`(`MeadowScreenPasses.passes`·`watch`), 엔진 `setScreenPasses` ([meadow.md](meadow.md)) |
| 메인 페이지 | 튜닝 `post.chain` (처음 `[ssao, depthOfField, lightShafts]`) | `content/home/handheld/graphics/screenPasses.ts`, 체인 직접 `setPasses` ([home.md](home.md)) |
| 홀로그램 들판 | 튜닝 `post.chain` (처음 `[lensFlare, bloom]`) | `content/spheres/holo/index.ts`, 엔진 `setScreenPasses` ([spheres.md](spheres.md)) |

## 새 모듈 추가

1. `src/lib/shading/post/passes/<이름>/params.ts`에 튜닝 조각 `<이름>_PARAMS`(`enabled` bool 포함, `satisfies Record<string, Param>`)과 값 타입을 둔다. three.js를 가져오지 않는다.
2. `<이름>.frag`에 셰이더를 쓴다. linear는 자기 uniform 선언과 `main`만 쓰고 `screenRead`로 읽어 `screenWrite`로 낸다. 모듈 안에서 따로 만드는 `RawShaderMaterial`은 머리에 `PASS_PRECISION`(`precision highp float; precision highp sampler2D;`)을 붙인다. GLSL ES 3.00 조각 셰이더의 샘플러 기본 정밀도는 lowp라, 빼면 모바일 GPU에서 깊이가 계단이 되어 가로 줄무늬가 생긴다 (2026-12-06, 메인 페이지 SSAO). `precision`, `vUv`, `fragColor`, `uInput`, `uInputSrgb`, `uOutputSrgb`, `uResolution`은 `createPassMaterial`이 머리말로 넣으므로 선언하지 않는다. 알파는 가운데 픽셀 것을 그대로 낸다. display는 미리 곱한 색과 덮는 몫을 낸다.
3. `index.ts`에 `create<이름>(values, …)`를 둔다. `createPassMaterial`과 `FullscreenQuad`로 그리고, linear는 `bindPassIO`로 입출력을 넣는다. 성질(`needsDepth`, `warps`, `needsMipmaps`, `needsHdr`)을 정직하게 밝힌다. 순서 검사가 이 값을 믿는다.
4. `passes/index.ts`에서 내보낸다. `passes/modules.ts`의 `PASS_MODULES`에 성질·튜닝 조각·셰이더 파일·`standalone`을 적고, 튜닝 값만으로 만들 수 있으면 `passList.ts`의 `standalonePassFactories`(시각을 따라가면 `tick`)에 더한다.
5. `post.test.ts`의 "모듈 성질" 목록에 더한다. 계산 함수가 있으면 따로 시험한다.
6. 쓰는 콘텐츠의 `tuning.ts`에 페이지(`files`에 셰이더 경로)를 넣고, 체인 순서 값(`passChainParam`)의 `options`에 더하고, `tuning.json`을 고친다. 콘텐츠가 먹이는 모듈이면 그 콘텐츠의 만드는 함수에 더한다.
7. 브라우저에서 콘솔 오류와 화면을 본다. 기존 효과를 옮긴 것이면 옮기기 전과 같은 크기로 찍어 비교한다.
8. 이 문서의 "모듈" 표를 고친다.

## 확인 (2026-12-02, 개발 서버)

| 항목 | 결과 |
|---|---|
| 초원 (1600 × 900, HUD 숨김) | 옮기기 전과 거의 같다. 젖은 렌즈 흐림 속 밝은 곳이 조금 더 밝다 (밉맵을 sRGB가 아니라 선형으로 평균함). 미리 보기를 다시 찍어 확정했다 |
| 메인 페이지 (1280 × 800, 390 × 844, 정면샷 `?capture=boot-shot`) | 옮기기 전과 같다 (먼지 자리만 무작위로 다름). 캔버스 알파는 이제 메인 타깃 것을 그대로 내지만(예전에는 1), 책상이 화면을 다 덮어 투명한 곳이 없다. 정면샷은 다시 찍지 않았다 |

| 체인 순서 편집 (2026-12-03, 개발 서버 1280 × 800 안팎) | 메인 페이지: 필름 룩·렌즈 왜곡을 더하면 바로 보이고, 빛줄기 앞으로 렌즈 왜곡을 옮기면 거절, 저장 → 다시 불러오기 → 빼고 저장으로 파일이 처음과 같다. 초원: 렌즈 왜곡·젖은 렌즈 맞바꾸기, 필름 룩 앞으로 옮기기 거절, 젖은 렌즈 빼기·다시 더하기(엔진이 지운 뒤 새로 만듦), 되돌리기. 콘솔 오류 없음. 처음 순서는 옮기기 전과 같은 모듈 배열이라 화면이 같다 |

확인하지 않은 것: 프레임 시간. 계획은 단계 전후로 재기로 했으나 재지 않았다. 패스는 초원이 화면 전체 1번 → 2번, 메인 페이지가 1번 → 2번으로 늘었다.

## 남은 일

- 프레임 시간 재기. 느리면 가벼운 linear 모듈을 한 셰이더로 합친다. 첫 후보는 메인 페이지의 `dof` + `lightShafts`(모듈과 튜닝 페이지는 나눈 채로).
- 톤 매핑·색 보정 같은 새 모듈. 블룸과 렌즈 플레어는 따로 밝은 곳을 거른다 (합치면 패스 하나를 줄일 수 있다).

## 결정

계획서(`plans/screenPass.md`)는 끝나서 지웠다 (2026-12-04). 배경은 git 기록에 있다.

| 번호 | 정한 것 |
|---|---|
| P1 | 모듈 자리는 `lib/shading/post/` |
| P2 | 모듈 사이 색은 선형 Half-float. 체인 입구·출구에서 변환하고, 화면 출력값 기준 효과는 출구 뒤 덧입히기로 |
| P3 | 엔진 API `setPostProcess`를 `setScreenPasses`로 바꾸고 옛 API는 남기지 않는다 |
| P4 | 미니 게임은 엔진 없이 쓸 수 있게 열어 두기만 한다 |
| P5 | 렌즈는 왜곡(색 번짐 포함)과 젖은 렌즈(흐림 + 빗방울) 둘로 나눈다 |
| P6 | 그레인 등은 덧입히기 모듈 `filmLook`으로, HUD만 초원 캠코더 층에 남긴다 |
| P7 | 잘못된 순서(`warps` 뒤 `needsDepth`)는 오류 |
| P8 | 처음 편집기 범위는 값과 켜고 끄기 (C7·C3으로 순서 바꾸기가 더해짐, [tuningEditor.md](tuningEditor.md)) |
| P9 | DOF·빛줄기 값을 튜닝으로 옮긴다 |
| P10 | 옮기며 생긴 작은 화면 차이는 허용하되 까닭을 적는다 |
| P11 | 새 효과는 넣지 않았다. 블룸은 다음 작업 |
