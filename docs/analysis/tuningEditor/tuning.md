# 셰이더 편집기와 튜닝: 튜닝 값과 저장

[tuningEditor.md](../tuningEditor.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

## 튜닝 (`lib/tuning/`)

- **셰이더 페이지:** 값은 셰이더 하나에 한 페이지로 묶는다. 페이지는 `label`, 원문 파일 `files`(튜닝 파일 폴더 기준 경로, `../../lib/...`도 된다), 함께 쓰는 값 `shared`(`'environment.fogNear'`처럼, 편집기에서 그 페이지로 가는 링크), 값 스키마 `params`를 가진다. 넣은 순서가 편집기에서 넘기는 순서다.
- **환경 페이지:** 여러 셰이더가 함께 읽는 값(해 방향·빛 색, 앰비언트, 안개, 종이·잉크색)과 셰이더에 닿지 않는 보이는 값은 맨 앞의 "환경 (공용)" 페이지에 둔다. 같은 값을 두 곳에서 고치지 않게 다른 페이지에는 `shared` 링크만 둔다 (D8).
- **공용 스타일:** 여러 쓰임이 쓰는 공용 셰이더(뱀의 판·몸·먹이가 모두 `toon`)는 페이지 하나에 두고 `group`으로 쓰임별 무리를 나눈다 (D9).
- **값 종류:** `number`(min, max, step), `int`, `bool`, `vec2`·`vec3`·`vec4`, `color`(`space: 'linear' | 'srgb'`, 편집기 색 고르기는 sRGB로 보여 주고 콘텐츠 색공간으로 넣는다), `select`(`options`), `list`(`options` 중 몇 개를 순서대로 늘어놓은 글자 목록, 겹침 없음, 목록 전체 규칙 `check`. 스크린 패스 체인 순서에 쓴다). 벡터·색 값의 타입은 튜플(`[number, number, number]`), 목록은 `string[]`이다. 목록 값도 같은 배열 객체를 고쳐 쓴다(길이가 바뀌어도).
- **기준 자리 값 `transform` (2026-12-03):** 오브젝트가 처음 놓이는 자리 `[x, y, turn, scale]`(놓이는 공간의 값). 판 위 `space: 'plane'`은 판 좌표 x·y, 판 법선 둘레로 돌린 각 rad, 고른 크기이고, 구 표면 `space: 'sphere'`(2026-12-04, 행성 표면 객체)는 위도·경도(도), 표면 법선 둘레 방향 rad(0이면 위도 90 쪽, 위에서 보아 시계 반대), 크기다. 판 위는 x·y를 ±`extent`(꼭 있어야 함), 구 표면은 위도 ±90·경도 ±180으로 자르고, 각은 ±2π, 크기는 `scale` 범위(없으면 0.25~4)로 자른다. `axes`로 바꿀 수 있는 축을 줄이면 빠진 축은 늘 기본값이다 (저장 파일에 다른 값이 있으면 `problems`). 저장 파일에는 벡터처럼 한 줄 수 넷으로 쓴다. 이 값은 `kind: 'objects'` 페이지(키 = 편집 대상 id)에 두고, 그 페이지는 셰이더 페이지 넘기기·바로 가기에 들지 않는다 (오브젝트 모드에서 바꾼다).
- **재질 값 `material` (2026-12-03):** 재질 슬롯 하나의 프리셋 이름 글자(`{ type: 'material', style: 'pbr', default, options }`). `options`는 `materialOptions(style)`(`original` + 그 스타일 프리셋)이고 `default`는 보통 `original`(콘텐츠가 만든 그대로)이다. `select`처럼 글자 값이라 저장·비교·실행 취소가 같다. `objects` 페이지에 자리 값과 나란히 두고 오브젝트 모드에서만 바꾼다 (셰이더 패널은 `transform`·`material` 칸을 그리지 않는다).
- **따로 두는 페이지 `store` (2026-12-04, 결정 C8):** 페이지 값을 `tuning.json` 대신 콘텐츠의 다른 파일에 둔다. `{ file, saved, write(values, base?) }`: 콘텐츠가 그 파일을 읽어 저장된 값(`saved`)을 넘기고, 편집기가 저장할 때 `write`가 만든 파일 전체 내용을 그 파일에 쓴다. `Tuning.saveFiles()`가 저장할 파일 목록을 준다 (맨 앞 `tuning.json`은 따로 두는 페이지를 빼고, 따로 두는 페이지는 값이 바뀐 것만). `tuning.json`에 그 페이지가 있으면 `problems`. 같은 파일을 여러 페이지가 쓰면(메인 페이지 `objects`·`camera`가 `layout.json`, 2026-12-09) 하나만 바뀌어도 페이지 차례로 `write`를 이어 불러(앞 내용이 `base`) 모든 페이지의 지금 값을 한 내용에 넣는다. 배치 파일(`lib/sceneObjects`의 `layoutPage`)이 쓴다.
- **적용 방식 `apply`:** `live`(기본, 값만 바꾸면 다음 프레임에 보임), `rebuild`(손을 뗄 때 넣음, 콘텐츠가 바뀜 알림으로 다시 만든다), `reload`(지오메트리·상태에 구워 넣어 다시 불러와야 보이는 값).
- **값 객체:** `TUNING.values.<페이지>.<키>`. 배열 값은 늘 같은 배열 객체를 고쳐 쓰므로, uniform이나 재질이 그 배열을 쥐고 있으면 따로 옮기지 않아도 바뀐다. 숫자 값은 `TUNING.uniform(페이지, 키)`가 돌려주는 `{ value }`를 uniform으로 넘기면 따라간다.
- **저장 파일 읽기:** 없는 키는 기본값, 범위 밖은 잘라 쓰고, 모르는 페이지·키·틀린 종류와 함께 `problems`에 적는다. `defineTuning`은 문제가 있으면 콘솔에 경고하고, 콘텐츠 테스트는 `problems`가 비어 있기를 기대한다.
- **등록부:** `defineTuning(content, file, pages, saved)`의 `content`는 주소의 `?scene=`·`?game=` 값과 같아야 편집기가 찾는다 (예: 타워 뱀은 `tower-snake`). 메인 페이지는 `main.ts`가 `installEditor('home')`으로 id를 넘기고, 게임기 보기를 그릴 때(`home/handheld/tuning.ts`) 등록된다 (2026-12-02 사용자 결정. 배포 메인 페이지에도 ⚙가 생긴다). 같은 id로 다시 만들면(모듈 다시 불러오기) 바꾼다. `content/index.ts`가 모든 씬을 불러오므로 열지 않은 씬의 튜닝도 등록부에 있을 수 있다.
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
| 바람 부는 초원 (`meadow`) | `src/content/meadow/tuning.json` | 환경 (공용), 땅, 잔디, 하늘 텔레비전, 텔레비전 빛 번짐, 텔레비전 매단 줄, 거인, 번개, 비, 캠코더 화면, 후처리 순서, 렌즈 왜곡, 젖은 렌즈, 필름 룩 (값 81개) | [meadow.md](../meadow.md) |
| 행성 산책 (`planet`) | `src/content/planet/tuning.json`, 표면 객체 배치는 `layout.json` | 환경 (공용), 툰 (엔진), 비눗방울 (값 32개), 표면 객체 배치(`objects`: 텔레비전·로켓의 위도·경도·방향, 배치 파일에 저장, 오브젝트 모드에서 바꿈) | [planet.md](../planet.md), [planet.md](../planet.md), [planet.md](../planet.md), [planet.md](../planet.md) |
| 뱀 (`snake`) | `src/games/snake/tuning.json` | 환경 (공용), 툰 (공용), 외곽선 (공용) | [snake.md](../snake.md) |
| 타워 뱀 (`tower-snake`) | `src/games/towerSnake/tuning.json` | 환경 (공용), 툰 (공용), 외곽선 (공용), 사거리 원, 번개·터짐 (three.js 기본) | [towerSnake.md](../towerSnake.md) |
| 색칠 놀이 (`coloring`) | `src/games/coloring/tuning.json` | 환경 (공용), 칠하기, 노을 하늘, 가로등 빛줄기, 외곽선 (공용), 가구 배치(`objects`: 방 안 가구 여덟의 바닥 판 자리, 값은 배치 파일 `layout.json`, 오브젝트 모드에서 바꿈) | [coloring.md](../coloring.md) |
| 룰렛 체스 (`chess`) | `src/games/chess/tuning.json` | 환경 (공용), 툰 (three.js MeshToonMaterial), 외곽선 (뒷면 껍데기) | [chess.md](../chess.md) |
| 메인 페이지 (`home`) | `src/home/handheld/tuning.json` | 오브젝트 배치(`objects`: 잡지·옛 키보드·디스크 무더기·이어폰의 기준 자리, 값은 배치 파일 `layout.json`), 소품 재질(`materials`: 잡지 표지·종이 옆면, 키보드 몸통·키캡, 이어폰), 둘 다 오브젝트 모드에서 바꿈, 카메라 구도(`camera`: 시야각·겨누는 곳·거리 배수·숙임·세로 화면 채우기, 값은 `layout.json`의 `camera`), 후처리 순서, 피사계 심도, 창 틈새 빛줄기, 렌즈 왜곡·젖은 렌즈·필름 룩(체인에 더하면 쓰임, 처음에는 꺼짐) | [home.md](../home.md) |
| 2048 (`2048`) | 없음 | 셰이더 없음(DOM). 편집기를 열면 "페이지 없음" | [game2048.md](../game2048.md) |

옮기지 않은 값(엔진 `toon.frag`의 파스텔 물결·툰 단계, 초원 툰 단계·꽃 색·방송 빛, 행성의 위성·기차·캐릭터 색, 색칠 놀이 팔레트, 체스 차례 바탕색 등)은 계획서의 단계 3~5 결과에 적혀 있다.

## 저장 경로 (`tools/tuning/`)

- `POST /__tuning/save` `{ file, values }`: `file`은 `src/content/<이름>/tuning.json`, `src/games/<이름>/tuning.json`, `src/home/<이름>/tuning.json` 꼴과, 이미 있는 배치 파일 `src/<content|games|home>/<이름>/layout.json`(2026-12-09, 결정 C8을 바꿈. `formatLayout`: 들여쓰기 2칸, 수 배열과 작은 객체는 한 줄, 꼴 검사는 콘텐츠가 보내기 전에 `writeLayout`이 한다, [sceneObjects.md](../sceneObjects.md))만 받는다 (메인 페이지 `src/home/handheld/tuning.json`은 2026-12-03까지 빠져 있어 저장이 400으로 실패했다) (그 밖, `..`, 절대 경로는 400). JSON만, 1MB까지. 다른 출처(로컬 호스트 밖 `Origin`)는 403.
- `GET /__tuning/info`: 저장 폴더(개발 서버 작업 폴더).
- 편집기가 쓴 지 2초 안의 `tuning.json`·배치 파일 변경은 HMR을 건너뛰어 페이지가 다시 불러와지지 않는다. 손으로 `tuning.json`을 고치면 Vite가 평소처럼 다시 불러온다.

## 새 값·새 콘텐츠를 튜닝으로 옮기는 절차

1. 콘텐츠 폴더에 `tuning.ts`를 만들고 `defineTuning('<주소 id>', 'src/<content|games>/<이름>/tuning.json', { … }, saved)`로 페이지를 늘어놓는다. 맨 앞은 환경 페이지, 다음은 셰이더마다 한 페이지(공용 스타일은 쓰임별 `group`). 이름·설명은 옛 상수 주석에서 `label`, `help`로 옮긴다.
2. 기본값은 옛 상수 그대로 둔다. 색은 원래 쓰던 색공간(`space`)을 밝힌다.
3. 읽는 곳을 위 "콘텐츠가 값을 읽는 방식" 중 하나로 바꾼다. GLSL `const`는 uniform으로 바꾼다. 구워 넣는 값은 `reload`로 둔다.
4. `tuning.json`을 만든다: 빈 객체(`{}`)로 두고 `formatTuning(TUNING.toJSON())`(`tools/tuning/save.mjs`)의 결과로 채우거나, 편집기를 열어 저장한다.
5. 콘텐츠 테스트에 `expect(TUNING.problems).toEqual([])`를 더한다.
6. 옮기기 전(`main`)과 뒤 화면을 같은 자리에서 비교해 같으면 `updated`와 미리 보기는 고치지 않는다. 편집기에서 페이지를 넘기며 값을 바꿔 바로 보이는지 본다.
7. 그 콘텐츠의 분석 문서 "수정할 파일"에 `tuning.ts`, `tuning.json` 줄을 두고, 문서에 적힌 수치가 튜닝 값이면 "기본값, 튜닝 `<페이지>`"로 적는다. 위 "콘텐츠별 페이지" 표도 고친다.
