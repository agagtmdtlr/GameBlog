# 프레임 측정

- **기준 커밋:** `56a2c73`
- **규칙:** [rules/world.md](../rules/world.md)의 "컨셉" (화면 글의 예외)
- **색인:** [docs/README.md](../README.md)

메인 페이지·모든 씬·미니 게임의 왼쪽 위 구석에 지금 프레임 수를 띄운다 (2026-12-06 사용자 요청). 개발 서버와 배포 사이트 모두에 뜬다. 측정은 공용 모듈 하나가 하고, 다른 곳은 그 값을 읽는다.

## 파일

| 파일 | 역할 |
|---|---|
| `src/lib/frameMeter/meter.ts` | `FrameMeter`: 프레임 시각(ms)을 받아 0.25초(`FRAME_WINDOW_SECONDS`)마다 FPS·평균·최대 프레임 시간(`FrameStats`)을 낸다. DOM·타이머가 없어 테스트(`meter.test.ts`)가 직접 시각을 넣는다. 1초보다 긴 틈(탭을 가렸다 돌아옴)은 버리고 새로 모은다. `formatFrameStats`는 표시 글 `60 FPS  16.7 ms` |
| `src/lib/frameMeter/frameCounter.ts` | `showFrameCounter`: `.frame-counter` 표시를 붙이고 자기 `requestAnimationFrame` 고리로 측정기를 돌린다(한 번만 붙음). `latestFrameStats`: 마지막 수치 |
| `src/main.ts` | `main()` 맨 앞에서 `showFrameCounter()`를 불러 메인 페이지·씬·미니 게임 모두에 붙인다 |
| `src/style.css` `.frame-counter` | 왼쪽 위 구석(안전 영역 안), 높이 12px, `z-index` 최상(로딩 화면·편집기 위), `pointer-events: none` |

## 동작과 주의

- 콘텐츠의 그리기 고리와 따로 rAF를 돌려 브라우저가 실제로 화면을 내는 빠르기를 잰다. 콘텐츠가 그리기를 건너뛰는 프레임(멈춤, 움직임 줄이기)이 있어도 화면 갱신 빠르기는 그대로 보인다.
- 미니 게임의 왼쪽 위 버튼은 `top: 12px`라서 표시 높이를 12px로 두어 겹치지 않게 했다. 글꼴·여백을 키우면 버튼과 겹친다.
- DOM 요소라 캔버스 `toDataURL`로 찍는 미리 보기 그림([home.md](home.md) "미리 보기 최신화")에는 들지 않는다. 랜딩 에이전트의 사이트 스크린샷에는 보인다.
- 콘텐츠 디버그 보기가 FPS를 보이려면 따로 재지 말고 `latestFrameStats()`를 읽는다 (구체 들판 `debugPanel.ts`, 그 패널은 표시 밑 `top: 28px`).
