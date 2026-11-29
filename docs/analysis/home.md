# 메인 페이지 (코믹 프레임, 카드 목록) 분석

사이트 첫 화면인 메인 페이지의 구조를 정리한 문서다. 코믹 프레임 보기의 컷 배치와 콘텐츠를 바꾸는 방법, 아치형 카드 목록 보기를 다룬다.

- **규칙:** [rules/world.md](../rules/world.md)의 "메인 페이지"
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/comic-home` (2026-11-24, 커밋 `e03a7f7` 위에서 추가). 카드 목록 보기는 `feature/card-list` (2026-11-29, 커밋 `bc56790` 위에서 추가)
- **최신 여부 확인:** 아래 명령에 결과가 있으면 그 변경분만 확인해 이 문서를 고친다.

```bash
git log --oneline e03a7f7..HEAD -- src/home src/main.ts index.html
```

## 흐름

```
/ (주소에 ?scene= 없음) ── main.ts ── home/homePage.ts: 고른 보기를 그린다. WebGL·엔진·씬 코드는 내려받지 않는다
   │   ├─ comicPage.ts    코믹 프레임 (기본)
   │   └─ cardListPage.ts 아치형 카드 목록
   │ 컷·카드 클릭
   ├─ open.scene  → ?scene=<id>  ── main.ts가 engine/app.ts와 content/를 동적으로 불러와 그 씬을 올린다
   ├─ open.game   → ?game=<id>   ── main.ts가 games/를 동적으로 불러와 미니 게임을 연다 ([coloring.md](coloring.md))
   ├─ open.youtube → https://www.youtube.com/watch?v=<id> (새 탭)
   └─ open.url     → 그 주소 (새 탭)
?scene=<id> 의 시작·일시 정지 화면 ── "메인으로" 링크(index.html의 #screen-home) → ./
```

- 메인 페이지와 씬은 주소로만 이어진다. 씬 사이를 오가며 WebGL 컨텍스트를 다시 쓰지 않고 페이지를 새로 연다.
- `main.ts`가 `content/`와 `engine/app.ts`를 `import()`로 불러오므로, 빌드하면 엔진·씬이 따로 청크로 나뉘고 메인 페이지는 작은 청크만 받는다.
- `src/layers.test.ts`가 `home/`이 `engine/`, `content/`를 가져오지 않는지 검사한다. 씬은 id 글자로만 가리킨다.

## 파일

| 파일 | 내용 |
|---|---|
| `src/home/comicLayout.ts` | 컷 배치 `COMIC_LAYOUT`(페이지 크기, 바깥 여백, 컷 사이 여백, 제목 띠 높이, 컷 다각형), 볼록 다각형 줄이기(`insetPolygon`), 종이 좌표로 옮기기(`placeCuts`). DOM 없음 |
| `src/home/contents.json` | 페이지 제목(`title`, 영어)과 컷 id마다 넣을 콘텐츠 |
| `src/home/comicContents.ts` | `contents.json` 읽기·검사(`loadCutContents`), 누르면 갈 주소(`targetLink`), YouTube 썸네일 주소. DOM 없음 |
| `src/home/homePage.ts` | 보기 고르기와 보기 바꾸기 버튼 (`showHomePage`). 고른 보기는 `localStorage`의 `gameblog.homeView`(`comic`·`cards`)에 둔다 |
| `src/home/comicPage.ts` | 코믹 프레임 DOM 그리기 (`showComicPage`, 화면 크기 감시를 멈추는 함수를 돌려준다) |
| `src/home/cardArc.ts` | 카드 목록의 아치 배치 계산(`arcLayout`, `cardPose`), 끌기를 놓을 때 멈출 카드(`snapIndex`), 끝을 넘긴 끌기(`rubberBand`). DOM 없음 |
| `src/home/cardListPage.ts` | 카드 목록 DOM 그리기와 휠·끌기·키 입력 (`showCardList`) |
| `src/home/previewMedia.ts` | 미리 보기 그림·영상·YouTube 썸네일 요소 (`previewElement`). 컷과 카드가 함께 쓴다 |
| `src/home/previews/` | 컷 미리 보기 그림·영상 파일 |
| `src/home/comicHome.test.ts` | 컷 배치와 콘텐츠 검사 |
| `src/home/cardArc.test.ts` | 카드 아치 배치·멈출 카드·정렬 검사 |
| `src/style.css`의 "메인 페이지" 부분 | 종이·컷·테두리·망점·재생 표시 스타일, 카드 목록(`.card-list`, `.arc-card`)과 보기 바꾸기 버튼(`.home-view-toggle`) 스타일 |

## 컷 배치 (`comicLayout.ts`)

- 컷은 안쪽 영역(가로 100 × 세로 150) 좌표의 **볼록 다각형**이고, 이웃 컷과 **변을 함께 쓰도록 틈 없이** 적는다. 컷 사이 여백(`gutter` 2)은 `placeCuts`가 각 컷의 변을 안쪽으로 `gutter / 2`씩 밀어 만든다. 바깥 여백은 `margin`(3)이다.
- 기본 배치는 사용자가 보여 준 그림을 따른 세 줄 여덟 컷이다.

| 줄 | 컷 | 모양 |
|---|---|---|
| 위 (y 0~44) | `a`, `b` | x 66에서 나눈 큰 컷과 작은 컷 |
| 가운데 (y 44~112) | `c`, `d`, `e`, `f` | 긴 사선 (0,60)→(100,94)이 위아래로 나누고, 위는 (56,44)→(50,77) 사선이, 아래는 (25,68.5)→(48,112) 사선이 다시 나눈다 |
| 아래 (y 112~150) | `g`, `h` | (64,112)→(67.4,150) 사선으로 나눈 두 컷 |

- 컷을 바꿀 때 사선 위의 꼭짓점은 그 사선 위에 정확히 놓아야 한다. 테스트가 컷 넓이의 합이 페이지 넓이와 같은지, 모두 볼록한지, id가 겹치지 않는지 검사한다.
- 컷 영역 위에 높이 `header`(20)의 제목 띠가 있고, `contents.json`의 `title`을 오림 글자([ransomText.md](ransomText.md), `letterSize` 72)로 띠 안에 맞춰 그린다. 제목은 영어만 쓴다 (`loadPageTitle`이 검사). 한 줄과 고르게 나눈 두 줄(`titleLineOptions`)을 모두 만들어 두고, 두 줄이 글자가 1.3배 넘게 커질 때만 두 줄을 쓴다.
- 종이는 화면을 꽉 채운다 (2026-11-24 사용자 요청, 모바일에서 위아래가 비어 보여서). 바탕과 종이가 같은 색이라 `#home`의 바깥 여백은 안전 영역만 두고, 여백은 종이 안의 `margin`이 맡는다.
- 원래 비율은 `(width + 2·margin) / (height + header + 2·margin)`(약 0.6)이다. 화면이 이보다 세로로 길면 `placeCuts(layout, 화면 비율)`이 종이를 그 비율로 늘인다. 늘인 길이의 `HEADER_SHARE`(15%)는 제목 띠가, 나머지는 컷 영역이 가져간다. 컷은 세로로 늘인 뒤에 여백을 내므로 여백 두께는 그대로다. 비율 `MIN_PAGE_ASPECT`(0.42)보다 좁게는 늘이지 않고, 화면이 더 넓으면 원래 비율로 높이에 맞춘다 (스크롤 없음).
- `comicPage.ts`는 `ResizeObserver`로 화면 크기가 바뀔 때마다 종이 크기(px), 컷 위치·`clip-path`, 테두리, 제목 줄 나눔을 다시 정한다.

## 컷 콘텐츠 (`contents.json`)

```json
{
  "contents": [
    { "title": "행성 산책", "added": "2026-11-24", "preview": { "image": "planet.jpg" }, "open": { "scene": "planet" } },
    { "title": "체스", "added": "2026-11-28", "preview": { "image": "chess.jpg" }, "open": { "game": "chess" } }
  ]
}
```

콘텐츠는 컷 id를 적지 않는다. **최근에 더한 콘텐츠가 첫 컷 `a`에 오고**, 그다음부터 컷 배치 순서(`a`, `b`, `c`, …)대로 채운다 (2026-11-28 사용자 요청, `placeContents`). 같은 날 더한 콘텐츠는 목록에서 뒤에 있는 것을 더 최근으로 본다. 콘텐츠보다 컷이 많으면 뒤쪽 컷이 빈 컷으로 남는다.

| 키 | 값 |
|---|---|
| `title` | 스크린 리더 이름과 마우스 툴팁. 화면에 글로 쓰지 않는다 |
| `added` | 더한 날 `YYYY-MM-DD`. 놓이는 순서를 정한다 |
| `preview` | 하나만: `image`(previews/의 그림. png·jpg·webp·gif·svg), `video`(previews/의 mp4·webm, 소리 없이 반복), `youtube`(영상 id → 16:9 썸네일 `maxresdefault`, 없으면 `mqdefault`) |
| `open` | 하나만: `scene`(이 사이트의 씬 id), `game`(이 사이트의 미니 게임 id, `GAMES`), `youtube`(영상 id, 새 탭), `url`(`https://` 주소, 새 탭) |

- 콘텐츠가 없는 컷은 망점 무늬 빈 컷으로 남고 누를 수 없다.
- 테스트가 콘텐츠 수가 컷 수를 넘지 않는지, 최근 콘텐츠가 첫 컷에 오는지, `scene`이 `SCENES`에, `game`이 `GAMES`에 있는지, 미리 보기 파일이 `previews/`에 있는지 검사한다.
- `open.youtube` 컷에는 가운데에 재생 삼각형을 얹는다.

### 컷에 콘텐츠를 넣는 절차

1. 미리 보기 그림을 `src/home/previews/`에 넣는다 (컷 상자 비율에 가깝게, 900px 안팎 JPEG). YouTube 썸네일을 쓰면 필요 없다.
2. `contents.json`의 `contents` 목록 **끝에** 오늘 날짜(`added`)로 항목을 더한다. 메인 페이지 첫 컷에 놓이고, 나머지는 한 칸씩 뒤로 밀린다.
3. `npm run test:only shared`로 검사한다 (메인 페이지는 `shared` 프로젝트다).

### 지금 놓인 순서 (2026-11-28)

| 컷 | 콘텐츠 | 더한 날 | 미리 보기 |
|---|---|---|---|
| `a` | 타워 뱀 | 2026-11-28 | `tower-snake.jpg`, 적 무리를 쏘는 화면 캡처 ([towerSnake.md](towerSnake.md)) |
| `b` | 룰렛 체스 | 2026-11-28 | `chess.jpg`, 3D 판 화면 캡처 ([chess.md](chess.md)) |
| `c` | 뱀 | 2026-11-28 | `snake.jpg`, 게임 화면 캡처 ([snake.md](snake.md)) |
| `d` | 바람 부는 초원 | 2026-11-25 | `meadow.jpg` ([meadow.md](meadow.md)) |
| `e` | 2048 | 2026-11-25 | `2048.svg`, 판 그림 ([game2048.md](game2048.md)) |
| `f` | 색칠 놀이 | 2026-11-24 | `coloring.jpg`, 다 칠한 집 화면 캡처 (문이 열려 방 안이 보이고, 그림자와 가로등 빛) ([coloring.md](coloring.md)) |
| `g` | 행성 산책 | 2026-11-24 | `planet.jpg` |
| `h` | 비어 있음 | | |

더한 날은 각 콘텐츠가 `contents.json`에 처음 들어간 커밋 날짜다. 예전에 컷 `b`·`c`에 넣었던 YouTube 시연 영상(Flower 모방 Unity 영상, 치킨차차 이식 영상)은 2026-11-25에 사용자 요청으로 뺐다.

`previews/planet.jpg`는 개발 서버의 `?scene=planet` 시작 화면에서 캔버스를 3:2로 잘라 900×600 JPEG로 저장했다.

## 화면

- 컷은 컷 상자 크기의 `<a>`(콘텐츠 없음은 `<div>`)에 `clip-path: polygon(...)`을 걸어 모양을 낸다. 누르는 영역도 다각형 안으로 잘린다.
- 테두리는 `clip-path`에 잘리지 않게 종이 위에 SVG 다각형으로 따로 그린다 (`vector-effect: non-scaling-stroke`, 3px). 마우스를 올리거나 키보드로 고른 컷은 테두리가 주황으로 굵어지고 그림이 살짝 커진다.

## 카드 목록 보기 (`cardArc.ts`, `cardListPage.ts`)

사용자가 보여 준 타로 카드 그림을 따라 2026-11-29에 더했다. 오른쪽 아래 둥근 버튼(`.home-view-toggle`)이 코믹 프레임과 카드 목록을 오간다. 버튼에는 바꿀 보기의 그림(부채꼴 카드 셋, 사선으로 나눈 컷)을 그린다.

- **순서:** `contents.json`의 콘텐츠를 `newestFirst`로 최근에 더한 것부터 늘어놓는다. 맨 앞(왼쪽 끝)이 가장 최근 콘텐츠다. 컷 수 제한이 없어 콘텐츠를 모두 보여 준다.
- **카드:** 비율 0.7(`CARD_ASPECT`)의 종이색 카드 안에 둥근 그림 칸을 두고, 그림 칸의 왼쪽 위·오른쪽 아래 모서리에 홈을 파서 가는 곳 표시를 그린다 (씬은 고리 행성, 미니 게임은 네 갈래 별, YouTube는 재생 삼각형, 외부 주소는 화살표). 제목 글은 쓰지 않고 `title`·`aria-label`에만 둔다. 위에는 코믹 프레임과 같은 오림 글자 제목을 한 줄로 둔다.
- **배치 (`arcLayout`):** 카드 높이는 화면 높이의 58%, 좁은 화면에서는 카드 너비가 화면 너비의 72%를 넘지 않게 정한다. 카드 중심은 반지름 `카드 높이 × 1.7`인 원 위에 놓이고, 원의 맨 위(화면 가로 가운데, 높이 56%)가 포커스 자리다. 이웃 카드 사이는 호를 따라 카드 너비의 82%다.
- **모양 (`cardPose`):** 포커스에서 `offset`장 떨어진 카드는 각 `offset × step`만큼 호를 따라 돌아 내려가고 그만큼 기운다. 한 장 떨어질 때까지 크기는 86%까지 줄고 어둡게 덮는 정도(`--dim`, `::after`의 불투명도)는 0.5까지 오르며, 그 뒤로 한 장마다 0.08씩 더 어두워진다 (최대 0.7). 포커스에 가까울수록 앞에 그린다. 호의 옆(90°)을 넘으면 숨긴다.
- **넘기기:** 자리(`position`)는 소수로 다루고 가려는 카드(`target`)로 지수 감쇠하며 다가간다. 움직일 것이 없으면 프레임을 멈춘다.
  - 마우스 휠: 한 칸(값 50 이상)에 카드 한 장, 여러 칸이 한 이벤트로 오면 100마다 한 장. 트랙패드처럼 잘게 오는 값은 따라가다가 140ms 멈추면 가까운 카드에 맞춘다.
  - 끌기(마우스·터치): 6px을 넘게 움직여야 끌기로 보고 포인터를 붙잡는다. 그 전에 놓으면 누르기다. 놓을 때 빠르기(카드/초)의 0.18배, 최대 두 장을 더 간다(`snapIndex`). 목록 끝을 넘기면 넘친 만큼의 30%만 따라간다(`rubberBand`). 끌고 난 뒤의 누르기는 버린다. `.card-list`의 `touch-action: none`이 브라우저 스크롤·확대를 막는다.
  - 키: ←↑/→↓로 한 장, Home/End로 처음·끝. Tab으로 카드를 고르면(키보드 포커스만) 그 카드로 넘어간다.
  - 누르기: 포커스 카드를 누르면 그 콘텐츠로 가고, 옆 카드를 누르면 열지 않고 그 카드로 넘어간다.
- 포커스한 카드 번호는 `sessionStorage`의 `gameblog.cardIndex`에 두어, 콘텐츠에 들어갔다 돌아오면 그 카드에서 다시 시작한다.

## 브라우저 확인 (2026-11-24, 개발 서버)

| 항목 | 결과 |
|---|---|
| 800×600 | 종이가 화면 높이에 맞고, 여덟 컷과 사선이 그림과 같은 배치. `a`에 행성 그림, `b`·`c`에 YouTube 썸네일과 재생 표시, 나머지는 망점 빈 컷 (당시. 2026-11-25에 사용자 요청으로 YouTube 컷 `b`·`c`를 비웠다) |
| 375×812 (모바일) | 종이가 화면 너비에 맞고 스크롤 없음 |
| 412×700, 412×880 (모바일, 2026-11-24 늘이기 뒤) | 종이가 화면 위아래까지 차고, 제목이 한 줄로 화면 너비를 채움. 늘인 컷도 여백 두께가 같음 |
| `a` 마우스 올림 | 테두리 강조, 그림 확대 |
| `a` 클릭 → `?scene=planet` | 행성 시작 화면, `gl.getError()` 0. "메인으로"를 누르면 메인 페이지로 돌아옴 |
| 콘솔 오류 | 없음 |

확인하지 않은 것: 실제 터치 기기, `video` 미리 보기(아직 쓰는 컷 없음), YouTube 새 탭 열림(링크 속성만 확인).

### 카드 목록 보기 (2026-11-29, 개발 서버)

| 항목 | 결과 |
|---|---|
| 800×600 | 제목 아래 가운데 카드가 똑바로 서고, 양옆 카드가 호를 따라 내려가며 기울고 어두워짐. 모서리 홈에 표시 그림 |
| 휠 세 칸 | 세 장 넘어감 |
| 끌기 | 끈 방향으로 넘어가고 링크는 열리지 않음 |
| 옆 카드 누르기 | 열리지 않고 그 카드로 넘어감. 포커스 카드를 누르면 그 콘텐츠로 감 (`?game=snake`) |
| Tab, → | 키보드 포커스와 포커스 카드가 함께 넘어감 |
| 375×812 (모바일) | 카드가 화면 너비의 72%, 양옆 카드가 가장자리에 조금 보임. 끌기로 넘어감 |
| 보기 바꾸기 | 코믹 프레임(컷 8개)과 카드 목록을 오가고, 고른 보기가 다시 열 때 남음 |
| 콘솔 오류 | 없음 |

확인하지 않은 것: 실제 터치 기기의 스와이프 느낌, 트랙패드 휠.
