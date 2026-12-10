# CRT 모니터

[home.md](../home.md)에서 나눈 문서다. 기준 커밋과 규칙은 상위 문서에 있다.

2026-12-10 사용자 요청, 주인공 장치로 바꿀 계획(1단계: 책상 안쪽 `monitor`에 세움, 지금 구도 밖). 모델은 `tools/blender/crtMonitor.py`로 만든(`npm run assets:build -- handheld/crt-monitor`) `handheld/crt-monitor`. 화면 메시 `crt_screen`의 UV는 보이는 화면에 0~1이고 불러올 때 v를 뒤집어 렌더 타깃(`screen.target`, 640 × 480)과 맞춘다. `screen.scene`에 그린 것이 화면에 나온다 (`setSource`, 처음은 UV 격자).

- **모델:** `crt_case`(베젤·브라운관 몸통·받침·버튼, 재질 하나)와 `crt_screen`(구 반지름 1.3m 곡면, 40 × 30칸). 미터 단위, glTF 앞이 +z, 원점은 받침 바닥 가운데. 상표·글자는 넣지 않는다.
- **화면 재질:** `MeshBasicMaterial`에 타깃 텍스처를 입히고 만들 때 `writeSrgbToTarget`을 바로 건다 (모델이 스크린 패스보다 늦게 와도 sRGB가 맞게).
- **그리기:** `handheldView.ts`의 그리기 차례에서 `monitor.render(renderer)`가 내용이 바뀌었을 때만 타깃에 다시 그린다.
