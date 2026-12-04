# 구체 들판 씬 분석

수십만 개의 구와 여러 모양의 메시가 떠 있는 공간을 자유롭게 날아다니는 씬(`src/content/spheres/`, `?scene=spheres`)이다.

- **규칙:** [rules/world.md](../rules/world.md), [rules/threejs.md](../rules/threejs.md)
- **색인:** [docs/README.md](../README.md)
- **분석 기준:** `feature/sphere-field` (2026-12-04, 커밋 `67cbc4e` 위에서 만듦)

## 놀이

- 구 30만 개(튜닝)가 1400 정육면체 공간에 놓인다. 75%는 성운처럼 뭉친 무리 90개(가우스 분포, 무리마다 팔레트 색 하나), 나머지는 고르게 흩어진 흰 구다. 작은 구가 더 많다 (2026-12-04 사용자 요청).
- 중력 없이 난다: 마우스로 보고 W·S로 바라보는 쪽(위아래 포함) 앞뒤, A·D로 옆으로 난다. 출발·멈춤은 부드럽게 따라간다. 충돌은 없다. 공간 한쪽 바깥에서 가운데를 보고 시작한다.
- 절반(튜닝 `shapeShare`)은 구가 아닌 모양이다: 정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭을 고르게 나눈다. 모양마다 무작위 자세에서 제 축으로 천천히 돈다(빠르기·방향은 개체마다) (2026-12-05 사용자 요청).
- 시야 밖의 개체는 그리지 않는다(시야 절두체 컬링, [culling.md](culling.md)). 보통 30만 개 중 1~2만 개만 그린다. 컬링을 끄면 11fps, 켜면 60fps였다(2026-12-05, 개발 미리 보기, 1361 × 1197).

## 고칠 곳

| 자리 | 내용 |
|---|---|
| `index.ts` | 씬 정의, 튜닝 값 → 배치 값·조명(`fieldSpec`, `spheresEnvironment`), 배치 튜닝을 바꾸면 다시 뿌리기 |
| `flyCamera.ts` | 나는 카메라, `FLY`(빠르기, 가속, 감도) |
| `objects/sphereField.ts` | 모양 목록(`SHAPE_KINDS`, 0이 구), 뿌리기(`buildSphereField`: 감싸는 구·모양·자세·색과 도는 빠르기), 구와 메시 모양 나누기(`pickField`). 같은 값이면 같은 배치 |
| `graphics/cullView.ts` | 두 층이 함께 쓰는 컬링 행렬(`cullMatrix`)과 통계(`CullStats`) |
| `graphics/sphereLayer.ts` | 컬링해 보이는 구만 인스턴스 버퍼에 모아 한 번에 그리는 `RenderLayer` |
| `graphics/shapeLayer.ts` | 메시 모양 층. 기본 지오메트리(`BASE_GEOMETRY`, three.js 지오메트리를 감싸는 구 반지름 1로 맞춤)를 모양마다 인스턴싱한다. 모든 모양을 한 격자로 컬링하고 보이는 개체를 모양별 버퍼에 나눠 모은다 (모양마다 그리기 한 번) |
| `shaders/shape.vert`, `shape.frag` | 메시 모양: 개체마다 자리·크기(`aOffset`), 자세 쿼터니언(`aRotation`), 색과 도는 빠르기(`aColor.a`). 제 Y축으로 돈 뒤 자세를 입힌다. 음영은 구와 같은 툰·안개 |
| `shaders/sphere.vert`, `sphere.frag` | 임포스터 구: 카메라를 보는 사각형 하나에 픽셀마다 광선-구 교차로 둥근 면·법선·깊이(`gl_FragDepth`)를 만든다. 공용 툰 조각(`shading/toon`)과 색 조각, 배경색 거리 안개 |
| `tuning.ts`, `tuning.json` | `environment`(빛, 안개, 시야 끝·시야각), `sphere`(구·도형이 함께 쓰는 툰 단계, 가장자리 빛), `field`(개체 수, 씨앗, 공간 크기, 무리, 반지름, 도형 몫, 색, 컬링 칸 크기. 바꾸면 다시 뿌린다. 가장 빠른 회전 `spinMax`는 다시 뿌리지 않고 바로 보인다) |

개발 콘솔: `__game.spheres.stats`, `__game.shapes.stats`(전체·보이는 수, 칸 안·걸침·밖, 구간 수, 걸린 ms), `.culling = false`(컬링 끄고 비교), `__game.camera`.

## 함정

- 구는 메시가 아니라 사각형이라 정점 셰이더가 사각형을 원근 윤곽이 들어가는 크기(`r·d/√(d²−r²)`)로 키운다. 카메라가 구 안에 들면 그 구는 그리지 않는다.
- `gl_FragDepth`를 써서 이른 깊이 검사가 꺼진다. 가까이 큰 구가 화면을 덮으면 그 뒤 구들의 조각 셰이더도 돈다.
- 컬링 행렬은 층이 카메라 값과 캔버스 크기(`graphics.canvas`)로 직접 만든다. 렌더러의 카메라 비율 계산(`clientWidth / clientHeight`)과 같아야 가장자리 구가 빠지지 않는다.
- 도는 것은 정점 셰이더만 안다. 감싸는 구는 자세와 무관하므로 컬링은 그대로 맞다. 새 모양을 더할 때는 `SHAPE_KINDS`와 `BASE_GEOMETRY`에 함께 넣는다(지오메트리는 `position`, `normal`이 있어야 한다).
- 메시 모양은 구처럼 큰 덩어리를 통째로 복사하지 못하고 보이는 개체마다 모양별 버퍼로 옮긴다. 보이는 수가 수만이면 1ms 안팎이다.
- 시야 끝(`far`)이 컬링 거리이기도 하다. 안개 끝(`fogFar`)을 그보다 가깝게 둬야 먼 면에서 잘리는 것이 안 보인다.
- 시작·일시 정지 안내 글은 엔진 공용 문구(행성 걷기)를 그대로 쓴다.
- 메인 페이지 컷(`contents.json`)과 미리 보기 그림은 아직 없다.
