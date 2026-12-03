# 뱀 분석

판 위를 나아가며 열매를 먹고 길어지는 3D 미니 게임(`src/games/snake/`)의 구조와 수정 방법을 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "컨셉", "구조", [rules/threejs.md](../rules/threejs.md)
- **미니 게임 계층:** [architecture.md](architecture.md)의 "미니 게임 계층"
- **분석 기준:** `feature/snake` (2026-11-28, 커밋 `469dc1e` 위에서 추가)
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline 469dc1e..HEAD -- src/games/snake src/lib/gridSnake assets/manifest.json
```

## 놀이 규칙 (2026-11-28 사용자 요청 "스네이크 게임을 추가")

- 15 × 15 판. 뱀은 길이 3으로 가운데 줄에서 오른쪽을 보고 기다린다. 화살표 키·WASD나 끌기로 방향을 주면 나아가기 시작한다.
- 열매를 먹으면 한 마디 길어지고 점수가 1 오르며 조금 빨라진다 (초당 6.5칸에서 먹이마다 0.15칸, 최대 13칸). 새 열매는 뱀이 없는 칸 가운데 무작위로 생긴다.
- 벽(판 밖)이나 제 몸에 부딪히면 끝난다. 먹지 않는 칸에서는 꼬리가 같은 때 빠지므로, 지금 꼬리 칸으로는 들어갈 수 있다.
- 바로 반대 방향은 무시한다. 방향 바꾸기는 두 번까지 미리 받아 둬서 빠르게 두 번 꺾어도 놓치지 않는다.
- 판을 모두 채우면 오림 글자 `PERFECT!`, 부딪히면 `GAME OVER`가 뜨고 다시 하기 버튼이 노랗게 흔들린다.
- Space·Enter·P·Esc로 멈추고 이어 한다 (끝난 판에서는 Space·Enter가 다시 하기). 다른 탭이나 창으로 가면 저절로 멈춘다.
- 화면의 글은 점수 숫자와 끝났을 때의 오림 글자뿐이다. 버튼(메인으로, 멈추기, 처음부터)과 점수 표(열매: 먹은 수, 왕관: 가장 많이 먹은 수), 시작 안내(화살표 키 그림), 멈춤 표시(재생 삼각형)는 그림이다.

## 파일

| 파일 | 내용 | DOM·GPU |
|---|---|---|
| `snakeGame.ts` | `SnakeGame`: 공용 `GridSnake` 위에 먹이 놓기, 점수, 빠르기(`speed`), 벽·제 몸에 부딪히면 끝나는 규칙, 판 채우기, 판 바로 놓기(`load`)를 얹는다. 시간은 모른다 | 없음 |
| `records.ts` | 기록 모양(누적 수치·판 기록), 누적 계산, 저장된 값 검사(`SNAKE_RECORDS`) | 없음 |
| `index.ts` | `snakeGame`. 버튼·점수·안내 DOM, 키·끌기 입력, 단계(`ready`·`run`·`pause`·`over`), 고정 간격 나아가기와 그리기 고리, 기록, 개발용 `window.__snake` | DOM |
| `graphics/snakeView.ts` | three.js 그리기: 판(받침·칸·울타리), 몸(공 인스턴스), 머리(눈·혀), 열매, 바닥 그림자, 먹을 때 튀는 알갱이, 카메라 맞추기·흔들기 | GPU |
| `tuning.ts`, `tuning.json` | 보이는 값: 종이·잉크색, 빛 방향, 그림자 진하기, 툰 음영·색(판·뱀·먹이), 외곽선 굵기. 편집기(개발 서버 `&edit`)에서 바꾸고 저장한다 ([tuningEditor.md](tuningEditor.md)) | 없음 |
| 공용 셰이더 (`lib/shading/`) | 툰 스타일(세 단계 음영과 가장자리 밝은 띠, 인스턴스 행렬·색, `fade`는 끝나면 뱀이 바램, `flash`는 부딪힌 머리)과 외곽선 스타일(뒷면 껍데기를 2.4px 민다). 2026-11-29까지는 이 게임의 `shaders/toon.*`, `shaders/outline.*`였다 ([shading.md](shading.md)) | GPU |
| `snake.test.ts` | 시작, 나아가기, 방향 받기, 먹기, 빠르기 한계, 벽·몸 부딪힘, 꼬리 칸, 판 채우기, 기록 누적·검사 | |

버튼과 점수 표 스타일은 `src/style.css`의 "뱀" 부분이다 (2048과 같은 모양을 `snake-` 이름으로 따로 둔다).

## 공용 움직임 (`src/lib/gridSnake/`, 2026-11-28)

몸 움직임은 뱀과 타워 뱀([towerSnake.md](towerSnake.md))이 함께 쓰도록 `lib/gridSnake/`로 옮겼다 (게임끼리는 서로 가져올 수 없어서). 부딪힘은 판정만 돌려주고, 그 결과(끝, 피해, 꺾기)는 게임이 정한다.

| `GridSnake` | 하는 일 |
|---|---|
| `place(body, direction)` | 몸과 방향을 놓고 받아 둔 방향을 비운다 |
| `turn(direction)` | 방향을 받아 둔다. 마지막으로 받은 방향과 같거나 반대면 무시, `queueLimit`(기본 2)까지 |
| `takeDirection()`, `clearQueue()` | 받아 둔 방향 하나를 꺼내 지금 방향으로 / 모두 버림 |
| `ahead(direction, from)`, `inside(cell)` | 한 칸 앞 칸 / 판 안인지 |
| `bodyHit(cell, grow)` | 머리가 그 칸으로 가면 부딪히는 마디 번호(없으면 -1). 늘지 않으면 꼬리 칸은 비어 있는 것으로 본다 |
| `moveTo(cell, grow)` | 머리를 옮기고, 늘지 않으면 꼬리를 뺀다. 부딪힘은 보지 않으므로 제 몸을 지나가는 규칙도 만들 수 있다 |
| `shrink(count)` | 꼬리 끝부터 마디를 잃는다. 머리는 남긴다 |
| `occupies`, `freeCells`, `cellAt` | 몸이 있는 칸, 빈 칸 번호 목록, 번호 → 칸 |
| `RIGHT_OF`, `LEFT_OF`, `OPPOSITE` | 나아가는 쪽에서 오른쪽·왼쪽·반대 방향 |

`SnakeGame.tick`은 `takeDirection` → `ahead` → `inside`(아니면 `wall`로 끝) → `bodyHit`(있으면 `self`로 끝) → `moveTo` 순서다. 테스트는 `src/lib/gridSnake/gridSnake.test.ts`에 있고, 뱀 테스트(`snake.test.ts`)는 옮기기 전과 같다.

## 시간과 움직임

- `index.ts`의 `requestAnimationFrame` 고리가 `1 / speed`초마다 `tick`한다 (한 장면에서 따라잡는 시간 0.1초까지).
- 그리기는 `SnakeView.step(before, after, …)`이 남긴 옛 자리·새 자리를 `alpha`로 섞어 칸 사이를 잇는다.
- 카메라는 판 둘레 여덟 꼭짓점이 화면 90% 안에 들게 거리를 찾고, 위 버튼 줄(64px) 아래 영역 가운데에 판이 오게 `setViewOffset`을 쓴다. 색은 sRGB 값을 셰이더에 그대로 넣는다.

## 기록 (2026-11-28)

공용 기록장([saveRecords.md](saveRecords.md))에 `snake`로 남긴다.

- 부딪히거나(`wall`·`self`) 판을 채우면(`full`), 또는 도중에 처음부터 버튼을 누르면(`restart`) 판 기록을 쌓는다. 한 칸도 나아가지 않은 판은 쌓지 않는다.
- 실시간 놀이라 하다 만 판은 남기지 않는다. 다시 열면 새 판이다.
- 왕관 점수는 누적 수치의 `best`와 지금 점수 가운데 큰 값이다.
- 기록장을 여는 동안에도 놀 수 있고, 그동안 끝난 판은 쌓이지 않는다.
- 개발용: `__snake.stats`, `__snake.book()`, `__snake.load(body, direction, food)`, `__snake.gl.getError()`.

## 메인 페이지

콘텐츠 목록 `open.game: "snake"`, 미리 보기 리소스 `preview/snake`. 찍을 때는 `__snake.load(body, direction, food)`로 판을 놓는다 ([home.md](home.md)의 "미리 보기 최신화").
