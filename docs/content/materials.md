# 재질 격자 (`?content=materials`)

한 캐릭터 모양(구·둥근 큐브 몸 + 눈 둘)에 입힌 스타일 재질 아홉 가지를 3 × 3으로 나란히 보는 고정 카메라 씬이다 (2026-12-16 사용자 요청). 카메라 조작은 없고, 젤리만 눌러 볼 수 있다. 검토와 용어집은 [plans/materialStyles.md](../plans/materialStyles.md).

- **기준:** main `8eeaa6d` 이후 (2026-12-16)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더", "three.js"
- **관련:** [lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md) (블룸)

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/materials/`) |
|---|---|
| 아홉 스타일 목록·격자 자리·카메라 | `styles.ts` (GPU 없음, `materials.test.ts`) |
| 칸 조립(몸·눈·둘레 빛 껍데기·뒤 장식·속 물체), 티타늄·점토·툰 재질 | `graphics/materialsLayer.ts` |
| 반투명 재질(Frosted, Jelly), 젤리 정점·법선 눌림 | `shaders/glass.ts` |
| 젤리 눌림 스프링·누른 점 찾기 | `jelly.ts` (GPU 없음, `jelly.test.ts`), 포인터·uniform 잇기는 `graphics/materialsLayer.ts` |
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
| Jelly Squish | 구 | 반투명 보라 + 덜 흐린 뒷배경 읽기, 속에 노란 물체·눈, 쉴 때 위아래 출렁임 + 누르면 눌렸다 되튐 (아래 "젤리 누르기") |
| Toon Shade | 큐브 | 공용 `toon`(3단 음영) + `outline`(뒤집은 껍데기) |

몸마다 보는 각이 달라 보이도록 천천히 돌고 기울어진다. 눈은 자체 발광 단색 알약이다.

칸마다 몸 위에 "번호 이름" 이름표가 뜬다 (2026-12-17 사용자 선택). 아홉 줄을 세로로 쌓은 캔버스 그림 한 장(기기 글꼴, 리소스 없음)과 판 아홉 장을 합친 메시 하나라 그리기 호출 하나다. 이름표는 칸과 함께 돌지 않고 빛도 받지 않는다. 글자색은 블룸 문턱 바로 아래라 거의 번지지 않는다.

## 젤리 누르기

2026-12-17 사용자 선택. 마우스·터치로 젤리 몸을 누르면 누른 점의 방향(몸 좌표에서 그 점의 바깥 방향)으로 눌렸다가 서너 번 출렁이며 선다.

- **누른 점:** 캔버스 `pointerdown` → 카메라 광선(`pickRay`) → 젤리 칸 가운데 반지름 1 구와 만남(`raySphere`) → 칸의 돌림을 거꾸로 걸어 몸 좌표로. 마우스를 젤리 위에 올리면 손가락 커서가 된다.
- **스프링:** `JellySpring`, 덜 감쇠한 스프링 하나(눌림 양 `amount`, 축 `axis`)를 1/120초 걸음으로 푼다. 출렁이는 중(|눌림| ≥ 0.15)에 또 누르면 축은 그대로 두고 속도만 더한다. 값은 `JELLY_SPRING`, 한도는 `SQUISH_LIMIT`.
- **변형:** 축 방향 1 − s배, 옆 1 + s/2배의 선형 눌림을 쉴 때 출렁임(y 축) 다음에 겹친다. 몸과 둘레 빛 껍데기는 `jellyPosition`(`positionNode`)이 정점을 옮기고 법선은 역전치로 고쳐 `normalLocal`에 넣는다 (가장자리 빛·굴절이 눌린 모양을 따른다). 속 물체·눈은 같은 행렬(`squashMatrix`)을 CPU에서 묶음 하나에 건다. CPU 일은 값 몇 개뿐이다.

## 함정·남은 일

- 반투명 몸은 그리기 순서가 정한다: 둘레 빛 껍데기(0) → 불투명 몸(1) → 반투명 몸(2). 껍데기는 뒷면만 그려 몸 안쪽이 불투명이면 깊이로 가려진다.
- `viewportMipTexture`는 몸을 그릴 때 화면을 복사한다. 반투명 몸이 둘이라 괜찮지만 많아지면 비용이다.
- 젤리 누르기는 몸 전체를 한 축으로 누르는 선형 변형이라, 누른 자리만 오목하게 패지는 않는다. 누른 자리는 변형 전 구로 찾는다.
- 별 모양 몸은 없다. 이름표는 몸 위에 떠 있고, 그림처럼 젤리 몸 속에서 번지지는 않는다. 기기 글꼴이라 기기마다 글자 모양이 조금 다르다.
- 화면은 클라우드 헤드리스 Chromium(WebGL2 대체)으로 확인했다. 실제 WebGPU 화면은 로컬에서 확인이 필요하다.
- 메인 페이지 목록(`contents.json`)에는 아직 없다.
