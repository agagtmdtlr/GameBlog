# 바람 부는 초원 씬 분석

언덕진 넓은 분지를 빽빽한 잔디가 덮고, 바람 물결이 잔디를 눕히며, 땅이 바다처럼 너울지는 비 오는 흐린 날의 지형 씬(`src/content/meadow/`, `?scene=meadow`)이다. 1인칭 캠코더 화면으로 본다. 콘텐츠 하나에 딸린 문서라 짧게 둔다: 값은 대부분 튜닝(편집기)에 있고, 바꿔 온 과정과 브라우저 확인 기록은 git 기록에 있다.

- **규칙:** [rules/world.md](../rules/world.md)의 "컨셉", "구조", [rules/threejs.md](../rules/threejs.md)
- **함께 쓰는 계층:** 씬 정의 [architecture.md](architecture.md), 스크린 패스 [screenPass.md](screenPass.md), 편집기 [tuningEditor.md](tuningEditor.md)
- **분석 기준:** `feature/meadow-scene` (2026-11-25, 커밋 `101143a` 위)부터 2026-12-02 스크린 패스 모듈화까지, 2026-12-04 줄임

## 고칠 곳

보이는 값(색, 세기, 거리, 크기)은 거의 모두 튜닝이다: 개발 서버 `?scene=meadow&edit`에서 바꿔 저장하면 `tuning.json`에 들어가고, 페이지(셰이더 11장)·범위는 `tuning.ts`에 있다. 튜닝이 아닌 모양·배치 상수는 아래 파일이다 (경로는 `src/content/meadow/` 기준).

| 하고 싶은 것 | 파일·상수 |
|---|---|
| 언덕, 땅 너울(높이·파장·방향·빠르기), 분지 가장자리, 갈 수 있는 반지름 | `objects/meadowTerrain.ts`의 `MEADOW` (`swells`). 너울 세기는 튜닝 `ground` |
| 땅 격자 | `graphics/groundLayer.ts`의 `GROUND_GRID`, `shaders/ground.*` |
| 잔디 격자(칸 크기·수·거리 몫·잎 폭) | `graphics/grassLayer.ts`의 `GRASS_RINGS`. 잎 키·색은 튜닝 `grass` |
| 잎 휘기·돌풍 띠·떨림·꽃, 잎 색칠 | `shaders/grass.vert`, `shaders/grass.frag` |
| 바람, 땅 색, 해·빛·앰비언트·하늘색, 안개 거리 | 튜닝 `environment` (`objects/wind.ts`의 `WIND`, `world.ts`의 `MEADOW_ENVIRONMENT`가 읽는다) |
| 하늘 텔레비전 배치(칸, 층, 확률, 크기, 스폰 반경, 시드) | `objects/skyTvs.ts`의 `SKY_TVS`. 색·줄·빛 번짐은 튜닝 `skyTv`·`skyTvString`·`skyTvGlow` |
| 텔레비전 광택·화면 무늬, 방송 빛 | `shaders/skyTv.*`, `shaders/tvSignal.glsl` |
| 번개 모양·자리 | `objects/lightning.ts`의 `LIGHTNING`. 간격·밝기는 튜닝 `lightning` |
| 거인 수·자리·키·걸음 | `objects/giants.ts`의 `GIANTS`. 색·안개는 튜닝 `giant` |
| 비 | 튜닝 `rain` (`objects/rain.ts`의 `RAIN`) |
| 캠코더 HUD 도형·글자 | `shaders/camcorder.frag`, `graphics/camcorderLayer.ts`, 튜닝 `camcorder` |
| 렌즈 왜곡·젖은 렌즈·필름 룩 | 공용 스크린 패스 모듈(`lib/shading/post/passes/`), 튜닝 `lensDistortion`·`wetLens`·`filmLook`, 순서는 튜닝 `post.chain` |
| 1인칭 눈 높이·시야각·감도 | `firstPersonCamera.ts`의 `FIRST_PERSON` |

## 파일

| 파일 | 내용 |
|---|---|
| `index.ts` | `meadowScene`: 땅·거인·텔레비전·잔디·번개·비 층과 캠코더 HUD(`overlay`) 층 등록, 스크린 패스(`graphics/screenPasses.ts`), `MeadowWorld`와 `FirstPersonCamera` 돌리기. 하늘은 배경색뿐 |
| `world.ts` | `MeadowWorld`: 플레이어 물리·바람·분지 막기·너울 시각·번개·거인·텔레비전 스폰, 번개를 섞은 조명 환경 |
| `objects/*.ts` | 땅 높이·너울, 바람, 하늘 텔레비전 스폰, 번개, 거인, 비, 캠코더 값 (three.js 없음) |
| `graphics/*Layer.ts`, `shaders/*` | 층마다 그리기 (`RenderLayer`) |
| `graphics/terrainGlsl.ts` | `MEADOW` 값으로 GLSL 높이 함수를 만든다 (CPU와 같은 식) |
| `meadow.test.ts` | 땅·월드·바람·텔레비전·번개·거인 테스트 |

## 요소별 요점

- **1인칭 (2026-11-29 사용자 요청):** 캐릭터 모델 없이 땅 1.7 위 눈으로 본다. 물리는 `Player` 몸체와 `PLAYER_RADIUS`만 쓴다. 눈 높이는 지수 감쇠로 따라가 너울에도 덜컹이지 않는다.
- **땅:** 반지름 4000 구의 꼭대기(중심 `(0, -4000, 0)`)라 행성과 같은 물리를 쓴다. 높이는 수평 (x, z) 함수 = 평면 사인 언덕 6개 + 분지 가장자리(95~175) + 시간에 따라 흐르는 너울 셋. 캐릭터는 수평 150 밖으로 못 나간다(`keepInside`). 큰 구에서 빼기는 float32 자릿수를 잃으므로 `meadowPoint`는 `-Rq / (1 + s)`로 푼다 (셰이더도 같은 식).
- **너울:** 땅과 잔디 뿌리는 같은 식(`terrainGlsl.ts`)과 같은 시각(`uSwellTime`)으로 움직이고, 플레이어도 `MeadowGround`로 너울을 탄다. 하늘 텔레비전·번개·거인은 너울 없는 높이를 기준으로 한다. 땅이 움직이므로 엔진 메시 대신 카메라를 따라가는 땅 격자 층이 그린다.
- **잔디:** 버퍼 없이 격자 셋(가까운·중간·먼)을 인스턴스로 그리고, 정점 셰이더가 `gl_InstanceID` → 월드 칸 좌표 → 해시로 잎을 만든다. 격자를 칸 단위로 옮겨 잎이 제자리에 있다. 몸 둘레 잎은 바깥으로 눕는다. 먼 잎(80~130)은 땅 색으로 녹고 키가 준다. 밤·달빛은 계산하지 않는다.
- **안개:** `Environment.fog`(near·far)로 화면 출력값을 배경 하늘색에 섞는다. 땅(툰)과 잔디가 같은 식을 쓴다.
- **하늘 텔레비전 (마그리트 「골콩드」, 2026-11-28 사용자 요청):** 하늘을 수평 칸 × 층 셋으로 나눠 플레이어 둘레 칸에만 칸 해시로 스폰하고 멀어지면 없앤다(같은 칸은 늘 같은 텔레비전). 스폰 반경이 안개 끝보다 멀어 생기고 사라지는 것이 안 보인다. 검은 브라운관 + 방송 빛 화면 + 앞 빛 번짐 + 하늘로 올라가는 매단 줄. 공용 텔레비전 모양(`content/common/tv/`)에서 다리를 뺀 몸통이다.
- **번개:** 4~12초마다 플레이어에서 60~150 떨어진 하늘에 친다. 65%는 땅까지 내리꽂힌다. 번쩍이는 동안 `MeadowWorld.environment`가 직사광·앰비언트·하늘색을 밝히고 빛 방향을 번개 쪽으로 기울인다.
- **거인:** 분지 가운데에서 200~300 고리에 7명, 캡슐 11마디 인스턴스. 안개를 일부만 받아 희미한 실루엣으로 남는다. 플레이어가 140보다 가까우면 비켜 간다.
- **비:** 카메라 둘레 상자 안에 빗줄기 3만 개를 해시로 그린다. 바람이 바뀌어도 튀지 않게 밀린 거리를 프레임마다 쌓아 넘긴다. **주의:** three.js는 `position` 속성 개수로 정점 수를 정하므로 사각형 모서리 속성 이름이 `position`이어야 하고, 2성분이라 경계 구를 미리 둔다 (빛 번짐도 같다).
- **캠코더 화면 (2026-11-29 사용자 요청):** HUD는 렌더 타깃 없이 화면을 덮는 삼각형 하나(`overlay` 층, 스크린 패스 뒤). 녹화 시간은 씬 시간이라 일시 정지하면 멈춘다. 그 아래로 스크린 패스 체인이 렌즈 왜곡 → 젖은 렌즈(맺힌 방울은 Élie Michel의 Shadertoy "Rain drops on screen" `ldSBWW`, CC BY 3.0을 옮김, 출처는 셰이더 머리말) → 필름 룩(그레인·주사선·비네트)을 건다. 왜곡 때문에 가운데가 약 10% 확대된다.

## 엔진에 더한 것

넓은 땅을 위해 원점을 가정하던 곳을 씬이 정하게 했다. 행성 씬은 값을 주지 않아 그대로다.

- `Environment.worldCenter`: 툰 셰이더가 밤을 정하는 중심 (`uWorldCenter`).
- `Environment.shadowCenter`: 그림자 맵이 덮는 가운데 (초원은 플레이어를 따라간다).
- `Environment.fog`: 거리 안개 (`uFogColor`, `uFogRange`). 빌보드와 행성 비눗방울 셰이더는 안개를 모른다.
- `groundNormal`의 차분 간격을 표면 거리(0.072)로 바꿨다.

## 한계

- 잔디·땅 층은 그림자 패스에 들어가지 않는다. 하늘 텔레비전·거인도 그림자를 드리우지 않는다.
- 하늘 텔레비전 약 1000대와 잔디 정점 셰이더(그리지 않는 잎도 칸마다 돈다)의 비용, 모바일 성능은 재지 않았다.
- 1인칭에 머리 흔들기·발소리가 없고, 천둥소리도 없다.
