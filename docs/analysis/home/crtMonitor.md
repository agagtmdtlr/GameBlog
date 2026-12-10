# CRT 모니터

[home.md](../home.md)에서 나눈 문서다. 기준 커밋과 규칙은 상위 문서에 있다.

메인 페이지의 주인공 장치다 (2026-12-10 사용자 요청·결정: 모니터가 주인공, 게임기는 모니터 앞 책상 소품으로 남김, 화면은 컬러 + CRT 느낌). 코드는 `handheld/graphics/deskMonitor.ts`, 배치는 `layout.json`의 `monitor`.

- **모델:** `tools/blender/crtMonitor.py`로 만든 리소스 `handheld/crt-monitor` (`npm run assets:build -- handheld/crt-monitor`). `crt_case`(베젤·브라운관 몸통·받침·버튼, 재질 하나)와 `crt_screen`(구 반지름 1.3m 곡면, 40 × 30칸). 미터 단위, 월드 1 = 9cm(가로 약 4.5), 원점은 받침 바닥 가운데. 세운 뒤 그룹 좌표가 Blender 좌표와 같다. 상표·글자는 넣지 않는다. 치수를 바꾸면 `deskMonitor.ts`의 `SHAPE`(화면 가운데, 구도 윤곽, 버튼 자리)도 고친다.
- **화면 UV와 렌더 타깃:** `crt_screen`의 UV는 보이는 화면에 0~1이고 불러올 때 v를 뒤집어 렌더 타깃(`screen.target`, 640 × 480)과 맞춘다. `screen.scene`을 `screen.camera`(x −0.5~0.5, y −0.375~0.375)로 그린 것이 화면에 나온다. 유리 재질은 `MeshBasicMaterial`이고 만들 때 `writeSrgbToTarget`을 바로 건다 (모델이 스크린 패스보다 늦게 와도 sRGB가 맞게).
- **화면 내용:** `handheldPage.ts`가 지금 콘텐츠의 미리 보기(그림·영상)를 `view.showOnMonitor`로 넘기면 4:3로 가운데를 잘라 캔버스에 그리고, CRT 셰이더(`CRT_SHADER`: 주사선 240줄, 세로 RGB 무늬, 가장자리 어둡게, 밝은 곳 번짐, 옅은 깜빡임)로 타깃에 그린다. 바꿀 때는 0.35초 동안 가운데 가로줄로 접혔다 번쩍이며 펴진다. 영상은 액정과 같은 간격으로 `monitorFrameChanged`가 다시 그린다. 타깃은 바뀔 때만 다시 그린다 (`render`).
- **구도·초점:** `deskScene.ts`의 `cameraBody`(구도 윤곽·겨누는 곳)와 `screenCenter`(피사계 심도 초점·먼지)가 모니터를 따른다. 카메라 값은 `layout.json`의 `camera`(숙임 −30°로 조금 내려다보고, 거리 1.55배·겨누기 아래로 0.9로 앞 책상의 게임기까지 넣음). 모니터가 커서 카메라가 멀어 `FAR`는 60.
- **누르기:** 화면을 누르면 열기, 좌우로 밀면 넘기기(게임기 화면과 같다). 아래 띠의 십자판 왼쪽·오른쪽 반은 이전·다음, 전원 버튼은 열기, 왼쪽 세 버튼은 처음. 케이스는 메시 하나라 누른 자리(그룹 좌표)로 버튼을 가리고, 버튼이 눌려 들어가지는 않는다. 게임기 버튼·화면도 그대로 쓴다.
- **빛:** 케이스는 공용 PBR(유광 플라스틱)에 방 빛 2.4배(`roomBoost`). 해 질 녘 방이 푸르러 회백색 케이스도 푸르게 보인다. 창 틈새 빛줄기 상자(`LIGHT_SHAFT_BOX`)와 반사띠 방향은 아직 게임기 둘레 기준이다.
