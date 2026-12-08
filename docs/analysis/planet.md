# 행성 씬 분석

작은 행성 위를 걸어 다니는 씬(`src/content/planet/`, `?scene=planet`)의 요소별 자리와 고칠 곳을 모은 문서다. 콘텐츠 하나에 딸린 요소라 짧게 둔다: 수치는 코드 상수가 기준이고, 여기에는 어디를 고치는지와 고칠 때 함께 맞출 것만 적는다.

- **규칙:** [rules/world.md](../rules/world.md)의 "행성 표면", 캐릭터 모양과 걸음은 [rules/character.md](../rules/character.md)
- **함께 쓰는 계층:** 씬 정의·그래픽 등록 [architecture.md](architecture.md), 빌보드 [billboard.md](billboard.md), 렌더러 [threejs.md](threejs.md), 캐릭터 [character.md](character.md), 입력 [input.md](input.md), 편집기 [tuningEditor.md](tuningEditor.md)
- **분석 기준:** 요소별 첫 문서(2026-11-21~22)를 2026-12-04에 합쳐 줄임. 옛 세부(브라우저 확인 기록, 셰이더 수식 풀이)는 git 기록에 있다.

## 한눈에

| 요소 | 파일 (`src/content/planet/` 기준) | 고칠 곳 |
|---|---|---|
| 월드 진행·그리기 목록 | `world.ts` | `fixedStep` 순서, `buildDrawList`, `buildBillboards`, `environment(alpha)` |
| 씬 등록 | `index.ts`, `graphics/meshes.ts`, `graphics/billboardImages.ts` | 메시·빌보드 그림·층 등록, 리소스 불러오기 |
| 보이는 값 | `tuning.ts`, `tuning.json` | 편집기 `?scene=planet&edit` |
| 땅·지형물 | `objects/terrain.ts`, `shapes/dreamShape.ts` | `TERRAIN_SHAPE`, `PROP_LAYOUT`, `buildProp` |
| 표면 객체(텔레비전·로켓) | `layout.json`, `objects/surfaceLayout.ts`, `objects/surfaceScene.ts`, `shapes/rocketShape.ts`, `content/common/tv/` | 배치 파일 |
| NPC | `content/common/character/npc.ts`, `bodyShape.ts`, `speechBubble.ts`, `world.ts`의 `NPCS` | `npcAt(위도, 경도, 색, 모양)` |
| 문어 외계인 | `objects/alien.ts`, `shapes/alienShape.ts` | `ALIEN`, `ALIEN_SPAWNS`, `LEGS`·`CURLED_ARM`·`GUN_ARM` |
| 기차·연기 | `objects/train.ts`, `shapes/trackPath.ts`, `objects/smoke.ts` | `TRACK_ROUTE`, `TRAIN_CARS`, `SMOKE` |
| 해·낮과 밤 | `objects/sun.ts`, `objects/sunFace.ts`, `shapes/sunRays.ts` | `SUN`, `SUN_FACE`, 튜닝 환경 페이지 |
| 바위 위성 | `objects/moon.ts`, `shapes/moonShape.ts` | `MOON`, `MOON_SHAPE` |
| 우주인 스티커 | `objects/astronaut.ts`, 리소스 `astronaut-sticker` | `ASTRONAUT` |
| 인공위성·신호 물결 | `objects/satellite.ts`, `shapes/satelliteShape.ts`, `shapes/signalArc.ts` | `SATELLITE`, `SIGNAL_ARC` |
| 비눗방울 띠 | `objects/bubbleBelt.ts`, `graphics/bubbleLayer.ts`, `shaders/bubble.*` | `BUBBLE_BELT`, 편집기 "비눗방울" |
| 별 빌보드 | `shapes/starfield.ts` | `STARFIELD`, `STAR_FACES` |
| 스카이박스 | `shapes/skybox.ts` | `SKYBOX`, `SKY_SHAPES` |

테스트는 대부분 `game.test.ts`(요소 이름별 `describe`)와 각 파일 옆 `*.test.ts`에 있다. 움직이는 것은 모두 `World.fixedStep`에서만 시간이 흘러 시작 화면·일시 정지 중에는 멈춘다. 무작위 모양은 고정 씨앗이라 늘 같다(난수 `shapes/starfield.ts`의 `createRandom`).

## 거리와 자리

행성 반지름 18, 중심이 원점. 위도 90이 시작 지점(+Y), 경도 180이 시작할 때 보는 쪽(-Z), 경도 90이 오른쪽(+X). 표면 거리는 1도에 약 0.31.

| 것 | 행성 중심에서 |
|---|---|
| 카메라가 오를 수 있는 높이 | 약 29 |
| 비눗방울 띠 | 32~44 (띠 평면 ±4) |
| 바위 위성 | 40 (고정 자리) |
| 인공위성 궤도 | 57 |
| 해 궤도 | 70 |
| 별 | 110~200 |
| 그림자 맵 범위 | 원점 기준 ±24 (그 밖의 것은 `castShadow: false`) |

새 하늘 요소를 넣을 때는 이 띠들과 겹치지 않게 두고, `game.test.ts`의 간격 검사에 더한다.

## 땅과 지형물

- `terrainHeight(방향)`이 반지름에 더할 높이: 고정 씨앗 언덕 46개 + 사인 잔물결 두 겹. 선로·시작 지점·표면 객체 둘레는 높이에 가림을 곱해 평평하게(높이 0) 둔다 (규칙). 비탈이 50도를 넘지 않는지 테스트가 본다.
- 물리: `engine/physics/collision.ts`의 `Ground`(구 + `heightAt`), `sphereVsGround`가 위쪽으로만 밀어 비탈에서 미끄러지지 않는다. 카메라는 땅 0.8 아래로 내려가지 않지만 지형물은 피하지 않는다.
- 지형물(`DREAM_PROPS`): 언덕 `mound`, 기둥 `pillar`, 공, 막대사탕, 장식 공. 충돌은 캡슐(`Capsule`)이고 장식 공은 충돌·그림자 없음. 큰 지형물 사이는 걸어 지나갈 틈(바닥 반지름 합 + 2.4)을 띄운다.
- 색: 땅은 툰 셰이더 `PATTERN_DREAMY`, 지형물은 `PATTERN_GRADIENT`(`engine/render/shaders/toon.frag`). 지형물 파스텔 8색·거칠기는 편집기 "툰 (엔진)" 페이지.
- 땅 메시: `graphics/meshes.ts`의 `createTerrainGeometry`(세분 72, `TERRAIN_DETAIL`).
- 한계: 다리와 발은 지형물을 몰라 벽에 붙으면 묻힐 수 있다.

## 표면 객체 (배치 파일)

표면에 놓는 객체는 코드가 아니라 배치 파일 `layout.json`의 `objects`로 관리한다 (공용 구조 `lib/sceneObjects`, [sceneObjects.md](sceneObjects.md)). 항목을 더하면 그리기·충돌·땅 고르기가 따라온다.

```jsonc
{
  "id": "tv", "kind": "tv", "space": "surface",     // kind: "box" | "rocket" | "tv", space는 행성 표면 하나
  "transform": { "latitude": 66, "longitude": 180, "heading": 15 },  // 또는 { "under": "moon" } (위성 바로 아래). heading은 선택(도)
  "params": {
    "size": [6.6, 6.0, 5.0], "sink": 0.25,          // 폭·높이·깊이, 표면 아래로 묻는 깊이
    "color": [0.2, 0.075, 0.03], "roughness": 0.6,  // 선형 RGB
    "collides": true,
    "youtube": "aqz-KE-bpKQ"                        // 선택. tv 화면에서 반복 재생할 영상
  }
}
```

- 종류(`SURFACE_KINDS`)와 놓이는 곳(`SURFACE_SPACES`, 위성 기준 `moon`)은 `objects/surfaceLayout.ts`에 있다. 읽을 때 `readLayout`이 꼴을 검사해 틀리면 객체와 값을 적어 예외를 던진다. 배치 파일은 번들에 들어간다.
- 충돌은 모양과 관계없이 `size` 상자다. 로켓·텔레비전 모양은 `shapes/rocketShape.ts`, `content/common/tv/tvShape.ts`(초원 하늘 텔레비전과 함께 씀)에 있다.
- 영상 화면: `engine/render/videoScreenLayer.ts`(CSS3D iframe, [threejs/porting.md](threejs/porting.md)의 "캔버스 구멍과 HTML 영상"). 소리는 플레이 중 거리 10 안에서 최대, 32 밖에서 무음 (`VIDEO_SOUND`).
- 편집기에서 옮기기 (결정 C8): `?scene=planet&edit` → 오브젝트 탭에서 표면을 따라 옮기고(`W`) 돌린다(`E`). 튜닝 `objects` 페이지(`layoutPage`) 값 `[위도°, 경도°, 방향 rad, 1]`을 저장하면 `writeLayout`이 배치 파일의 `transform`만 고친다. 땅 고르기는 다시 불러와야 따라온다.
- 다른 객체, 시작 지점, 기차 선로(위도 46~54)와 겹치지 않게 둔다. 테스트(`train.test.ts`, `terrain.test.ts`)가 검사한다. 새 종류는 `surfaceLayout.ts`의 `SURFACE_KINDS`와 `world.ts`의 그리기를 함께 고친다.

## 캐릭터들

- **NPC:** `Wanderer`가 쉬기(1.2~3.5초)와 걷기를 되풀이한다. 몸체·걸음은 플레이어와 같은 `Player`·`Walker`이고 몸 모양(구·정육면체·피라미드, `BODY_FORMS`)과 색만 다르다. 몸 모양은 충돌에 영향이 없다. 캐릭터끼리는 `separateBodies`가 모든 쌍을 밀어낸다(수의 제곱 비용). 플레이어가 `GREET_DISTANCE`(4.5) 안에 오면 멈춰 `speechBubble` 빌보드로 인사한다(`GREETINGS`를 고치면 아틀라스 프레임 수가 따라 바뀐다). `npc.test.ts`가 시작 자리 겹침과 색 중복을 검사한다. 새 몸 모양은 `BODY_FORMS`와 `bodyShape.test.ts`의 `inside`에 더한다.
- **문어 외계인:** NPC와 같은 `Wanderer`로 움직이고 몸만 다르다. 머리·눈가리개는 회전체·구면 조각 메시, 촉수는 뼈 5개 CPU 스키닝(`tentacle`). 촉수 길이를 바꾸면 `ALIEN.hover`도 맞춘다(테스트가 다리 끝 높이를 본다). 몸 기준 [X, 위, 앞]은 오른손 기저다.
- 차량·모난 몸·외계인처럼 행렬을 직접 짜는 곳은 기저가 오른손이어야 면 감김이 뒤집히지 않는다.

## 기차

- 선로: `TRACK_ROUTE` 조절점(4개 이상)을 구 표면 Catmull-Rom으로 이은 닫힌 고리(위도 46~54, 길이 약 73), 호 길이로 매개변수화. 레일·침목 메시는 `trackMesh`.
- 기차: 기관차 + 객차 셋(`TRAIN_CARS`), 초당 3.2. 차량은 움직이는 충돌 상자라 캐릭터를 밀지만 태우지는 않는다. 선로는 충돌체가 아니다.
- 연기: 기관차 `chimney`에서 0.14초마다 퍼프(`SMOKE`), 크기로만 사라지는 만화풍.
- 노선을 바꾸면 `train.test.ts`의 "선로 자리"(다른 것과 겹침)와 "부드럽게 굽어"(2.2 거리에서 35도 넘게 꺾이면 실패)를 본다.

## 하늘

- **해:** 궤도 70, 48초에 한 바퀴, 시작 지점 머리 위를 지난다. 직사광 방향 `Environment.lightDirection`은 해 위치에서 나오므로 늘 맞는다. 밤에는 반대쪽 달빛과 밤 앰비언트로 넘어간다(해 높이 0.05 ~ -0.2, `toon.frag`). 햇살·눈은 빌보드이고 검은자가 캐릭터를 본다. 해·궤적 고리 색, 빛 색, 시작 방향은 튜닝 값이다. 발광 세기를 3쯤으로 올리면 ACES 톤 매핑 때문에 노랗게 보인다.
- **주의:** 해 눈 자리를 계산하는 `sunBillboardBasis`(`objects/sunFace.ts`)와 빌보드 셰이더의 세우는 축은 같은 식이다. 하나를 바꾸면 다른 쪽도 바꾼다.
- **바위 위성:** 고정 자리 `MOON.direction`, 90초에 한 바퀴 자전, 충돌구·바위 덩어리를 `displaceToMoon`으로 민 메시. 로켓이 `{ "under": "moon" }`이면 위성을 옮길 때 따라간다.
- **우주인 스티커:** 위성 곁의 빌보드(한 변 7). 그림은 리소스 `astronaut-sticker`이고 `npm run assets:build -- astronaut-sticker`(원본 `astronaut-source`, `tools/sticker/`)로 만든다. 불러오기 실패는 콘솔에만 남는다.
- **인공위성:** 궤도 57, 36초에 한 바퀴. 접시는 늘 행성을, 전지판은 해를 본다. 접시 초점에서 0.3초마다 신호 물결 빌보드(`signalArc` 8프레임)가 퍼진다. 그리기 순서는 해 궤적 고리 뒤(테스트가 첫 `ring`을 해 궤적으로 찾는다).
- **비눗방울 띠:** 240개, 거리^1.5로 느려지는 공전과 둥실거림. `BubbleLayer`(콘텐츠 `RenderLayer`, 인스턴싱)가 덧셈 혼합·깊이 쓰기 없이 메인 패스 맨 끝에 그린다. 막·창·반짝임 값은 편집기 "비눗방울" 페이지.
- **별 빌보드:** 48개, 얼굴 네 가지(`STAR_FACES`), 톤 매핑 없음.
- **스카이박스:** 1024² 캔버스 여섯 장에 점·반짝이·오각별·초승달을 그린 큐브맵(약 32MB). 모서리 이음매는 모양을 그 방향이 향하는 모든 면에 투영해 맞춘다(`skybox.test.ts`).

## 비용

외계인 하나가 그리기 항목 17개와 촉수 CPU 스키닝, NPC 한 마리가 항목 3개와 다리 스키닝을 더한다. NPC를 수십 마리로 늘리려면 스키닝과 모든 쌍 밀어내기를 다시 봐야 한다.
