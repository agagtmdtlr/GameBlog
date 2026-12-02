# 스크린 스페이스 후처리 체인 분석

화면 후처리를 모듈(`ScreenPass`)로 나눠 콘텐츠가 순서대로 늘어놓는 `src/lib/shading/post/`의 구조, 쓰는 법, 새 모듈을 더하는 절차를 정리한 문서다.

- **규칙:** [rules/shading.md](../rules/shading.md)의 "후처리는 체인 모듈로", [rules/threejs.md](../rules/threejs.md)
- **계획과 결정:** [plans/screenPass.md](../plans/screenPass.md) (결정 P1~P11, 2026-12-02 완료)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `main` 커밋 `23a0770` (2026-12-02, 단계 3 병합 뒤)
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
| `post/chain.ts` | `ScreenPassChain`(메인 타깃, 사이 타깃 두 자리 × 밉맵 여부, 입구 변환, 덧입히기), 시험용 `createCopyPass` |
| `post/fullscreen.ts` | 화면을 덮는 삼각형 정점 셰이더 `FULLSCREEN_VERTEX`, 모듈 재질 `createPassMaterial(kind, fragment, uniforms)`, 체인 입출력 넣기 `bindPassIO`, 공용 삼각형을 그리는 `FullscreenQuad`, 체인 uniform 이름 `PASS_UNIFORMS` |
| `post/srgbTarget.ts` | `writeSrgbToTargets(root)`, `writeSrgbToTarget(material)`: three.js 내장 재질이 렌더 타깃에도 sRGB 값을 쓰게 고치기 |
| `chunks/screenPass.glsl` | `screenRead(uv)`, `screenReadLod(uv, lod)`, `screenWrite(c)`, `screenDecode(c)` (조각, `#include <shading/screenPass>`) |
| `post/passes/<이름>/` | 모듈 하나: `params.ts`(튜닝 조각, GPU 없이 읽음), `<이름>.frag`, `index.ts`(`create<이름>`) |
| `post/passes/random.ts` | 모듈이 쓰는 고정 시드 난수 `createPassRandom` (`engine/random`과 같은 mulberry32) |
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

### 쓰는 법

엔진 씬은 `Graphics.setScreenPasses([...])`로 넘긴다 (렌더러가 체인을 돌린다, [threejs.md](threejs.md)). 엔진 밖(메인 페이지, 미니 게임)은 체인을 직접 쓴다.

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
| `depthOfField` | linear, `needsDepth` | 매 프레임 `setFocus(near, far)`(선명한 구간, 시선 방향 거리), `setBlurScale` | 메인 페이지 |
| `lightShafts` | linear, `needsDepth` | 만들 때 빛 상자(`box` 물체 좌표의 `min`~`max`), 빛 가림 그림과 행렬, 빛 색(선형) | 메인 페이지 |
| `lensDistortion` | linear, `warps` | 없음 (`lensSourceScale`로 같은 휨을 CPU에서 계산할 수 있다) | 초원 |
| `wetLens` | linear, `warps`, `needsMipmaps` | 매 프레임 `setTime` (Élie Michel의 셰이더를 옮김, CC BY 3.0) | 초원 |
| `filmLook` | display | 매 프레임 `setClock` (그레인·스캔라인·비네트·물빠짐·깜빡임·트래킹 띠, 크기 단위 `filmLookUnit`) | 초원 |

각 모듈의 튜닝 조각(`*_PARAMS`)은 콘텐츠의 `tuning.ts`가 페이지로 넣는다 (초원 `lensDistortion`·`wetLens`·`filmLook`, 메인 페이지 `depthOfField`·`lightShafts`). 표본·걸음 수처럼 셰이더 `#define`으로 굽는 값은 `apply: 'reload'`다.

| 콘텐츠 | 체인 | 자리 |
|---|---|---|
| 초원 | `[lensDistortion, wetLens, filmLook]` | `content/meadow/graphics/screenPasses.ts`, 엔진 `setScreenPasses` ([meadow.md](meadow.md)) |
| 메인 페이지 | `[depthOfField, lightShafts]` | `home/handheld/graphics/screenPasses.ts`, 체인 직접 ([home.md](home.md)) |

## 새 모듈 추가

1. `src/lib/shading/post/passes/<이름>/params.ts`에 튜닝 조각 `<이름>_PARAMS`(`enabled` bool 포함, `satisfies Record<string, Param>`)과 값 타입을 둔다. three.js를 가져오지 않는다.
2. `<이름>.frag`에 셰이더를 쓴다. linear는 자기 uniform 선언과 `main`만 쓰고 `screenRead`로 읽어 `screenWrite`로 낸다. `precision`, `vUv`, `fragColor`, `uInput`, `uInputSrgb`, `uOutputSrgb`, `uResolution`은 `createPassMaterial`이 머리말로 넣으므로 선언하지 않는다. 알파는 가운데 픽셀 것을 그대로 낸다. display는 미리 곱한 색과 덮는 몫을 낸다.
3. `index.ts`에 `create<이름>(values, …)`를 둔다. `createPassMaterial`과 `FullscreenQuad`로 그리고, linear는 `bindPassIO`로 입출력을 넣는다. 성질(`needsDepth`, `warps`, `needsMipmaps`, `needsHdr`)을 정직하게 밝힌다. 순서 검사가 이 값을 믿는다.
4. `passes/index.ts`에서 내보낸다.
5. `post.test.ts`의 "모듈 성질" 목록에 더한다. 계산 함수가 있으면 따로 시험한다.
6. 쓰는 콘텐츠의 `tuning.ts`에 페이지(`files`에 셰이더 경로)를 넣고 `tuning.json`을 고친다.
7. 브라우저에서 콘솔 오류와 화면을 본다. 기존 효과를 옮긴 것이면 옮기기 전과 같은 크기로 찍어 비교한다.
8. 이 문서의 "모듈" 표를 고친다.

## 확인 (2026-12-02, 개발 서버)

| 항목 | 결과 |
|---|---|
| 초원 (1600 × 900, HUD 숨김) | 옮기기 전과 거의 같다. 젖은 렌즈 흐림 속 밝은 곳이 조금 더 밝다 (밉맵을 sRGB가 아니라 선형으로 평균함). 미리 보기를 다시 찍어 확정했다 |
| 메인 페이지 (1280 × 800, 390 × 844, 정면샷 `?capture=boot-shot`) | 옮기기 전과 같다 (먼지 자리만 무작위로 다름). 캔버스 알파는 이제 메인 타깃 것을 그대로 내지만(예전에는 1), 책상이 화면을 다 덮어 투명한 곳이 없다. 정면샷은 다시 찍지 않았다 |

확인하지 않은 것: 프레임 시간. 계획은 단계 전후로 재기로 했으나 재지 않았다. 패스는 초원이 화면 전체 1번 → 2번, 메인 페이지가 1번 → 2번으로 늘었다.

## 남은 일

- 메인 페이지에서 튜닝 편집기 열기: 편집기는 `?scene`·`?game` 주소에서만 켜진다. 메인 페이지 값(`home`)은 지금 `tuning.json`을 손으로 고친다.
- 프레임 시간 재기, 느리면 linear 모듈 합치기 ([계획서](../plans/screenPass.md)의 "위험").
- 블룸·톤 매핑·색 보정 같은 새 모듈 ([계획서](../plans/screenPass.md)의 "넓히기").
