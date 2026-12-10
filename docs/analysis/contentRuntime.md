# 콘텐츠 실행 구조 결정 기록

씬, 미니 게임, 메인 페이지가 서로 다른 실행 틀에서 돌던 구조를 **실행 틀(`src/runtime/`) 하나 위에서 콘텐츠가 모듈(그래픽 공간·조작·상호작용·시뮬레이션·길잡이)을 골라 조합하는 구조**로 옮겼다 (2026-12-10, 단계 1~7). 이 문서에는 그때 정한 것과 남은 일을 남긴다. 지금 구조는 [architecture.md](architecture.md), 메인 페이지는 [home.md](home.md)에 있다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조"
- **계획서:** 단계 7에서 지웠다. 읽으려면 `git show 1964139:docs/plans/contentRuntime.md` (평가 근거, 게임이 있던 때의 중복 표, 단계별 초안)

## 요청 (2026-12-10 사용자)

1. 씬과 미니 게임은 모두 3D/2D 공간을 실시간 루프로 시뮬레이션하는 콘텐츠다. 다른 것은 플레이하는 방식뿐이다. 콘텐츠는 그래픽 공간에 조작, 상호작용, 시뮬레이션 모듈이 합쳐져 만들어져야 한다.
2. 주소 `?scene=`·`?game=`은 하나로 통일한다.
3. 메인 페이지도 같은 구조다. 다른 콘텐츠로 가는 링크 지도를 가진 진입 콘텐츠일 뿐이고, 다른 콘텐츠에는 메인으로 돌아가는 장치가 들어간다.

평가: 나눔의 기준이 "이동·시점 조작을 쓰는가"(플레이 방식)라서 실행 틀이 셋이었고, 게임이 있던 때(`492373c`)는 고리·고정 간격·놀이 상태·입력·카메라·렌더러·돌아가기를 게임마다 다시 만들었다. 미니 게임이 하나도 없던 때라 합치기 가장 싼 때였다.

## 단계

| 단계 | 한 것 | 반영 |
|---|---|---|
| 1 | 빈 미니 게임 계층(`src/games/`, `?game=`, `lib/gameShell/`)을 걷었다 ([architecture.md](architecture.md) "걷은 미니 게임 계층") | `7cad6c5` 전 |
| 2 | `App`에서 조작을 뗐다: 시계, 놀이 상태, 원시 입력과 걷기·나는 조작 모듈, 실패 안내와 시작·멈춤 화면 모듈, 약속 `ContentDefinition`·`ContentInstance` | `7cad6c5` 전 |
| 3 | 아무도 쓰지 않던 엔진 그리기 경로(툰 그리기 목록·그림자·빌보드·CPU 스키닝·영상 화면)를 지웠다 ([architecture.md](architecture.md) "지운 엔진 그리기 경로") | PR #6 |
| 4 | `content/common/`을 `lib/camera/`·`lib/character/`·`lib/tv/`로, 수학·충돌을 `lib/math/`·`lib/physics/`로 | PR #7 |
| 5 | `src/engine/` → `src/runtime/`, 주소 `?content=<id>` 하나 ([architecture.md](architecture.md) "주소") | PR #8 |
| 6 | 메인 페이지를 진입 콘텐츠 `home`으로, 등록부 지연 내려받기, 길잡이 모듈, 숨긴 보기 지우기 ([home.md](home.md) "흐름") | PR #9 |
| 7 | 문서를 새 구조로 고치고 계획서를 지웠다 (이 문서) | |

단계마다 보이는 모습과 놀이는 바꾸지 않았다 (`contents.json`의 `updated`도 그대로).

## 결정

| 번호 | 물음 | 정한 것 (2026-12-10 사용자) |
|---|---|---|
| R1 | 폴더 | 콘텐츠는 `content/<id>` 하나. 메인 페이지는 아직 `src/home/` (아래 "남은 일") |
| R2 | 주소 | `?content=<id>` 하나 (배치 앱 `layout.html?content=`과 같은 이름). 옛 `?scene=`·`?game=`은 받아서 새 주소로 바꾼다 (밖에 걸린 링크 보호) |
| R3 | 툰 그리기 목록과 그것만 쓰는 엔진 그리기 경로 | 지운다. 처음엔 "선택 모듈로 남긴다"였으나 단계 2 뒤 쓰는 콘텐츠가 없음을 확인하고 바꿨다. 모듈은 처음 필요한 콘텐츠가 만든다 |
| R4 | 시작·멈춤 화면 | 실행 틀은 상태만 갖고, 화면은 콘텐츠가 고르는 모듈 (씬 넷은 `ui/playScreen.ts`, 메인 페이지는 화면 없음) |
| R5 | 메인 페이지 | 진입 콘텐츠로 옮긴다 |
| R6 | 순서 | 1 → 7 |
| R7 | 숨긴 보기(코믹 프레임·카드 목록) | 옮기지 않고 지운다 ([removedContents.md](removedContents.md) "지운 메인 페이지 보기"). 다시 쓰려면 링크 지도 모듈 위에 새로 |

단계 3 전에 정한 것 (2026-12-10 사용자):

1. 공용 콘텐츠(`content/common/`)의 그리기 코드는 함께 지운다. 초원이 쓰는 캐릭터 몸·걸음과 텔레비전 모양은 남긴다.
2. `render(alpha)`는 카메라·빛 `{ camera, environment }`만 돌려준다. `Environment`에서 툰 렌더러만 읽던 `moonColor`, `nightAmbient`, `shadowRadius`, `shadowCenter`, `worldCenter`를 뺀다.
3. `render`가 없는 콘텐츠의 화면: 단계 6에서 "틀의 렌더러에 지금 그리기 그대로"로 정했다. 실행 틀이 `draw?()`를 부르고, 콘텐츠가 실행 틀의 렌더러(`graphics.webgl`)로 직접 그리며, 그릴 것이 없으면 마지막 그림이 남는다.
4. 화면 확인은 로컬 세션에서 한다. 클라우드 PR에는 "로컬 화면 확인 필요"를 적는다.

## 초안과 다르게 한 것

- `ContentInstance`에 `beforeStep?(seconds)`를 더했다. 조작을 고정 걸음 전에 읽어야 옮기기 전과 같은 걸음이 나온다.
- `RuntimeContext`에 `root`·`navigation`을 두지 않았다. 그리는 곳은 `canvas`, 길잡이는 콘텐츠가 고르는 모듈(`lib/linkMap`, `lib/contentFrame`)이다.
- 조작·화면 모듈(`runtime/controls/`, `runtime/ui/playScreen.ts`)은 `lib/`로 올리지 않고 `runtime/` 안에 뒀다. 원시 입력·놀이 상태·화면 카드에 기대기 때문이다.
- `mergeParts`는 텔레비전 부품만 써서 텔레비전 그래픽 파일로 옮겼다. 캔버스 `alpha: true`는 층의 섞임이 달라지지 않게 그대로 둔다.
- 메인 페이지의 로딩 노이즈는 실행 틀·three.js를 받기 전에 `main.ts`가 먼저 띄운다 (`home/bootCover.ts`). 첫 화면이 늦어지지 않게 하려고.
- 콘텐츠가 렌더러를 고른다 (`ContentDefinition.graphics`: `antialias`, `powerPreference`, `optional`). 메인 페이지는 MSAA를 끄고 WebGL2가 없어도 열린다.
- 정리 목록(2026-12-10, 계획 뒤): 씬 셋의 `create`마다 있던 같은 `dispose`(조작·화면 모듈, 튜닝 감시 끊기)를 `RuntimeContext.own`으로 묶었다 (`runtime/owned.ts`). `ContentInstance.dispose`는 없어도 된다. 메인 페이지는 폴더 이동과 부딪히지 않게 그대로 뒀다.

## 남은 일

- **로컬 화면 확인:** 단계 3(씬 넷 전후, Sponza 모델 포함)과 단계 6(메인 페이지, 실제 GPU). 클라우드는 헤드리스 SwiftShader로만 봤고 R2(Sponza 모델·미리 보기 그림)를 받지 못했다. 실제 기기 조작감(포인터 잠금, 휴대폰 조이스틱)도 한 번 본다.
- **메인 페이지 폴더:** `src/home/`을 `content/home/`으로 옮기면 R1과 맞는다. 튜닝 저장 경로, 배치 앱, 도구(`tools/`), 문서의 경로가 많아 따로 한다.
- **새 놀이:** 누르기·칸 꺾기 같은 게임은 콘텐츠 하나로 더하고, 필요한 조작 모듈(칸 꺾기는 `492373c`의 뱀·2048 참고)을 그때 만든다.
