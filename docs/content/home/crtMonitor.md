# CRT 모니터

메인 페이지의 주인공 장치인 CRT 모니터 두 대의 모델, 화면 그리기, 누르기, 저녁 방 빛을 다룬다. [home.md](../home.md)에서 나눈 문서다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../../rules.md)의 "컨셉", "리소스"

코드는 `src/content/home/handheld/graphics/deskMonitor.ts`, 배치는 `layout.json`의 `monitor`(오른쪽, 주인공)와 `monitor2`(왼쪽, 같은 종류). 화면은 컬러 미리 보기에 CRT 느낌을 얹는다.

## 두 대

- **오른쪽 `monitor`:** 화면 가운데 크게 서고 왼쪽 앞으로 조금 돌아 있다. 지금 콘텐츠를 띄운다. 피사계 심도 초점(`focusOutline`)·먼지 초점(`screenCenter`)이 이 모니터를 따라간다. 카메라는 따라가지 않는다 (L5).
- **왼쪽 `monitor2`:** 뒤에서 오른쪽 앞으로 돌아 화면 왼쪽 끝에 잘려 보인다. 다음 콘텐츠를 띄우고(`showOnSideMonitor`, 마지막이면 꺼진 화면), 화면을 누르면 다음 콘텐츠로 넘어간다(`onSideScreen`). 배치 파일에 없으면 한 대만 그린다.
- 두 모니터의 대칭 V자 배치는 주인공이 흐려서 비대칭으로 두었다. 모니터를 옮기면 카메라 값([home.md](../home.md) "카메라")도 다시 본다.

## 모델

- 리소스 `handheld/crt-monitor`는 `tools/blender/crtMonitor.py`가 만든다: `npm run assets:build -- handheld/crt-monitor` ([assets.md](../../tools/assets.md)).
- 메시 둘: `crt_case`(비스듬한 경사를 낸 앞 베젤, 이음선 홈, 한 번 꺾여 좁아지는 몸통과 위쪽 환기구, 받침, 버튼. 재질 하나)와 `crt_screen`(구 반지름 1.3m 곡면, 40 × 30칸, 보이는 화면에 UV 0~1).
- 미터 단위, 원점은 받침 바닥 가운데. 월드 1 = 9cm로 키워(가로 약 4.5) 책상 판에 세운다. 세운 뒤 그룹 좌표가 Blender 좌표(x 오른쪽, −y 앞, z 위)와 같다. 상표·글자는 없다.
- **함정:** 치수를 바꾸면 `deskMonitor.ts`의 `SHAPE`(화면 가운데, 구도 윤곽, 감싼 공 반지름, 버튼 자리)도 고친다.

## 화면

- **렌더 타깃:** 불러올 때 v를 뒤집어 `screen.target`(640 × 480)과 맞춘다. `screen.scene`을 `screen.camera`(x −0.5~0.5, y −0.375~0.375)로 그린 것이 그대로 화면에 나온다. 타깃은 바뀔 때만 다시 그린다(`render`).
- **유리 재질:** `MeshBasicMaterial`에 만들 때 `writeSrgbToTarget`을 바로 건다 (모델이 스크린 패스보다 늦게 와도 sRGB가 맞게).
- **내용:** `handheldPage.ts`가 미리 보기(그림·영상)를 넘기면 4:3로 가운데를 잘라 캔버스에 그리고 `CRT_SHADER`로 타깃에 그린다: 주사선 240줄, 세로 RGB 무늬, 가장자리 어둡게, 밝은 곳 번짐, 옅은 깜빡임, 볼록 유리에 비친 사선 광택과 위 가장자리 반사. 바꿀 때 0.35초 동안 가로줄로 접혔다 번쩍이며 펴진다. 영상은 액정과 같은 간격으로 `frameChanged`가 다시 그린다.

## 누르기

화면을 누르면 열기, 좌우로 밀면 넘기기. 아래 띠의 십자판 왼쪽·오른쪽 반은 이전·다음, 전원 버튼은 열기(`start`), 왼쪽 버튼 줄은 처음(`select`). 케이스는 메시 하나라 누른 자리(그룹 좌표, `SHAPE.buttons`)로 버튼을 가리고, 버튼은 눌려 들어가지 않는다.

## 방 빛

값은 `duskRoom.ts`의 `DUSK`·`ROOM_LIGHT`와 `style.css`의 `.handheld-frame` 벽 그러데이션에 있다.

- **모니터 화면 빛 (2026-12-13 사용자 요청):** 노을 창빛과 비슷한 몫으로 방을 밝힌다 (방 빛 `ENVIRONMENT_INTENSITY` 0.25). 두 화면은 공용 PBR 화면 빛(`screenLight.ts`의 `SCREEN_LIGHTS`, [lib/shading.md](../../lib/shading.md))으로 앞쪽 소품(키캡 윗면, 받침, 잡지, 책상 광택, 옆 모니터)을 비춘다. `handheldView`가 매 프레임 화면 가운데·앞쪽·평균색 × `SCREEN_LIGHT.intensity`를 넣는다. 새 PBR 소품 재질에도 `screenLights: SCREEN_LIGHTS`를 넣는다.
- **창빛:** 왼쪽 벽 창으로 노을빛(`sunColor`)이 든다 ([home.md](../home.md) "게임기와 책상 보기"). 빛줄기(`lightShafts`)도 같은 색이다.
- **케이스:** 공용 PBR 유광 플라스틱에 방 빛 배수 `roomBoost`와 아주 옅은 중립 자체광 `caseFill`. 앞면은 옆 모니터 화면 빛을 받는다.
- **화면 빛 번짐 (`MONITOR.glow`):** 장면에서 가장 밝은 것은 화면이다. 모니터 그룹의 더하기 판(`monitor-glow`)이 화면 앞 책상과 장패드를 반타원으로 밝히고, 색은 지금 화면 그림의 평균색 × `strength` + 푸른 바탕빛이다. 책상 면 위 판이라 소품 자체는 밝히지 않는다.
- **함정:** 베젤 앞면에 세운 둘레 빛 판은 안쪽 유리와 비스듬히 볼 때 어긋나 흰 선이 남는다. 화면 둘레를 밝히려면 셰이더 안에서 한다.
