# 스크린 스페이스 후처리 체인 개발 계획서

화면 전체 후처리를 모듈(패스)로 나누고, 콘텐츠가 모듈을 골라 순서대로 늘어놓아 쓰게 하는 공용 체인의 개발 계획이다.

- **상태:** 완료 (2026-12-02). 지금 구조는 [analysis/screenPass.md](../analysis/screenPass.md)에 있다. "9. 결정"의 P1~P11을 사용자가 정했다 (2026-12-02). 단계 0(계획서), 단계 1(`lib/shading/post/` 체인 뼈대), 단계 2(엔진 `setScreenPasses`와 초원 모듈 `lensDistortion`·`wetLens`·`filmLook`), 단계 3(메인 페이지 모듈 `depthOfField`·`lightShafts`와 튜닝 `home`), 단계 4(문서)를 마쳤다. 단계 3에서 메인 페이지 편집기 열기는 하지 않았다 (편집기가 `?scene`·`?game`에서만 켜져, 켜면 배포 메인 페이지에 ⚙가 생기므로 따로 정한다). 프레임 시간은 재지 않았다. 단계 2에서 체인 본체 버그(메인 타깃에 `depthTexture: undefined`를 넘겨 three.js가 깨짐)를 찾아 `fix/screen-pass-chain-depth`로 먼저 병합했다. 초원 튜닝의 옛 키(`lens`, `camcorder`의 화면 값)는 옮기지 않았다: 기본값이 같아 저장 파일만 새 페이지로 고쳤고, 배포 사이트 사용자가 브라우저에 기억해 둔 옛 값은 버려진다.
- **기준 커밋:** `93290df` (2026-12-02, `main`)
- **지킬 규칙:** [rules/shading.md](../rules/shading.md)(공용 셰이더 먼저, 조절 값은 튜닝으로), [rules/threejs.md](../rules/threejs.md), [rules/world.md](../rules/world.md)(계층), [rules/assets.md](../rules/assets.md)(미리 보기 다시 찍기)
- **관련 분석:** [analysis/meadow.md](../analysis/meadow.md)(렌즈 후처리, 캠코더 층), [analysis/home.md](../analysis/home.md)(피사계 심도, 부피 빛줄기, 먼지), [analysis/architecture.md](../analysis/architecture.md)(`Graphics`, `RenderLayer`), [analysis/shading.md](../analysis/shading.md)(공용 조각), [analysis/tuningEditor.md](../analysis/tuningEditor.md)(튜닝 스키마)
- **이름(제안):** 스크린 패스. 공용 모듈 `src/lib/shading/post/`, 인터페이스 `ScreenPass`, 실행기 `ScreenPassChain`

## 1. 사용자 요청 (2026-12-02)

1. 지금 있는 스크린 스페이스 후처리를 각각 **모듈**로 나눈다.
2. 하나의 **스크린 스페이스 후처리 인터페이스**로 넓힌다.
3. 모듈을 **순서대로 자유롭게 배치**해 여러 콘텐츠에 쓰고, 새 효과로 넓힐 수 있게 한다.

## 2. 지금 상태 (커밋 `93290df`)

화면 후처리는 두 곳에 따로 있고 규약이 서로 다르다.

| 곳 | 파일 | 하는 일 | 색 규약 |
|---|---|---|---|
| 엔진 공용 후처리 | `engine/render/postProcess.ts`, `graphics.ts`의 `PostProcess`, `setPostProcess` | 메인 패스를 MSAA 4 렌더 타깃에 그리고, 콘텐츠의 조각 셰이더 **하나**로 화면에 옮긴다. 밉맵은 고를 수 있다. 깊이 텍스처는 없다 | 렌더 타깃에 sRGB 출력값을 담고 그대로 낸다 |
| 초원 렌즈 | `content/meadow/graphics/lensGraphics.ts`, `shaders/lens.frag` | 배럴 왜곡, 색 번짐, 젖은 렌즈 흐림(밉맵), 렌즈 빗방울(Élie Michel, CC BY 3.0)을 셰이더 하나에서 한다 | sRGB 값 그대로 섞는다 (밉맵 평균도 sRGB) |
| 초원 캠코더 층 | `graphics/camcorderLayer.ts`, `shaders/camcorder.frag` | `overlay` 층이다. 장면을 읽지 않고 혼합만으로 바랜 색·비네트·주사선·밝기 떨림·트래킹 띠·그레인과 HUD를 덧입힌다. 번개 밝기(`uExposure`)는 HUD 노출 눈금의 삼각형 자리에만 쓴다 | 화면 출력값 기준 |
| 메인 페이지 DOF | `home/handheld/graphics/depthOfField.ts` | 엔진 없이 자체 렌더 타깃(MSAA 4 + 깊이 텍스처)에 그리고 72표본 모으기 보케 흐림을 건다. 내장 재질에 sRGB 고침(`writeSrgbToTarget`)을 단다. 알파는 1로 쓴다 | 표본마다 sRGB → 선형으로 풀어 섞고 sRGB로 낸다 |
| 메인 페이지 빛줄기 | `home/handheld/graphics/godRays.ts` | DOF의 `overlay`로 끼어, 깊이로 절반 크기 Half-float 그림을 레이마칭해 흐린 장면에 더한다 | 선형 |

문제:

- 두 경로가 서로를 쓸 수 없다. `home/`은 엔진을 가져오지 못하고(`layers.test.ts`), 엔진 후처리는 셰이더 하나뿐이고 깊이를 주지 않는다.
- 색 공간을 모듈마다 따로 챙긴다. 빠뜨리면 화면이 어둡거나 밝아진다. 렌즈 흐림의 밉맵은 sRGB 값을 평균해 밝은 곳이 어두워진다.
- DOF·빛줄기 값은 코드 상수라 편집기에서 바꿀 수 없다 (`rules/shading.md`의 "조절 값은 튜닝으로"와 어긋남).

## 3. 목표와 범위

**목표**

- 공용 인터페이스 `ScreenPass`와 실행기 `ScreenPassChain`을 `lib/shading/post/`에 둔다. 엔진, 메인 페이지, (나중에) 미니 게임이 같은 것을 쓴다.
- 지금 효과 다섯 묶음을 모듈로 옮긴다: 피사계 심도, 부피 빛줄기, 렌즈 왜곡, 젖은 렌즈, 필름 룩(그레인·주사선·비네트·바랜 색·떨림·트래킹 띠).
- 모듈 사이에는 선형 Half-float을 넘기고, 색 변환은 체인이 맡는다.
- 모듈 값을 튜닝 스키마로 밝히고, 편집기에서 모듈을 켜고 끌 수 있게 한다.

**범위 아님 (P4, P11)**

- 새 효과(블룸, LUT 색 보정, SSAO 등). 이 구조가 받을 수 있는지만 "8. 넓히기"에서 확인한다. 블룸은 다음 작업이다.
- 미니 게임에 붙이기. 엔진 없이 쓸 수 있게 열어 두기만 한다.
- 편집기에서 순서 바꾸기. 순서는 콘텐츠 코드가 정한다.
- 엔진·PBR 셰이더의 출력 규약(sRGB 직접 쓰기) 바꾸기.
- 범용 그래프(여러 입력·출력을 잇는 노드). 체인은 한 줄이다.

## 4. 설계

### 4.1 자리 (P1)

- `src/lib/shading/post/`에 둔다. `lib/shading/`은 three.js를 가져와도 되고 누구나 가져올 수 있으므로 레이어 규칙(`layers.test.ts`)을 바꾸지 않는다.
- 공용 GLSL 조각은 `lib/shading/chunks/`에 `screenPass` 조각으로 더하고 `#include <shading/screenPass>`로 쓴다. 조각 규칙(함수만, 선언 없음)에 맞춰 입출력 함수는 체인이 넣는 머리말(uniform 선언)과 나눈다.
- 파일(제안):

| 파일 | 내용 |
|---|---|
| `post/screenPass.ts` | `ScreenPass`, `PassContext`, `PassKind` 타입 |
| `post/chain.ts` | `ScreenPassChain` (렌더 타깃, 핑퐁, 순서 검사, 입구·출구 변환, 덧입히기 단계) |
| `post/fullscreen.ts` | 화면을 덮는 삼각형, 공통 정점 셰이더, `createPassMaterial` |
| `post/srgbTarget.ts` | 내장 재질의 sRGB 고침 (`depthOfField.ts`의 `writeSrgbToTarget`을 옮김) |
| `post/passes/<이름>/` | 모듈마다 `index.ts`(만들기, 튜닝 조각), `*.frag` |
| `post/post.test.ts` | 순서 검사, 체인 구성, 조각·uniform 일치, 순수 계산 함수 |

### 4.2 색 공간과 데이터 흐름 (P2)

```
메인 패스: MSAA 4, RGBA8, sRGB 출력값 (엔진·PBR 셰이더는 그대로)
           깊이 텍스처는 needsDepth 모듈이 있을 때만
  → 선형 모듈 1 … N  (선형 Half-float 핑퐁 타깃 2장, MSAA 없음)
       첫 모듈은 메인 타깃을 sRGB 풀기로 읽고, 마지막 모듈은 sRGB로 묶어 캔버스에 쓴다
  → 덧입히기 모듈 (화면 출력값 기준, 장면을 읽지 않고 혼합만)
  → overlay 층 (HUD), YouTube 영상 화면
```

- **모듈은 색 공간을 모른다.** 모든 선형 모듈은 입력을 `screenRead(uv)` / `screenReadLod(uv, lod)`로 읽고 `screenWrite(color)`로 쓴다. 체인이 uniform `uInputSrgb`, `uOutputSrgb`(0 또는 1)로 풀기·묶기를 켠다. 따로 변환 패스를 두지 않는다.
  - 첫 모듈: `uInputSrgb = 1` (메인 타깃은 sRGB 값)
  - 마지막 모듈: `uOutputSrgb = 1` (캔버스)
  - 가운데: 둘 다 0
- **입구 변환 패스는 한 경우만 넣는다.** 첫 모듈이 `needsMipmaps`면 sRGB 값의 밉맵 평균이 틀리므로, 체인이 메인 타깃을 선형 Half-float로 옮기는 패스 하나를 앞에 넣는다.
- **모듈이 없으면** 지금처럼 렌더 타깃 없이 캔버스에 바로 그린다. 비용이 0이다.
- **Half-float 타깃을 못 만드는 기기:** `EXT_color_buffer_float`나 `EXT_color_buffer_half_float`가 없으면 핑퐁 타깃을 RGBA8로 만들고 모든 모듈에 `uInputSrgb = uOutputSrgb = 1`을 준다. 모듈 셰이더는 그대로이고 정밀도만 8비트 sRGB로 내려간다. 1을 넘는 값이 필요한 모듈은 `needsHdr`를 밝히고 이때 꺼진다 (지금 모듈 중에는 없음).
- **덧입히기 모듈**은 출구 뒤라 화면 출력값 기준이다. 그레인 세기("화면 출력값에 더하고 빼는 최대치")처럼 지금 튜닝 값이 sRGB 기준인 효과는 여기에 두어 값을 다시 맞추지 않는다.

### 4.3 인터페이스

```ts
/** 모듈 종류. linear: 입력을 읽어 선형으로 쓴다. display: 출구 뒤에서 혼합만 한다 (입력을 읽지 않음). */
type PassKind = 'linear' | 'display';

interface ScreenPass {
  readonly name: string;                 // 튜닝 페이지, 오류 메시지에 쓴다
  readonly kind: PassKind;
  readonly needsDepth?: boolean;         // 메인 타깃에 DepthTexture를 붙인다
  readonly needsMipmaps?: boolean;       // 입력에 밉맵을 만든다 (linear만)
  readonly warps?: boolean;              // 화면 좌표를 휜다. 뒤에 needsDepth 모듈이 오면 안 된다
  readonly needsHdr?: boolean;           // 1을 넘는 값이 필요하다. Half-float 없으면 꺼진다
  enabled: boolean;                      // 꺼지면 체인이 건너뛴다 (튜닝 bool과 잇는다)
  /** 크기가 바뀔 때. 내부 렌더 타깃(절반 크기 등)을 맞춘다. */
  resize?(width: number, height: number): void;
  /** 한 번 그린다. linear는 input을 읽어 output에 쓰고, display는 캔버스에 혼합한다. */
  render(ctx: PassContext, input: Texture | null, output: WebGLRenderTarget | null): void;
  dispose(): void;
}

interface PassContext {
  readonly renderer: WebGLRenderer;
  readonly size: Vector2;                 // 그리기 버퍼 픽셀
  readonly depth: DepthTexture | null;    // 메인 패스 깊이 (needsDepth 모듈이 있을 때)
  readonly camera: {
    near: number; far: number;
    projectionInverse: Matrix4; matrixWorld: Matrix4;
  };
  readonly inputSrgb: boolean;            // 체인이 정함, 모듈은 uniform으로 넘기기만 한다
  readonly outputSrgb: boolean;
}

class ScreenPassChain {
  constructor(passes: readonly ScreenPass[]);   // 순서 검사 (4.5)
  setPasses(passes: readonly ScreenPass[]): void;
  /** 메인 패스를 그릴 타깃. 켜진 linear 모듈이 없으면 null(캔버스). */
  begin(renderer: WebGLRenderer): WebGLRenderTarget | null;
  /** linear 모듈 → 출구 → display 모듈. 끝나면 캔버스가 그려져 있다. */
  end(renderer: WebGLRenderer, camera: PerspectiveCamera): void;
  dispose(): void;
}
```

- 모듈이 쓰는 셰이더는 `createPassMaterial(fragment, uniforms)`로 만든다. 공통 정점 셰이더(`vUv`), `uInputSrgb`/`uOutputSrgb`, `uResolution`을 넣고 `resolveShading`으로 조각을 푼다. 모듈은 `render`에서 자기 uniform을 채우고 `renderer.render`만 부른다.
- 모듈 안에서 렌더 타깃을 여러 장 써도 된다 (빛줄기의 절반 크기 그림, 앞으로 블룸의 줄인 단계들). 체인은 입력 하나와 출력 하나만 본다.
- 씬마다 다른 입력(초점 거리, 빛 상자, 마스크, 시간)은 모듈의 메서드로 콘텐츠가 넣는다. 모듈은 콘텐츠를 모른다.
- **모듈을 누가 지우나 (2026-12-02 검토):**
  - 체인은 모듈을 빌려 쓰기만 한다. `ScreenPassChain.dispose`는 자기 타깃(메인, 핑퐁, 입구 변환)과 전체 화면 삼각형만 지운다. `setPasses`로 목록을 바꿀 때도 빠진 모듈을 지우지 않는다.
  - 모듈은 만든 쪽이 `dispose`한다. 그래서 한 모듈을 여러 체인에 번갈아 넣거나, 꺼 두었다가 다시 쓸 수 있다.
  - 예외는 엔진이다. `Graphics.setScreenPasses`로 넘긴 모듈은 엔진이 맡는다. 다음 `setScreenPasses`로 바꿀 때와 씬을 바꿀 때(`resetContent`) 엔진이 그 모듈들의 `dispose`를 부른다. 지금 `setPostProcess`가 `PostProcess.dispose`를 부르는 것과 같아서, 콘텐츠(초원)는 지금처럼 지우기를 챙기지 않아도 된다.
- **원본 장면 읽기(`ctx.scene`)는 두지 않는다.** 지금 모듈 중 필요한 것이 없다 (4.6의 렌즈 참고). 필요해지면 핑퐁 밖에 세 번째 타깃을 두는 식으로 넓힌다.

### 4.4 체인 실행

1. `begin`: 그리기 버퍼 크기를 읽어 메인 타깃(MSAA 4, 필요하면 DepthTexture)과 핑퐁 타깃 2장을 맞춘다. 모듈의 `resize`를 부른다. 메인 타깃을 돌려준다.
2. 호출하는 쪽이 메인 패스를 그 타깃에 그린다.
3. `end`:
   1. 켜진 linear 모듈을 차례로 그린다. 입력은 앞 모듈의 출력(첫 모듈은 메인 타깃, 또는 4.2의 입구 변환 결과)이다. 다음 모듈이 `needsMipmaps`면 그 입력의 밉맵을 만든다.
   2. 마지막 linear 모듈은 `output = null`(캔버스)과 `outputSrgb = true`로 그린다.
   3. 켜진 display 모듈을 캔버스에 혼합한다.
4. 켜진 linear 모듈이 없으면 `begin`이 `null`을 돌려주고, `end`는 display 모듈만 그린다.

**캔버스 안티에일리어싱:** 메인 타깃의 MSAA가 맡는다. 체인을 쓰는 곳은 캔버스 `antialias`를 끈다 (지금 메인 페이지와 같다). 엔진은 지금처럼 켠 채로 두고, 후처리가 있을 때만 메인 타깃 MSAA를 쓴다.

### 4.5 순서 검사 (P7)

`ScreenPassChain`이 만들 때와 `setPasses`에서 검사하고, 어기면 **오류를 던진다**.

- `warps` 모듈 뒤에 `needsDepth` 모듈이 오면 오류다. 휜 화면과 깊이 텍스처의 자리가 어긋난다.
- `display` 모듈이 `linear` 모듈보다 앞에 있으면 오류다. 덧입히기는 출구 뒤에서만 한다.
- 같은 모듈 객체를 두 번 넣으면 오류다 (내부 타깃을 함께 쓰게 된다).

켜고 끄기(`enabled`)로 순서가 바뀌지는 않으므로 검사는 켜짐과 상관없이 전체 목록으로 한다.

### 4.6 알파 규약

엔진은 캔버스 알파로 YouTube 영상 화면에 구멍을 낸다. 그래서:

- linear 모듈은 **가운데 픽셀의 입력 알파를 그대로** 쓴다. 흐림이나 왜곡을 해도 알파는 섞지 않는다.
- display 모듈은 알파를 바꾸지 않는 혼합(`blendSrcAlpha: Zero`, `blendDstAlpha: One`)으로 그린다. 지금 캠코더 층과 같다.
- 지금 DOF는 알파를 1로 쓴다. 옮기면서 입력 알파를 쓰게 고친다. 메인 페이지에는 영상 구멍이 없어 화면 차이는 없다.
- 영상 구멍 둘레가 흐려지거나 휘면 구멍(알파)과 색이 조금 어긋난다. 지금 렌즈 왜곡도 같아서 이 작업에서 고치지 않는다.

### 4.7 엔진 어댑터 (P3)

- `Graphics.setPostProcess(post)`를 `Graphics.setScreenPasses(passes: readonly ScreenPass[])`로 바꾼다. 빈 배열이면 끈다. 씬을 바꾸면 지금처럼 꺼진다 (`resetContent`).
- `engine/render/postProcess.ts`의 `PostProcessPass`와 `PostProcess` 타입은 지운다. 쓰는 곳이 초원 하나뿐이라 옛 API를 남기지 않는다.
- 렌더러는 `post.begin`/`post.draw` 자리에서 `chain.begin`/`chain.end`를 부르고, 엔진 카메라(three `PerspectiveCamera`)를 넘긴다. 배경 지우기 색을 선형인 척 넘기는 꾀는 그대로 둔다 (메인 타깃 규약이 같다).
- `RenderLayer.overlay`는 그대로 둔다. `end` 뒤(덧입히기 모듈 다음)에 깊이를 지우고 그린다.

### 4.8 메인 페이지

- `handheldView.ts`가 `ScreenPassChain`을 직접 만든다: `[dof, lightShafts]`. 매 프레임 `chain.begin` → `renderer.render(scene, camera)` → `chain.end`.
- 초점 구간 계산(게임기 꼭짓점 `outline`을 카메라 시선으로 재고 `focusSpread`로 줄이기)은 메인 페이지에 남기고, 결과 거리만 `dof.setFocus(near, far)`로 넘긴다. 정면샷의 `blurScale`도 `dof.setBlurScale`로 넘긴다.
- 빛 상자 행렬, 상자 범위, 빛 가림 그림(`windowLightMask`)과 그 행렬, 햇빛 색은 `createLightShafts({ ... })`로 넘긴다. `GOD_RAYS`, `DUSK`, `windowLight`는 메인 페이지에 남는다.
- 내장 재질 sRGB 고침은 `lib/shading/post/srgbTarget.ts`의 `writeSrgbToTarget(scene)`을 부른다. "체인보다 먼저 장면에 넣은 재질만 고쳐진다"는 주의를 함께 옮긴다.
- 먼지(`dustMotes`)의 깊이 쓰기, 옅은 픽셀 버리기, 초점 거리 페이드는 그대로 둔다. DOF 모듈의 흐림 규칙이 같으면 그대로 맞는다.

### 4.9 튜닝과 편집기 (P8, P9)

- 모듈마다 튜닝 조각을 내보낸다: `dofParams`, `lightShaftParams`, `lensDistortionParams`, `wetLensParams`, `filmLookParams`. 각 조각에는 `enabled: { type: 'bool' }`이 들어 있다. 콘텐츠는 자기 `tuning.ts`에 셰이더 한 장으로 넣는다 (페이지 이름 = 모듈 이름).
- 콘텐츠는 프레임마다 튜닝 값을 모듈에 옮긴다 (`pass.enabled`, uniform). 이 방식은 지금 `LensPostProcess.setTime`과 같다.
- 편집기는 이렇게 다룬다 (P8 (b)).
  - 값과 켜고 끄기는 지금 편집기로 그대로 된다 (bool 칸).
  - 순서 바꾸기는 하지 않는다.
- 초원: 지금 `lens` 페이지를 `lensDistortion`과 `wetLens`로 나누고, `camcorder` 페이지의 화면 값(그레인~떨림)을 `filmLook`으로 옮긴다. 키 이름을 바꾸면 사용자 브라우저에 기억된 값(로컬)이 사라진다. 그러니 옛 키가 남은 `tuning.json`은 옮기기 규칙을 두거나, 기본값이 같다는 것을 확인하고 받아들인다 (단계 2에서 정한다).
- **메인 페이지 (P9, 이번에 튜닝으로 옮김):** 메인 페이지에는 지금 튜닝 파일이 없다. `src/home/handheld/tuning.ts`(`defineTuning('home', ...)`)와 `tuning.json`을 새로 만들어 `dof`, `lightShafts` 페이지를 둔다. 기본값은 지금 `DEPTH_OF_FIELD`, `GOD_RAYS` 상수와 같게 해 화면을 바꾸지 않는다. 편집기는 지금 콘텐츠 주소(`?scene=`, `?game=`)에서만 열린다. 그래서 **메인 페이지에서 편집기를 여는 일은 따로 확인한다** (단계 3에서 편집기가 콘텐츠 id `home`을 받을 수 있는지 보고, 크면 따로 작업으로 나눈다). 그 전까지는 `tuning.json`을 손으로 고치거나 배포 사이트의 ⚙ 설정 버튼 경로가 되는지 본다.
- `rules/shading.md`의 "튜닝으로 옮긴 콘텐츠" 목록에 메인 페이지를 더한다.

## 5. 모듈 목록

| 모듈 | 종류 | 성질 | 옮겨 오는 곳 | 입력(콘텐츠가 넣음) | 튜닝 값 |
|---|---|---|---|---|---|
| `dof` | linear | needsDepth | `depthOfField.ts` | `setFocus(near, far)`, `setBlurScale` | `aperture`, `maxRadius`, `samples`(reload) |
| `lightShafts` | linear | needsDepth, 내부 절반 크기 Half-float 타깃 | `godRays.ts` | 상자 행렬·범위, 마스크와 행렬, 빛 색 | `density`, `edgeFade`, `floorBoost`, `steps`(reload), `resolution`(reload) |
| `lensDistortion` | linear | warps | `lens.frag`의 `lensColor` | (없음) | `edge`, `chroma` |
| `wetLens` | linear | warps, needsMipmaps | `lens.frag`의 빗방울·흐림 | `setTime`, 노이즈 텍스처(모듈이 만듦) | `blur`, `density`, `layers`, `chance`, `refraction` |
| `filmLook` | display | | `camcorder.frag`의 화면 효과 | `setClock` (실제 시계, 일시 정지해도 흐름) | `grain`, `grainPixels`, `scanline`, `scanlineHeight`, `vignette`, `washColor`, `washAmount`, `flicker`, `tracking`, `trackingSpeed` |

- **빛줄기를 DOF와 떼기:** 지금은 흐린 장면(선형)에 빛줄기 그림을 더하고 sRGB로 묶는다. 같은 일을 "DOF → `lightShafts`(빛 그림을 그려 입력에 더함)" 순서가 한다. 결과는 같다. 빛줄기는 DOF 뒤에 두어야 지금처럼 흐려지지 않는다. 두 모듈 모두 `needsDepth`이고 `warps`가 아니라 순서 검사에 걸리지 않는다.
- **렌즈를 둘로 나누기 (P5):** `wetLens`는 `lensDistortion`이 이미 휜 화면을 입력으로 읽는다.
  - 빗방울 안: 지금은 `lensColor(u - 비낌, 0)`을 읽는다. 나눈 뒤에는 휜 화면을 `u - 비낌`에서 읽는다. **값이 같다.**
  - 방울 밖 흐림: 지금은 "원본 밉맵을 휜 좌표로" 읽는다. 나눈 뒤에는 "휜 화면의 밉맵"을 읽는다. 가장자리에서 아주 조금 다르다. 또 밉맵이 선형 평균이 되어 밝은 곳(번개)이 흐려질 때 조금 더 밝게 남는다.
  - 출처 주석(Élie Michel, CC BY 3.0, Shadertoy ldSBWW)은 `wetLens` 셰이더로 옮긴다.
- **필름 룩 (P6):** 바랜 색·비네트·주사선·밝기 떨림·트래킹 띠·그레인을 `filmLook`으로 옮긴다. 캠코더 층에는 HUD(모서리 테, 조준, 노출 눈금, 녹화 시간, REC, 배터리, 글자)만 남긴다.
  - **번개 노출은 옮기지 않는다 (2026-12-02 검토):** `camcorder.frag`에서 `uExposure × uExposureKick`은 HUD 노출 눈금의 삼각형 높이에만 쓰이고 화면 밝기는 바꾸지 않는다. 그래서 `setExposure`와 튜닝 `exposureKick`은 캠코더(HUD) 층과 `camcorder` 튜닝 페이지에 그대로 남는다. `filmLook`은 번개를 모른다.
  - **HUD 단위에서 떼기 (2026-12-02 검토):** 지금 주사선 간격은 `max(2, 2.5 × uUnit)` 픽셀이다. `uUnit`은 HUD 기준 화면(`CAMCORDER.designSize` 1280 × 720)에서 나온 HUD 단위다. `filmLook`은 HUD를 모르므로 단위를 해상도에서 직접 구한다. 지금 `hudUnit`은 `min(화면 폭 / 1280, 화면 높이 / 720)`이다. `filmLook`은 기준 화면 크기를 튜닝 `scanlineHeight`(기준 높이, 기본 720)로 받고, 기준 폭은 16:9로 셈한다(높이 × 16 / 9). 단위는 `min(화면 폭 / 기준 폭, 화면 높이 / 기준 높이)`이다. 기본값이면 지금과 같은 값이 나온다.
  - **트래킹 띠 (2026-12-02 검토):** 위로 천천히 흘러가는 희미한 트래킹 띠가 있다. 세기 0.06, 빠르기 0.06(화면 높이/초), 띠 폭 0.012가 GLSL에 박혀 있다. 이 띠도 `filmLook`으로 옮기고, 세기는 `tracking`, 빠르기는 `trackingSpeed`라는 튜닝 값으로 밝힌다 ([rules/shading.md](../rules/shading.md)의 "조절 값은 튜닝으로"). 기본값은 지금 값과 같게 둔다. 띠 폭은 모양 상수라 그대로 둔다.
- 초원 체인: `[lensDistortion, wetLens, filmLook]`. 메인 페이지 체인: `[dof, lightShafts]`.

## 6. 단계

각 단계는 작업 브랜치 하나로 하고, 끝나면 `main`에 병합한다.

| 단계 | 할 일 | 화면 | 테스트 |
|---|---|---|---|
| 0 | 이 계획서 (`docs/screen-pass-plan`) | 그대로 | `test:only shared` |
| 1 | `lib/shading/post/`: 타입, 체인, 전체 화면 재질, `screenPass` 조각, 순서 검사, Half-float 대체, `srgbTarget`. 모듈 없이 "그대로 옮기기" 시험 모듈로 검사한다 | 그대로 (아직 아무도 안 씀) | `test:only shared` |
| 2 | 엔진 어댑터(`setScreenPasses`, `postProcess.ts` 지움)와 초원: `lensDistortion`, `wetLens`, `filmLook` 모듈, 캠코더 층은 HUD만, 튜닝 페이지 나누기 | 초원 렌즈 흐림이 조금 바뀜 (P10) | `npm test` (엔진·lib·초원) |
| 3 | 메인 페이지: `dof`, `lightShafts` 모듈, `handheldView`가 체인 사용, `home/handheld/tuning.ts`, 편집기가 메인 페이지를 받을 수 있는지 확인 | 알파 외엔 같아야 함 | `npm test` (lib·home) |
| 4 | 문서: `analysis/screenPass.md`(구조, 새 모듈 추가 절차), `rules/shading.md`에 "후처리는 체인 모듈로" 규칙, `meadow.md`·`home.md`·`architecture.md`·`threejs.md` 고치기, 색인. 이 계획서 상태를 완료로 | 그대로 | `test:only shared` |

- 단계 2와 3은 서로 다른 파일을 고치므로 단계 1이 병합된 뒤 나란히 해도 된다. 두 단계 모두 `lib/shading/post/passes/` 아래에 자기 모듈 폴더만 더한다.
- **체인 본체를 고쳐야 할 때 (2026-12-02 검토):** 단계 2나 3을 하다가 체인 본체(`chain.ts`, `screenPass.ts`, `fullscreen.ts`, `screenPass` 조각)의 버그를 찾거나 인터페이스를 바꿔야 하면, 그 고침을 모듈 작업에 섞지 않는다. 따로 브랜치(`fix/screen-pass-chain-…`)로 먼저 `main`에 병합하고, 진행 중인 다른 단계 브랜치는 `main`을 받아 이어 간다. 두 단계가 같은 본체 파일을 서로 다르게 고쳐 병합 때 부딪히는 것을 막는다.
- **엔진 API 변경과 초원 옮기기는 같은 단계(2)에서 한다.** 따로 하면 그 사이에 초원 렌즈가 깨진다.

## 7. 확인과 리소스 (P10)

- **화면 비교:** 단계 2·3마다 옮기기 전과 후의 같은 장면을 같은 크기로 찍어 비교한다. 비교 기준은 이렇다.
  - 초원: 렌즈 흐림 차이(4.2, 5)만 허용한다.
  - 메인 페이지: 차이가 없어야 한다.
  - 둘 다 차이가 난 곳과 까닭을 해당 분석 문서에 적는다.
- **미리 보기 다시 찍기:** 화면이 바뀐 콘텐츠는 같은 작업에서 미리 보기를 다시 찍어 확정하고(`preview/meadow`), `contents.json`의 `updated`를 고친다. 메인 페이지가 조금이라도 바뀌면 `handheld/boot-shot`(빛줄기가 들어 있음, 먼지는 없음)을 다시 찍는다. 절차는 [analysis/home.md](../analysis/home.md)의 "미리 보기 최신화"와 "다시 찍기"에 있다.
- **성능:** 초원은 화면 전체 패스가 1번에서 2번으로 는다 (`lensDistortion`, `wetLens`). `filmLook`은 지금 캠코더 층처럼 혼합 한 번이다. 메인 페이지는 화면 전체 패스가 1번에서 2번으로 늘고, 절반 크기 빛 그림은 그대로다. 늘어나는 까닭은 이렇다 (2026-12-02 검토). 지금은 DOF 셰이더가 흐린 색에 빛 그림(`uOverlay`)을 한 번 더 읽어 더하므로 더하기가 거의 공짜다. 나누면 `lightShafts`가 DOF 결과를 화면 전체에서 다시 읽고 빛 그림을 더해 쓰는 패스가 하나 생긴다. 휴대폰 크기(375 × 812)와 데스크톱에서 프레임 시간을 단계 전후로 재어 분석 문서에 적는다. 많이 느려지면 "선형 모듈 합치기"(아래 위험)를 그 단계에서 한다.
- **파일 리소스:** 새로 필요한 파일은 없다. 노이즈(`DataTexture`), 빛 가림 그림(`CanvasTexture`), 검은 점은 지금처럼 코드로 만든다.

## 8. 넓히기 (이번 범위 아님)

이 구조가 앞으로의 효과를 받을 수 있는지 확인해 둔다.

| 효과 | 들어가는 자리 | 필요한 것 |
|---|---|---|
| 블룸 | linear, `needsHdr` | 모듈 안 줄인 단계 타깃 여러 장 (4.3에서 허용). 메인 타깃이 8비트라 장면 자체의 1 넘는 빛은 없다. 밝기 임계값으로 뽑는다 |
| LUT 색 보정 | display 또는 출구 바로 앞 linear | 3D 텍스처 또는 펼친 2D LUT 리소스 (R2) |
| 픽셀화, 디더링 | linear, `warps` 아님 | 없음 |
| 크로매틱 글리치, 화면 흔들림 | linear, `warps` | 없음 |
| SSAO | linear, `needsDepth` | 법선이 없으면 깊이로 추정. 메인 패스 법선 타깃은 범위 밖 |

## 9. 결정 (2026-12-02 사용자가 정함)

| # | 결정 | 정한 것 |
|---|---|---|
| P1 | 모듈 자리 | `lib/shading/post/` (레이어 규칙 그대로) |
| P2 | 모듈 사이 색 | 선형 Half-float. 체인 입구·출구에서 변환하고, 화면 출력값 기준 효과는 출구 뒤 덧입히기로 |
| P3 | 엔진 API | `setPostProcess`를 `setScreenPasses`로 바꾸고 초원을 같이 고친다. 옛 API는 남기지 않는다 |
| P4 | 미니 게임 | 엔진 없이 쓸 수 있게 열어 두기만 한다. 이번에 붙이지 않는다 |
| P5 | 렌즈 나누기 | 왜곡(색 번짐 포함)과 젖은 렌즈(흐림 + 빗방울) 둘 |
| P6 | 그레인 등 | 덧입히기 모듈 `filmLook`으로 떼고, HUD만 초원 캠코더 층에 남긴다 |
| P7 | 순서 검사 | 잘못된 순서는 오류 |
| P8 | 편집기 범위 | 값과 모듈 켜고 끄기. 순서 바꾸기는 하지 않는다 |
| P9 | DOF·빛줄기 값 | 이번에 튜닝으로 옮긴다. 메인 페이지에서 편집기 열기는 단계 3에서 확인한다 |
| P10 | 화면 동일성 | 작은 차이는 허용하되 차이가 난 곳과 까닭을 적는다 |
| P11 | 새 효과 | 넣지 않는다. 블룸은 다음 작업 |

## 10. 위험

- **패스 수:** 모듈을 잘게 나눌수록 화면 전체를 그리는 횟수가 는다. 가벼운 linear 모듈(왜곡, 픽셀화처럼 한 번 읽는 것)이 이어지면, 체인이 셰이더를 이어 붙여 한 패스로 합치는 최적화가 필요할 수 있다. 지금은 하지 않고 성능을 잰 뒤 정한다. 합친다면 첫 후보는 메인 페이지의 `dof` + `lightShafts`다. 지금 코드가 이미 한 패스로 하고 있어 되돌리기 쉽고, 메인 페이지는 첫 화면이라 휴대폰에서 가장 자주 그려진다. 이때도 두 모듈과 튜닝 페이지는 나눈 채로 두고, 체인이 "다음 모듈의 더할 그림을 받는" 꼴로 한 셰이더에서 그린다.
- **MSAA와 깊이 텍스처:** MSAA 타깃의 깊이 텍스처는 three.js가 풀어 준다 (메인 페이지가 지금 쓰고 있음). 엔진 메인 타깃에도 붙이면 깊이 풀기 비용이 는다. 그래서 `needsDepth` 모듈이 있을 때만 붙인다.
- **튜닝 키 이름 변경:** 초원의 `lens`, `camcorder` 페이지를 나누면 배포 사이트 사용자가 브라우저에 기억해 둔 값이 맞지 않게 된다. 이 값은 `local.ts`가 모르는 키로 버린다. 단계 2에서 옛 키 옮기기를 둘지 정한다.
- **메인 페이지 편집기:** 편집기를 메인 페이지에 붙이는 일이 생각보다 크면 P9의 "편집기에서 바꿀 수 있게"는 다음 작업으로 미룬다. 값은 튜닝 파일에 들어가므로 손으로는 바꿀 수 있다.
