# 작업 흐름: 미리 보기 자리

작업 브랜치 화면을 띄우는 미리 보기 자리(하나, 포트 25180)를 받고 돌려주는 법과 Windows 포트 예약 문제.

- **기준:** main `e391414` (2026-12-11)

[workflow.md](../workflow.md)의 한 부분이다. 결정 번호는 그 문서에 있다.

## 미리 보기 자리

**자리는 하나, 포트도 하나(25180)다. 다른 브랜치가 쓰고 있으면 순번을 받고 기다린다** (M8).

```
npm run task:preview               자리 받기 (워크트리에서). 못 받으면 "N번째"를 알리고 종료 코드 75
preview_start {name: "preview"}    앱에서 서버 띄우기
… 확인 …
preview_stop                       훅이 자리를 돌려준다 (손으로는 npm run task:preview -- --release)
```

| 일 | 동작 |
|---|---|
| 받기 | `task:preview`가 `preview.lock`을 잠깐 잡고 `preview/owner.json`을 본다. 비었거나, 이미 내 자리거나, 넘겨받을 수 있으면 받는다. 아니면 순번(`preview-queue.json`)을 받는다. 조금 뒤 다시 친다. 15분 안 다시 오지 않은 순번은 버린다. 자리가 나면 순번 맨 앞 브랜치가 받는다 |
| 넘겨받기 | 주인 워크트리가 없거나, 주인 서버가 꺼진 채 10분(`PREVIEW_IDLE_MS`)이 지나면 기다리던 다음 브랜치가 받는다. "꺼진 지 얼마"는 주인 기록의 `seen`(받은 때, 실행기가 서버를 띄운 때, 누군가 서버가 켜진 것을 본 때)으로 잰다 |
| 켜짐 확인 | `task.mjs`의 `portInUse`가 `127.0.0.1`과 `::1`에 차례로 붙어 본다. vite는 `localhost`를 ::1로만 열 수 있어 IPv4만 보면 켜진 서버를 꺼진 것으로 본다 |
| 돌려주기 | 확인이 끝나면 `preview_stop`. `PostToolUse` 훅이 이 세션이 받은 자리면 돌려준다. `--release`는 서버가 켜져 있으면 거절한다. 정리(`enqueue` 반영·`drop`)도 돌려주고 순번을 버린다 |
| 실행 | `.claude/launch.json`의 `preview`가 원래 폴더에서 `node tools/dev/slot.mjs`를 부른다. 실행기는 자리 주인 워크트리를 작업 폴더로 그 워크트리의 `node_modules/vite/bin/vite.js`를 `<기록 인자> <명령 인자> --port 25180 --strictPort`로 띄운다. 환경 변수는 `{ 기록, 지금 환경, GAMEBLOG_BRANCH: <브랜치> }`. 첫 줄에 `preview: <브랜치> (<워크트리>)`를 찍는다 |

- 워크트리의 설정·플러그인이 쓰이므로 튜닝 저장은 그 워크트리 파일로, 리소스는 그 브랜치 자리로 간다 (M12). 브라우저 저장소는 열쇠에 브랜치 이름 공간이 붙어 섞이지 않는다 (M13).
- **남의 화면을 보지 않게:** 자리를 넘겨받은 뒤 옛 주인이 `preview_start`만 하면 새 주인 화면이 뜬다. 그래서 `preview_start` 직전에는 늘 `task:preview`를 친다. `PreToolUse` 훅(`guardPreview.mjs`)이 대화 기록(`transcript_path`)에서 이 세션의 마지막 `task:preview`와 그 폴더(`cd`·`Set-Location`을 따라감)를 찾아, 받기가 아니거나 지금 주인의 워크트리가 아니면 `preview_start {name: "preview"}`를 막는다. 다른 이름의 `preview_start`는 두고, 기록을 읽지 못하면 막지 않는다. 빈 자리를 부르면 실행기도 안내하고 끝난다.
- 개발 서버 모드만이다(리소스를 같은 출처 `/__assets/`로 내주어 R2 CORS가 필요 없다). 빌드 미리 보기는 원래 폴더 4173만 쓴다.
- `npm run edit`·`layout`도 같은 자리를 받는다 ([../environments.md](../environments.md) "고르기 메뉴"). 클라우드 세션에는 자리가 없다.

## 포트 예약

서버가 `listen EACCES: permission denied ::1:<포트>`로 바로 끝나면, 다른 프로그램이 포트를 쓰는 것(`EADDRINUSE`)이 아니라 **Windows가 그 포트를 예약해 둔 것**이다.

- **원인:** 이 PC의 TCP 동적 포트 범위가 기본값(49152~65535)이 아니라 1025~15000이다. Hyper-V·WSL·Docker가 쓰는 `winnat`이 그 안에서 100개씩 포트를 예약하고, 자리는 재부팅마다 바뀐다. 개발 서버 포트(25173·25174·25180)는 두 범위 밖이라 괜찮고, 4173은 R2 CORS 때문에 그대로라 막힐 수 있다.
- **알아보기:**

  ```powershell
  netsh interface ipv4 show excludedportrange protocol=tcp
  netsh int ipv4 show dynamicport tcp
  ```

  포트가 예약 범위 안이고 `Start Port`가 1025면 이 문제다.
- **고치기 (관리자 PowerShell, 사용자가 한다):** 동적 범위를 기본값으로 되돌리고 재부팅한다. 일부러 범위를 바꾼 프로그램이 있는지 먼저 본다.

  ```powershell
  netsh int ipv4 set dynamic tcp start=49152 num=16384
  netsh int ipv6 set dynamic tcp start=49152 num=16384
  ```

  재부팅 없이 한 번만 풀려면 `net stop winnat` 뒤 `net start winnat` (다시 막힐 수 있다).
- 세션은 이 설정을 바꾸지 않는다. 막히면 사용자에게 알리고, 고칠지 테스트만으로 반영할지 묻는다. 새 포트는 15001~49151 안에서 브라우저가 막는 포트(6000, 6665~6669, 10080 등)를 피해 고른다.
