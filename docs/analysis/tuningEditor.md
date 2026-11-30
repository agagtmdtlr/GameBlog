# 셰이더 편집기와 튜닝 분석

콘텐츠(씬·미니 게임)의 보이는 값(셰이더 uniform과 그 값을 만드는 색·세기·크기·거리)을 셰이더 페이지별로 모은 튜닝(`src/lib/tuning/`), 개발 서버에서 그 값을 실시간으로 바꾸고 콘텐츠 폴더의 `tuning.json`에 저장하는 편집기(`src/editor/`)와 저장 경로(`tools/tuning/`)의 구조, 쓰는 법, 새 값을 옮기는 절차를 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조"(튜닝으로 옮기는 값, 가져오기 규칙), [rules/shading.md](../rules/shading.md)의 "조절 값은 튜닝으로"
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `main` 커밋 `ec7c51d` (2026-11-29), 배포 사이트의 설정 버튼은 `feature/live-settings` (2026-11-30). 설계 배경, 결정(D1~D9), 단계마다 옮긴 값과 확인 기록은 개발 계획서 [plans/shaderEditor.md](../plans/shaderEditor.md)에 남아 있다.

## 실행하기

편집기는 개발 서버(`npm run dev`)와 배포 사이트 모두에서 열린다 (2026-11-30 사용자 결정). 둘은 값을 남기는 곳만 다르다: 개발 서버는 **저장**으로 콘텐츠 폴더의 `tuning.json` 파일에, 배포 사이트는 바꾸는 대로 보는 사람의 브라우저에 남긴다 (아래 "배포 사이트의 설정 버튼"). 이 절은 값을 파일에 남기는 개발 서버 쪽 절차다.

### 1. 개발 서버 띄우기

값을 바꿔 **저장**까지 할 생각이면, `main` 폴더가 아니라 작업 브랜치의 워크트리에서 띄운다. 저장은 개발 서버를 띄운 폴더의 `tuning.json`에 쓰이기 때문이다 ([CLAUDE.md](../../CLAUDE.md)의 "브랜치와 커밋"). 보기만 할 거라면 아무 폴더에서 띄워도 된다.

```powershell
git worktree add ../GameBlog-wt/<주제> -b feature/<주제> main
cd ../GameBlog-wt/<주제>
npm ci
npm run dev
```

- `npm ci` 대신 본 폴더의 `node_modules`를 이어 써도 된다 (PowerShell: `cmd /c mklink /J node_modules ..\..\GameBlog\node_modules`). 워크트리를 지우기 전에 `cmd /c rmdir node_modules`로 이음을 먼저 끊는다.
- 터미널에 찍히는 주소(기본 `http://localhost:5173/`)를 연다. 5173을 다른 서버가 쓰고 있으면 Vite가 5174처럼 다음 번호를 고른다.

### 2. 편집기 열기

콘텐츠 위쪽의 설정 버튼(⚙)을 누르거나, 콘텐츠 주소 뒤에 `&edit`를 붙여 연다. 콘텐츠를 연 뒤 `` ` `` 키(숫자 1 왼쪽)를 눌러도 열리고, 다시 누르면 닫힌다.

| 콘텐츠 | 주소 |
|---|---|
| 바람 부는 초원 | `http://localhost:5173/?scene=meadow&edit` |
| 행성 산책 | `http://localhost:5173/?scene=planet&edit` |
| 뱀 | `http://localhost:5173/?game=snake&edit` |
| 타워 뱀 | `http://localhost:5173/?game=tower-snake&edit` |
| 색칠 놀이 | `http://localhost:5173/?game=coloring&edit` |
| 룰렛 체스 | `http://localhost:5173/?game=chess&edit` |
| 어항 | `http://localhost:5173/?game=fishbowl&edit` |

- 특정 셰이더 페이지부터 열려면 `&shader=<페이지 id>`를 더한다 (예: `?scene=meadow&edit&shader=grass`). 넘기다 보면 주소에 저절로 붙으므로, 다시 불러와도 보던 페이지가 뜬다.
- 메인 화면(주소에 아무것도 없음)에는 편집기가 붙지 않는다 (`main.ts`가 씬·미니 게임을 연 뒤에만 불러온다). 2048은 셰이더가 없어 설정 버튼이 숨고, `&edit`로 열면 "페이지 없음"만 보인다.

### 3. 바꾸고 저장하기

1. 오른쪽 패널의 ◀ ▶(또는 `[` `]`)로 셰이더 페이지를 넘기며 값을 바꾼다. 왼쪽 화면에 바로 보인다.
2. **저장**을 누르면 그 콘텐츠의 `tuning.json`에 쓰인다. 패널 바닥의 "저장 폴더"가 작업 워크트리인지 확인한다.
3. `git diff`로 바뀐 값을 보고 커밋한다. 보이는 모습이 바뀌었으면 같은 작업에서 `src/home/contents.json`의 `updated`를 고치고 미리 보기를 다시 찍는다 ("화면 찍기" 단추, [home.md](home.md)의 "미리 보기 최신화").

### 안 될 때

| 증상 | 까닭과 할 일 |
|---|---|
| `&edit`를 붙여도 패널이 안 뜬다 | 메인 화면이다. 주소에 `?scene=`·`?game=`이 있는지 본다 |
| 저장 단추가 없고 "처음대로"만 있다 | 배포 사이트나 `npm run preview`(배포 빌드)로 열었다. 파일에 저장하려면 `npm run dev`로 띄운 주소로 연다 |
| `` ` `` 키가 안 먹는다 | 글 입력칸에 포커스가 있다. 화면을 한 번 누르고 다시 누르거나 `&edit`로 연다 |
| "페이지 없음" | 튜닝이 없는 콘텐츠(2048)이거나 주소의 id가 틀렸다. id는 위 표대로 쓴다 (타워 뱀은 `tower-snake`) |
| 저장했는데 다른 브랜치의 파일이 바뀌었다 | 개발 서버를 다른 폴더에서 띄웠다. 패널 바닥의 저장 폴더를 보고, 작업 워크트리에서 다시 띄운다 |
| 값을 바꿔도 화면이 그대로다 | 다시 불러와야 보이는 `reload` 값이다 (초원 너울 세기, 행성 해 시작 방향, 색칠 놀이 종이·잉크색, 체스 외곽선 두께). 저장한 뒤 "다시 불러오기"를 누른다. 아니면 그 셰이더가 지금 화면에 안 쓰인다 (바로 가기 목록의 `(꺼짐)`) |

## 한눈에

```
src/<content|games>/<이름>/tuning.ts ── 스키마 (셰이더 페이지, 값 종류·범위·기본값·적용 방식)
src/<content|games>/<이름>/tuning.json ─ 값 (저장 대상, 커밋한다)
        │ import
        ▼
src/lib/tuning/ ── defineTuning(): 페이지마다 살아 있는 값 객체 + 바뀜 알림 + 등록부
        ▲                                 ▲
        │ 값 읽기 (uniform, 게터, applyTuning) │ 등록부 읽기, 값 쓰기
콘텐츠 graphics/                     src/editor/ (설정 패널)
                                          │ POST /__tuning/save
                                          ▼
                            tools/tuning/ (Vite 개발 서버 플러그인, 파일 쓰기)
```

- 배포 빌드에서 튜닝은 JSON을 읽은 값에 보는 사람이 바꿔 기억해 둔 값(`lib/tuning/local.ts`)을 얹은 것이다. 편집기는 개발 서버와 배포 사이트 모두에 붙고, 값을 남기는 곳만 `TUNING_SAVES_TO`(`'file'` 또는 `'browser'`, `import.meta.env.DEV`로 정함)로 다르다. 파일 저장 경로(`tools/tuning/`)는 개발 서버에만 붙는다(`apply: 'serve'`).
- 게임 규칙 수치(빠르기, 체력, 점수)와 모양·배치(크기, 개수, 카메라)는 튜닝하지 않는다. 다룬 것은 보이는 모습을 정하는 값이다 (계획서 D1).

## 수정할 파일

| 하고 싶은 것 | 파일 |
|---|---|
| 값 종류·적용 방식·페이지 꼴, 저장 값 맞추기(범위 자르기, 종류 검사) | `src/lib/tuning/schema.ts` |
| 값 객체, 바꾸기·알림·되돌리기·바뀐 값·저장 파일 내용, 쓰이는 셰이더 표시 | `src/lib/tuning/tuning.ts` (`Tuning`) |
| 만들기와 등록부 (`defineTuning`, `findTuning`, `listTunings`, `onTuningsChanged`), 값을 남기는 곳(`TUNING_SAVES_TO`) | `src/lib/tuning/index.ts` |
| 배포 사이트에서 바꾼 값을 브라우저에 기억하기·읽기·지우기, 값 묶음 넣기(`applyValues`) | `src/lib/tuning/local.ts` |
| 저장 경로 검사, JSON 쓰기 꼴, 로컬 요청 검사, `/__tuning/save`·`/__tuning/info` | `tools/tuning/save.mjs` |
| 개발 서버에 붙이기, 편집기가 쓴 `tuning.json`의 HMR 건너뛰기 | `tools/tuning/vitePlugin.mjs` (`vite.config.ts`에 등록) |
| 편집기 열고 닫기, 설정 버튼(⚙), 패널 늦게 내려받기, 주소 상태, 패널 폭, 입력 막기 | `src/editor/index.ts` |
| 패널 화면(머리줄, 원문 파일, 값 칸, 저장 줄, 편의 기능) | `src/editor/panel.ts` (`EditorPanel`) |
| 주소 상태·페이지 넘기기·패널 폭·색공간·슬라이더 한 칸 (순수) | `src/editor/state.ts` |
| 원문 파일 경로, 값 묶음, 깜빡일 색, 프리셋 저장소, 화면 찍기 자르기·이름 (순수) | `src/editor/tools.ts` |
| 나눈 화면(좁은 화면은 아래쪽 판), 패널, 설정 버튼 모양 | `src/editor/editor.css` |
| 콘텐츠의 값 목록과 값 | 콘텐츠 폴더의 `tuning.ts`, `tuning.json` (아래 "콘텐츠별 페이지") |

테스트: `src/lib/tuning/tuning.test.ts`, `src/lib/tuning/local.test.ts`, `tools/tuning/save.test.mjs`, `src/editor/state.test.ts`, `src/editor/tools.test.ts`(모두 `shared`), 콘텐츠마다 "튜닝 문제 없음"(`problems`가 빈 배열) 검사, `src/layers.test.ts`(가져오기 규칙).

## 튜닝 (`lib/tuning/`)

- **셰이더 페이지:** 값은 셰이더 하나에 한 페이지로 묶는다. 페이지는 `label`, 원문 파일 `files`(튜닝 파일 폴더 기준 경로, `../../lib/...`도 된다), 함께 쓰는 값 `shared`(`'environment.fogNear'`처럼, 편집기에서 그 페이지로 가는 링크), 값 스키마 `params`를 가진다. 넣은 순서가 편집기에서 넘기는 순서다.
- **환경 페이지:** 여러 셰이더가 함께 읽는 값(해 방향·빛 색, 앰비언트, 안개, 종이·잉크색)과 셰이더에 닿지 않는 보이는 값은 맨 앞의 "환경 (공용)" 페이지에 둔다. 같은 값을 두 곳에서 고치지 않게 다른 페이지에는 `shared` 링크만 둔다 (D8).
- **공용 스타일:** 여러 쓰임이 쓰는 공용 셰이더(뱀의 판·몸·먹이가 모두 `toon`)는 페이지 하나에 두고 `group`으로 쓰임별 무리를 나눈다 (D9).
- **값 종류:** `number`(min, max, step), `int`, `bool`, `vec2`·`vec3`·`vec4`, `color`(`space: 'linear' | 'srgb'`, 편집기 색 고르기는 sRGB로 보여 주고 콘텐츠 색공간으로 넣는다), `select`(`options`). 벡터·색 값의 타입은 튜플(`[number, number, number]`)이다.
- **적용 방식 `apply`:** `live`(기본, 값만 바꾸면 다음 프레임에 보임), `rebuild`(손을 뗄 때 넣음, 콘텐츠가 바뀜 알림으로 다시 만든다), `reload`(지오메트리·상태에 구워 넣어 다시 불러와야 보이는 값).
- **값 객체:** `TUNING.values.<페이지>.<키>`. 배열 값은 늘 같은 배열 객체를 고쳐 쓰므로, uniform이나 재질이 그 배열을 쥐고 있으면 따로 옮기지 않아도 바뀐다. 숫자 값은 `TUNING.uniform(페이지, 키)`가 돌려주는 `{ value }`를 uniform으로 넘기면 따라간다.
- **저장 파일 읽기:** 없는 키는 기본값, 범위 밖은 잘라 쓰고, 모르는 페이지·키·틀린 종류와 함께 `problems`에 적는다. `defineTuning`은 문제가 있으면 콘솔에 경고하고, 콘텐츠 테스트는 `problems`가 비어 있기를 기대한다.
- **등록부:** `defineTuning(content, file, pages, saved)`의 `content`는 주소의 `?scene=`·`?game=` 값과 같아야 편집기가 찾는다 (예: 타워 뱀은 `tower-snake`). 같은 id로 다시 만들면(모듈 다시 불러오기) 바꾼다. `content/index.ts`가 모든 씬을 불러오므로 열지 않은 씬의 튜닝도 등록부에 있을 수 있다.
- **쓰이는 셰이더 표시:** `setActive(페이지, false)`면 편집기가 그 페이지를 흐리게(`(꺼짐)`) 보인다 (비가 그친 동안의 비 따위).
- `lib/`이므로 `engine/`, `content/`, `games/`, `home/`을 가져오지 않는다.

## 콘텐츠가 값을 읽는 방식

옮기기 전 상수와 같은 기본값을 넣어 화면을 그대로 두고, 읽는 곳만 바꾼다.

| 방식 | 언제 | 예 |
|---|---|---|
| uniform이 튜닝 배열이나 `uniform()`을 쥔다 | 셰이더 uniform 하나에 값 하나 | 초원 잔디 끝 색, 비눗방울 막 세기, 타워 뱀 사거리 원 `uFill` |
| 공용 스타일 옵션에 `{ value: 튜닝 배열 }`·`uniform()`을 넘긴다 | `lib/shading`의 툰·외곽선 (배열을 그대로 넘기면 복사되어 따라가지 않는다) | 뱀·타워 뱀 툰 색, 외곽선 굵기 |
| 옛 상수 객체를 튜닝 값을 읽는 게터로 바꾼다 | 상수를 여러 곳이 읽을 때 | 초원 `MEADOW_ENVIRONMENT`, `WIND`, `RAIN`, `CAMCORDER`, 행성 `STUDIO_ENVIRONMENT` |
| 그리기 함수 첫머리(`applyTuning`, 층의 `update`)에서 옮긴다 | 재질이 쥐지 않는 값(배경색, 빛 방향·세기, three.js 기본 재질 색) | 뱀·타워 뱀·체스 뷰, 초원 층들 |
| 바뀌었을 때만 다시 칠한다 (값을 이은 문자열을 비교) | 정점 색·인스턴스 색·텍스처처럼 다시 칠하는 값 | 초원 하늘 텔레비전 부품 색, 뱀 칸 색, 체스 칸·툰 계조 |
| `reload` | 지오메트리나 상태를 만들 때 한 번 읽는 값 | 초원 너울 세기, 행성 해 시작 방향, 색칠 놀이 종이·잉크색, 체스 외곽선 두께 |

GLSL `const`로 있던 값은 uniform으로 바꿨다. 편집기를 쓰지 않아도 값은 프레임마다 옮겨지지만, 평범한 속성 읽기라 비용은 상수와 같다.

## 콘텐츠별 페이지 (2026-11-29)

| 콘텐츠 (id) | 튜닝 파일 | 페이지 (넘기는 순서) | 분석 문서 |
|---|---|---|---|
| 바람 부는 초원 (`meadow`) | `src/content/meadow/tuning.json` | 환경 (공용), 땅, 잔디, 하늘 텔레비전, 텔레비전 빛 번짐, 텔레비전 매단 줄, 거인, 번개, 비, 캠코더 화면, 렌즈 후처리 (값 80개) | [meadow.md](meadow.md) |
| 행성 산책 (`planet`) | `src/content/planet/tuning.json` | 환경 (공용), 툰 (엔진), 비눗방울 (값 32개) | [terrain.md](terrain.md), [sun.md](sun.md), [bubbles.md](bubbles.md) |
| 뱀 (`snake`) | `src/games/snake/tuning.json` | 환경 (공용), 툰 (공용), 외곽선 (공용) | [snake.md](snake.md) |
| 타워 뱀 (`tower-snake`) | `src/games/towerSnake/tuning.json` | 환경 (공용), 툰 (공용), 외곽선 (공용), 사거리 원, 번개·터짐 (three.js 기본) | [towerSnake.md](towerSnake.md) |
| 색칠 놀이 (`coloring`) | `src/games/coloring/tuning.json` | 환경 (공용), 칠하기, 노을 하늘, 가로등 빛줄기, 외곽선 (공용) | [coloring.md](coloring.md) |
| 룰렛 체스 (`chess`) | `src/games/chess/tuning.json` | 환경 (공용), 툰 (three.js MeshToonMaterial), 외곽선 (뒷면 껍데기) | [chess.md](chess.md) |
| 어항 (`fishbowl`) | `src/games/fishbowl/tuning.json` | 어항 빛 추적 (값 27개) | [fishbowl.md](fishbowl.md) |
| 2048 (`2048`) | 없음 | 셰이더 없음(DOM). 편집기를 열면 "페이지 없음" | [game2048.md](game2048.md) |

옮기지 않은 값(엔진 `toon.frag`의 파스텔 물결·툰 단계, 초원 툰 단계·꽃 색·방송 빛, 행성의 위성·기차·캐릭터 색, 색칠 놀이 팔레트, 체스 차례 바탕색 등)은 계획서의 단계 3~5 결과에 적혀 있다.

## 편집기 쓰는 법

1. 작업 브랜치의 워크트리에서 개발 서버를 띄운다 (`npm run dev`). 저장은 개발 서버를 띄운 폴더의 파일에 쓰이므로, `main` 폴더에서 띄우면 `main`의 파일이 바뀐다. 패널 바닥에 저장 폴더가 보인다.
2. 콘텐츠 주소에 `&edit`를 붙이거나(`?scene=meadow&edit`, `?game=snake&edit`) `` ` `` 키를 누른다. 다시 누르면 닫히고, 다시 열면 보던 페이지가 뜬다. 보던 페이지는 주소(`&shader=grass`)에 남는다.
3. 왼쪽은 콘텐츠가 그대로 돌고 조작된다. 오른쪽 패널의 ◀ ▶(패널에 포커스가 있으면 `[` `]`, `PageUp`·`PageDown`)로 셰이더를 넘기고, 바로 가기 목록(▾)으로 건너뛴다. 경계를 끌어 패널 폭을 바꾼다 (이 브라우저에 기억).
4. 값을 바꾸면 `live` 값은 끄는 동안, `rebuild`·`reload` 값은 손을 뗄 때 들어간다. 저장된 값과 다른 값은 `•`, 그 페이지는 바로 가기 목록에 `•`가 붙는다. 값마다 ↺(저장된 값으로)·⌂(기본값으로), 바닥에 되돌리기(모든 페이지를 저장된 값으로)·기본값(이 페이지를 코드 기본값으로)이 있다.
5. **저장**은 그 콘텐츠의 모든 페이지를 `tuning.json` 하나에 쓴다 (스키마 순서, 2칸 들여쓰기, 벡터는 한 줄). 페이지는 다시 불러와지지 않는다. `reload` 값을 바꿨으면 "다시 불러오기" 단추가 나온다.
6. 보이는 모습이 바뀌었으면 커밋할 때 `contents.json`의 `updated`를 고치고 미리 보기를 다시 찍는다. 편집기는 알리기만 한다 (D6, [home.md](home.md)의 "미리 보기 최신화").

### 편의 기능

| 기능 | 어디 | 하는 일 |
|---|---|---|
| 원문 파일 열기 | 머리줄 아래 파일 이름 | Vite 개발 서버에 들어 있는 `/__open-in-editor`로 그 파일을 코드 편집기에서 연다. GLSL은 편집기 안에서 고치지 않는다 (D5) |
| 이 셰이더가 그리는 것 보기 | 머리줄 ◉ | 누르고 있는 동안 지금 페이지의 색 값(`reload`가 아닌 것)을 자홍과 원래 색으로 0.18초마다 번갈아 넣는다. 놓거나 페이지를 넘기면 원래 값으로 돌아가 바뀐 값이 남지 않는다. 색이 없는 페이지에서는 숨는다 |
| A/B 비교 | 바닥 "A/B 비교" | 고친 값을 치워 두고 저장된 값을 보였다가, 다시 누르면 되돌린다. B를 보는 동안 값을 고치면 비교를 끝내고 치워 둔 값을 버린다 |
| 프리셋 | 바닥 "프리셋" 접이 | 지금 값 전부를 이름 붙여 이 브라우저(`localStorage`의 `gameblog.tuningEditor.presets.<id>`)에 담고, 불러오고, 두 번 눌러 지운다. 불러온 값은 저장해야 파일에 쓰인다. 맞지 않는 값은 건너뛴다 |
| 화면 찍기 | 바닥 "화면 찍기" | 왼쪽 캔버스(미니 게임 `#play` 안, 씬 `#game`)를 메인 페이지의 지금 미리 보기와 같은 이름·크기의 JPEG(품질 0.85)로 내려받는다. 비율이 다르면 가운데를 자른다. `src/home/previews/`에 바로 쓰지 않는다. 패널 폭만큼 좁아진 화면이 찍힌다 |

### 나눈 화면

편집기가 `<html>`에 `is-editing`과 `--te-width`를 붙이면 CSS가 콘텐츠 영역(엔진의 `#game`·`#video-layer`·`#screen`·`#pause-button`, 미니 게임의 `#play`)의 오른쪽 끝을 패널 폭만큼 당긴다. 엔진 렌더러는 프레임마다 캔버스 `clientWidth`를 읽고 미니 게임은 `ResizeObserver`로 셸을 따르므로 콘텐츠 코드는 그대로다. 가상 조이스틱의 왼쪽·오른쪽은 캔버스 가운데로 나눈다 (`engine/input.ts`). 패널 안의 키·마우스·휠·터치는 게임으로 가지 않고, 패널에서 누른 채 끄는 동안 엔진의 마우스 시점 돌리기를 막는다.

## 배포 사이트의 설정 버튼 (2026-11-30)

배포된 블로그에서도 보는 사람이 콘텐츠의 셰이더 값을 바꿔 볼 수 있다 (2026-11-30 사용자 요청과 결정: 값은 보는 사람의 브라우저에, 패널은 개발 패널 그대로).

- **설정 버튼(⚙):** 셰이더 페이지가 있는 콘텐츠의 위쪽에 둔다. 씬은 위쪽 가운데(초원 캠코더 화면의 귀퉁이 표시와 녹화 표시를 피해서, 패널이 열리면 왼쪽 칸 가운데), 미니 게임은 왼쪽 위 홈 버튼 바로 아래에 게임 버튼 모양(흰 바탕, 잉크 테두리, 누르면 노랑)으로 둔다. 홈 버튼 오른쪽은 좁은 화면에서 점수 칸과 겹쳐 쓰지 않는다. 튜닝이 없는 콘텐츠(2048)에서는 숨는다. 누르면 편집기를 열고 닫는다 (`` ` `` 키, `&edit`와 같음). 개발 서버에도 같은 버튼이 있다.
- **내려받기:** `main.ts`는 씬·미니 게임을 연 뒤 편집기 입구(`editor/index.ts`와 CSS, 배포 빌드에서 약 4.5 KB)만 불러온다. 패널(`panel.ts`와 lil-gui, 약 46 KB)은 처음 열 때 내려받는다. 메인 화면은 편집기를 내려받지 않는다.
- **값 기억:** 값을 바꾸면 0.3초 뒤 블로그에 올린 값(`tuning.json`)과 다른 값만 `localStorage`의 `gameblog.tuning.<콘텐츠 id>`에 쓴다 (`writeLocal`). 다시 열면 `defineTuning`이 콘텐츠가 값을 읽기 전에 그 값을 넣으므로(`readLocal`, `applyValues`) `reload` 값도 처음부터 들어간다. 나중에 올린 값이 바뀌어도 보는 사람이 건드리지 않은 값은 새 값을 따른다. 깨졌거나 스키마에 없는 값은 건너뛴다. 저장소를 못 쓰면 상태 줄에 알리고, 다시 불러오면 블로그 값으로 돌아간다.
- **패널의 다른 점:** 저장·기본값(코드 기본값)·값마다 ⌂·원문 파일 열기(이름은 글자로만)·화면 찍기·저장 폴더 줄을 숨긴다. "되돌리기"는 "처음대로"(모든 값을 블로그 값으로, 기억도 지움)가 되고, ↺·A/B 비교는 "블로그 값"과 견준다. `reload` 값을 바꾸면 "다시 불러오기" 단추가 바로 나온다. 프리셋과 색 깜빡이기는 같다. 바뀐 값 표시(`•`)는 블로그 값과 다르다는 뜻이다.
- **좁은 화면:** 폭 640px 이하에서는 패널이 아래쪽 판(화면 높이의 55%)이 되고 콘텐츠는 위쪽 칸에서 돈다. 경계 끌기는 없다.
- **확인하는 법:** `npm run build`, `npm run preview`로 배포 빌드를 띄우면 배포 사이트와 같이 브라우저에 기억한다. 개발 서버는 늘 파일 저장이다.
- 화면의 글자를 줄이는 컨셉([rules/world.md](../rules/world.md)의 "컨셉")의 예외다. 설정 버튼은 그림(톱니)만 있고, 글은 누른 뒤의 패널에만 있다.

## 저장 경로 (`tools/tuning/`)

- `POST /__tuning/save` `{ file, values }`: `file`은 `src/content/<이름>/tuning.json`, `src/games/<이름>/tuning.json` 꼴만 받는다 (그 밖, `..`, 절대 경로는 400). JSON만, 1MB까지. 다른 출처(로컬 호스트 밖 `Origin`)는 403.
- `GET /__tuning/info`: 저장 폴더(개발 서버 작업 폴더).
- 편집기가 쓴 지 2초 안의 `tuning.json` 변경은 HMR을 건너뛰어 페이지가 다시 불러와지지 않는다. 손으로 `tuning.json`을 고치면 Vite가 평소처럼 다시 불러온다.

## 새 값·새 콘텐츠를 튜닝으로 옮기는 절차

1. 콘텐츠 폴더에 `tuning.ts`를 만들고 `defineTuning('<주소 id>', 'src/<content|games>/<이름>/tuning.json', { … }, saved)`로 페이지를 늘어놓는다. 맨 앞은 환경 페이지, 다음은 셰이더마다 한 페이지(공용 스타일은 쓰임별 `group`). 이름·설명은 옛 상수 주석에서 `label`, `help`로 옮긴다.
2. 기본값은 옛 상수 그대로 둔다. 색은 원래 쓰던 색공간(`space`)을 밝힌다.
3. 읽는 곳을 위 "콘텐츠가 값을 읽는 방식" 중 하나로 바꾼다. GLSL `const`는 uniform으로 바꾼다. 구워 넣는 값은 `reload`로 둔다.
4. `tuning.json`을 만든다: 빈 객체(`{}`)로 두고 `formatTuning(TUNING.toJSON())`(`tools/tuning/save.mjs`)의 결과로 채우거나, 편집기를 열어 저장한다.
5. 콘텐츠 테스트에 `expect(TUNING.problems).toEqual([])`를 더한다.
6. 옮기기 전(`main`)과 뒤 화면을 같은 자리에서 비교해 같으면 `updated`와 미리 보기는 고치지 않는다. 편집기에서 페이지를 넘기며 값을 바꿔 바로 보이는지 본다.
7. 그 콘텐츠의 분석 문서 "수정할 파일"에 `tuning.ts`, `tuning.json` 줄을 두고, 문서에 적힌 수치가 튜닝 값이면 "기본값, 튜닝 `<페이지>`"로 적는다. 위 "콘텐츠별 페이지" 표도 고친다.
