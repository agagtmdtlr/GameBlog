# 재질 격자 (`?content=materials`)

한 캐릭터 모양(구·둥근 큐브 몸 + 눈 둘)에 입힌 스타일 재질 아홉 가지를 3 × 3으로 나란히 보는 고정 카메라 씬이다 (2026-12-16 사용자 요청). 조작은 없다. 검토와 용어집은 [plans/materialStyles.md](../plans/materialStyles.md).

- **기준:** main `8eeaa6d` 이후 (2026-12-16)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더", "three.js"
- **관련:** [lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md) (블룸)

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/materials/`) |
|---|---|
| 아홉 스타일 목록·격자 자리·카메라 | `styles.ts` (GPU 없음, `materials.test.ts`) |
| 칸 조립(몸·눈·둘레 빛 껍데기·뒤 장식·속 물체), 티타늄·점토·툰 재질 | `graphics/materialsLayer.ts` |
| 반투명 재질(Frosted, Jelly) | `shaders/glass.ts` |
| 자체 발광 재질(Quicksand, Aurora, Sunset, Cathode), 눈 | `shaders/emissive.ts` |
| 프레넬 림·둘레 빛 껍데기 | `shaders/common.ts` |
| 이름표(그림·판) | `graphics/labels.ts`, 자리·크기는 `styles.ts`(`labelCenter`, `LABEL_SIZE`) |
| 빛 방향·배경·블룸 | `tuning.ts`·`tuning.json` |

## 스타일별 구현

| 스타일 | 몸 | 만든 법 |
|---|---|---|
| Frosted Membrane | 구 | `viewportMipTexture`로 뒤 화면을 밉 5단으로 흐려 읽고 푸른 색을 입힘 + 프레넬 림 + 둘레 빛. 뒤에 색 막대를 세워 흐림이 보이게 한다 |
| Quicksand Glow | 구 | 어두운 남색 몸, 프레넬 가장자리를 `fbm3` 노이즈가 흔드는 노랑~주황으로 채움 + 둘레 빛 |
| Cathode Tube | 큐브 | 화면 픽셀 기준 가로 줄(5px)·낟알(3px)·밝기 깜박임. 윤곽 계단은 아직 없다 |
| Brushed Titanium | 구 | 공용 PBR 금속 + 방 환경 맵. 이방성(솔질 결)은 아직 없다 |
| Clay Blank | 큐브 | 공용 PBR 거친 점토 무늬(`clay`) |
| Aurora Edge | 구 | 거의 검은 몸, 프레넬 값으로 파랑 → 보라 → 분홍 |
| Sunset Neon | 큐브 | 몸 좌표 y로 위 노랑·아래 주황(휜 경계) + 안쪽 흰 테두리 + 둘레 빛 |
| Jelly Squish | 구 | 반투명 보라 + 덜 흐린 뒷배경 읽기, 속에 노란 물체·눈, 위아래로 눌렀다 폄(`positionNode`, 시간으로 자동) |
| Toon Shade | 큐브 | 공용 `toon`(3단 음영) + `outline`(뒤집은 껍데기) |

몸마다 보는 각이 달라 보이도록 천천히 돌고 기울어진다. 눈은 자체 발광 단색 알약이다.

칸마다 몸 위에 "번호 이름" 이름표가 뜬다 (2026-12-17 사용자 선택). 아홉 줄을 세로로 쌓은 캔버스 그림 한 장(기기 글꼴, 리소스 없음)과 판 아홉 장을 합친 메시 하나라 그리기 호출 하나다. 이름표는 칸과 함께 돌지 않고 빛도 받지 않는다. 글자색은 블룸 문턱 바로 아래라 거의 번지지 않는다.

## 함정·남은 일

- 반투명 몸은 그리기 순서가 정한다: 둘레 빛 껍데기(0) → 불투명 몸(1) → 반투명 몸(2). 껍데기는 뒷면만 그려 몸 안쪽이 불투명이면 깊이로 가려진다.
- `viewportMipTexture`는 몸을 그릴 때 화면을 복사한다. 반투명 몸이 둘이라 괜찮지만 많아지면 비용이다.
- 젤리의 찌그러짐은 정점만 움직이고 법선은 그대로다 (작은 폭이라 티가 덜 난다). 눌러 보는 상호작용(CPU 스프링)은 아직 없다.
- 별 모양 몸은 없다. 이름표는 몸 위에 떠 있고, 그림처럼 젤리 몸 속에서 번지지는 않는다. 기기 글꼴이라 기기마다 글자 모양이 조금 다르다.
- 화면은 클라우드 헤드리스 Chromium(WebGL2 대체)으로 확인했다. 실제 WebGPU 화면은 로컬에서 확인이 필요하다.
- 메인 페이지 목록(`contents.json`)에는 아직 없다.
