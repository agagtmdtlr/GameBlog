# 구체 들판 씬 분석

수십만 개의 구와 여러 모양의 메시가 떠 있는 공간을 자유롭게 날아다니는 씬(`src/content/spheres/`, `?content=spheres`)이다.

- **규칙:** [rules/world.md](../rules/world.md), [rules/threejs.md](../rules/threejs.md)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/sphere-field` (2026-12-04, 커밋 `67cbc4e` 위에서 만듦)

## 놀이

- 구 30만 개(튜닝)가 1400 정육면체 공간에 놓인다. 75%는 성운처럼 뭉친 무리 90개(가우스 분포, 무리마다 팔레트 색 하나), 나머지는 고르게 흩어진 흰 구다. 작은 구가 더 많다 (2026-12-04 사용자 요청).
- 중력 없이 난다: 마우스로 보고 W·S로 바라보는 쪽(위아래 포함) 앞뒤, A·D로 옆으로 난다. 출발·멈춤은 부드럽게 따라간다. 충돌은 없다. 공간 한쪽 바깥에서 가운데를 보고 시작한다.
- 절반(튜닝 `shapeShare`)은 구가 아닌 모양이다: 정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭을 고르게 나눈다. 모양마다 무작위 자세에서 제 축으로 천천히 돈다(빠르기·방향은 개체마다) (2026-12-05 사용자 요청).
- 개체마다 재질이 하나씩 무작위로 붙는다(튜닝 `materials`의 비중, 기본 고르게): 툰, 유광·무광 플라스틱, 솔질한 금속, 크롬, 금, 나무, 돌, 도자기 흙. 툰·플라스틱은 무리 색 그대로, 금속·나무·돌·흙은 재질 본래 색에 무리 색을 조금(`tint`) 섞는다. 무늬(나무결, 솔질, 돌)는 개체에 붙어 함께 돈다 (2026-12-05 사용자 요청).
- 시야 밖의 개체는 그리지 않는다(시야 절두체 컬링, [culling.md](culling.md)). 보통 30만 개 중 1~2만 개만 그린다. 컬링을 끄면 11fps, 켜면 60fps였다(2026-12-05, 개발 미리 보기, 1361 × 1197).

## 고칠 곳

| 자리 | 내용 |
|---|---|
| `index.ts` | 씬 정의, 조명(`spheresEnvironment`), 배치 튜닝을 바꾸면 다시 뿌리기 |
| `field.ts` | 튜닝 값 → 배치 값(`fieldSpec`), 구·메시 모양 나누기(`splitField`). 홀로그램 들판과 함께 쓴다 |
| `lib/camera/flyCamera.ts` | 나는 카메라, `FLY`(빠르기, Shift 배수 `boost`, 가속, 감도, 가까운 면). W·S 바라보는 쪽, A·D 옆, E·Q 곧장 위·아래 (2026-12-05). Sponza 씬과 함께 쓰고 씬마다 값을 바꿀 수 있다 (2026-12-05 공용으로 옮김) |
| `objects/sphereField.ts` | 모양 목록(`SHAPE_KINDS`, 0이 구), 뿌리기(`buildSphereField`: 감싸는 구·모양·자세·색과 도는 빠르기), 구와 메시 모양 나누기(`pickField`). 같은 값이면 같은 배치 |
| `objects/materials.ts` | 재질 목록(`FIELD_MATERIALS`: 공용 프리셋, 무리 색 몫 `tint`, 프리셋 색이 우주 배경에서 바래 보이면 쓰는 `base`), 셰이더 재질 표(`materialTable`), 비중으로 고르기(`materialPicker`). 재질은 배치와 다른 난수 줄을 써서 비중을 바꿔도 개체 자리·모양은 그대로다 |
| `shaders/material.glsl`, `graphics/fieldMaterial.ts` | 구·도형이 함께 쓰는 재질 음영 `shadeFieldMaterial`(툰 또는 공용 PBR + 공용 절차 무늬)과 그 uniform. `FIELD_MATERIAL_COUNT`는 `FIELD_MATERIALS` 수와 같아야 한다(층을 만들 때 검사). 층은 음영 갈래 `FieldLook`(조각 원문·uniform·프레임마다 값)을 받고, 기본이 이 재질(`FIELD_MATERIAL_LOOK`)이다 |
| `graphics/debugPanel.ts` | 디버그 패널(개발 서버와 배포 사이트, 왼쪽 위 공용 프레임 표시 밑 `top` 28px): FPS·평균·최대 프레임 시간(따로 재지 않고 공용 측정기 `latestFrameStats`를 읽음, [frameMeter.md](frameMeter.md)), 전체·구·모양별 그린 수 / 전체 수와 몫, 칸 안·걸침·밖, 컬링 시간. `C` 컬링 켜고 끄기, `F3` 숨기기. 글은 0.25초마다 고친다(`formatPanel`) |
| `graphics/cullView.ts` | 두 층이 함께 쓰는 컬링 행렬(`cullMatrix`)과 통계(`CullStats`) |
| `graphics/sphereLayer.ts` | 컬링해 보이는 구만 인스턴스 버퍼에 모아 한 번에 그리는 `RenderLayer` |
| `graphics/shapeLayer.ts` | 메시 모양 층. 기본 지오메트리(`BASE_GEOMETRY`, three.js 지오메트리를 감싸는 구 반지름 1로 맞춤)를 모양마다 인스턴싱한다. 모든 모양을 한 격자로 컬링하고 보이는 개체를 모양별 버퍼에 나눠 모은다 (모양마다 그리기 한 번) |
| `shaders/shape.vert`, `shape.frag` | 메시 모양: 개체마다 자리·크기(`aOffset`), 자세 쿼터니언(`aRotation`), 색과 도는 빠르기(`aColor.a`). 제 Y축으로 돈 뒤 자세를 입힌다. 음영은 구와 같은 재질 조각·안개. 무늬용 자기 좌표(`vLocalPos`, `vLocalNormal`)는 돌기 전 값이다 |
| `shaders/sphere.vert`, `sphere.frag` | 임포스터 구: 카메라를 보는 사각형 하나에 픽셀마다 광선-구 교차로 둥근 면·법선·깊이(`gl_FragDepth`)를 만든다. 재질 조각(`spheres/material`), 배경색 거리 안개. 구는 돌지 않으므로 무늬 좌표는 맞은 점 − 가운데다 |
| `tuning.ts`, `tuning.json` | `environment`(빛, 안개, 시야 끝·시야각), `sphere`(구·도형이 함께 쓰는 툰 단계, 가장자리 빛, 무늬 크기 `patternScale`), `materials`(재질 비중. 바꾸면 다시 뿌린다), `field`(개체 수, 씨앗, 공간 크기, 무리, 반지름, 도형 몫, 색, 컬링 칸 크기. 바꾸면 다시 뿌린다. 가장 빠른 회전 `spinMax`는 다시 뿌리지 않고 바로 보인다) |

개발 콘솔: `__content.spheres.stats`, `__content.shapes.stats`(전체·보이는 수, 칸 안·걸침·밖, 구간 수, 걸린 ms), `.culling = false`(컬링 끄고 비교), `__content.camera`.

## 함정

- 구는 메시가 아니라 사각형이라 정점 셰이더가 사각형을 원근 윤곽이 들어가는 크기(`r·d/√(d²−r²)`)로 키운다. 카메라가 구 안에 들면 그 구는 그리지 않는다.
- `gl_FragDepth`를 써서 이른 깊이 검사가 꺼진다. 가까이 큰 구가 화면을 덮으면 그 뒤 구들의 조각 셰이더도 돈다.
- 컬링 행렬은 층이 카메라 값과 캔버스 크기(`graphics.canvas`)로 직접 만든다. 렌더러의 카메라 비율 계산(`clientWidth / clientHeight`)과 같아야 가장자리 구가 빠지지 않는다.
- 도는 것은 정점 셰이더만 안다. 감싸는 구는 자세와 무관하므로 컬링은 그대로 맞다. 새 모양을 더할 때는 `SHAPE_KINDS`와 `BASE_GEOMETRY`에 함께 넣는다(지오메트리는 `position`, `normal`이 있어야 한다).
- 메시 모양은 구처럼 큰 덩어리를 통째로 복사하지 못하고 보이는 개체마다 모양별 버퍼로 옮긴다. 보이는 수가 수만이면 1ms 안팎이다.
- 시야 끝(`far`)이 컬링 거리이기도 하다. 안개 끝(`fogFar`)을 그보다 가깝게 둬야 먼 면에서 잘리는 것이 안 보인다.
- 디버그 패널은 화면 글의 예외로 배포 사이트에도 띄운다 (2026-12-05 사용자 결정, [rules/world.md](../rules/world.md)의 "컨셉"). 처음 만들 때는 개발 서버 전용이었다. `C` 키는 엔진 조작에 쓰지 않는 키다.
- 시작·일시 정지 안내 글은 엔진 공용 문구(행성 걷기)를 그대로 쓴다.
- 메인 페이지 콘텐츠 `구체 들판`(`contents.json`, 미리 보기 `preview/spheres`, 2026-12-05). 미리 보기는 가장 빽빽한 무리를 약 85 떨어져 가운데에 두고 찍었다(900 × 600 JPEG). 빈 공간이 많은 구도는 액정 디더링에서 거의 다 사라지므로, 무리 하나가 화면 가운데를 채우게 찍는다.
- 재질 무늬의 요철(`surfaceBump`)은 화면 미분을 쓴다. 재질 번호는 개체마다 고정(`flat`)이라 한 개체 안에서 갈래가 갈리지 않는다.

## 홀로그램 들판 (`holo/`, `?content=holo`)

구체 들판에서 파생한 씬 (2026-12-05 사용자 요청, 홀로그래픽 호일 참고 그림). 배치·카메라·컬링은 구체 들판 그대로이고(배치는 구체 들판 튜닝 `field`를 읽는다), 모든 개체가 녹은 호일 같은 무지개빛 크롬이며 검은 우주에 떠 있다. 반짝이는 정반사 점마다 공용 스크린 패스 `lensFlare`가 별빛 여섯 갈래·번짐과 반대쪽 무지개빛 고스트·고리를 붙이고, 그 뒤 `bloom`이 밝은 반사와 별빛을 둘레로 부드럽게 번지게 한다 (2026-12-05 사용자 요청) ([screenPass.md](screenPass.md)). 디버그 패널은 띄우지 않는다. 씬끼리 가져오지 못하는 규칙 때문에 구체 들판 폴더 안에 둔다.

| 자리 | 내용 |
|---|---|
| `holo/index.ts` | 씬 정의(`holoScene`), 빛·검은 안개(`holoEnvironment`), 스크린 패스 목록(튜닝 `post.chain`, 처음 `[lensFlare, bloom]`, 넣을 수 있는 것 `lensFlare`·`bloom`·`lensDistortion`·`filmLook`) |
| `holo/graphics/holoLook.ts` | 음영 갈래 `HoloLook`(`FieldLook`). 물결 시각 `time`은 씬 시간 |
| `holo/shaders/holo.glsl` | 개체 자기 좌표의 비틀린 사인 물결 → 화면 미분 구김(`surfaceBump`), 보는 각·물결 높이로 도는 파스텔 색 고리(`holoHue`: 분홍·보라·하늘·민트·연노랑), 반사 방향의 절차 스튜디오(`holoStudio`), 직사광 반짝임 |
| `holo/tuning.ts`, `tuning.json` | `environment`(빛, 배경, 안개, 시야), `holo`(물결·무지개빛·반사·반짝임), `post`, `lensFlare`·`bloom`·`lensDistortion`·`filmLook` |

- 플레어는 메인 패스(8비트, 1 이하)에서 문턱으로 밝은 점을 고른다. 반짝임(`specIntensity`)이 톤 매핑에서 흰색으로 포화해야 고르고, 문턱(`lensFlare.threshold`)을 낮추면 밝은 반사 띠에도 붙어 화면이 별로 덮인다. 블룸 문턱(`bloom.threshold`)을 낮추거나 세기를 올리면 검은 바탕이 뿌옇게 들떠 대비가 준다.
- 멀거나 작은 개체는 물결이 픽셀보다 잘아져 깜빡이므로 `fwidth`로 구김과 물결 색을 뺀다. 그래서 먼 개체는 덜 물든 은빛·짙은 색이다.
- 메인 페이지 콘텐츠 `홀로그램 들판`(미리 보기 `preview/holo`, 2026-12-05). 가장 빽빽한 무리 가운데(40 칸 묶음으로 센 `(-420, -620, -420)`)에서 +Z로 60 떨어져 찍었다(900 × 600 JPEG).

