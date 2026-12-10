# 셰이더 편집기와 튜닝: 편집 대상 등록부와 오브젝트 붙이기

[tuningEditor.md](../tuningEditor.md)의 한 부분이다. 기준 커밋, 규칙 링크, 결정 번호는 그 문서에 있다.

## 편집 대상 등록부 (`lib/editable/`)

콘텐츠가 편집기에서 고를 수 있는 오브젝트를 밝히는 곳이다. 편집기는 콘텐츠를 모른 채 이 등록부만 본다. `lib/`이라 three.js·엔진·콘텐츠를 가져오지 않고 수만 다룬다 (`layers.test.ts`).

```ts
const stop = defineEditScene({
  content: 'home',                                  // 튜닝과 같은 콘텐츠 id
  canvas: () => renderer.domElement,                // 고르기를 받고 겹쳐 그릴 캔버스, 안 보이면 null
  viewProjection: () => vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
  objects: () => [{ id: 'magazine', label: '잡지', group: '책상 소품', bounds: () => boundsOf(magazine) }],
});
// 보기를 치울 때 stop()
```

- **경계(`Bounds`):** 제 좌표의 축 정렬 상자 `min`·`max`와 상자 좌표 → 월드 행렬 `matrix`(열 우선 16개, 없으면 월드 상자). 기울어진 판 위나 돌려 놓은 것은 제 좌표로 주어야 상자가 몸에 붙는다. 안 보이면 `null`(고를 수 없음). 메인 페이지는 오브젝트의 월드 자리·회전(크기는 뺌)을 행렬로, 그 좌표로 옮긴 메시 상자들의 합을 상자로 준다. 메시마다 "메시 → 제 좌표" 행렬을 먼저 곱해 한 번만 옮긴다 (월드를 거쳐 두 번 옮기면 상자가 부푼다).
- **고르기 계산(`pick.ts`):** `rayFromScreen`(투영 × 뷰의 역으로 가까운·먼 면 점을 이은 광선), `rayHitsBounds`(광선을 상자 좌표로 옮겨 slab 검사, 거리는 월드 거리), `hitsAlongRay`(가까운 차례), `nextPick`(같은 자리 다시 누르기), `projectBoxEdges`(모서리 12개를 화면 선분으로, 카메라 뒤는 뺌), `boxSize`.
- **기준 자리 (`placement`):** `{ page, key, frame() }` 또는 `{ page, key, sphere() }`. `page`·`key`는 튜닝의 `transform` 값, `frame()`은 놓이는 판(판 좌표 → 월드, 판 좌표 z = 0이 놓이는 면), `sphere()`는 놓이는 구(가운데·반지름, 구 표면 값)다. `placementSpace(placement)`가 둘을 `PlacementSpace`로 묶는다. 메인 페이지는 눕힌 책상 판(`table.matrixWorld`)에 바닥 높이를 더한 행렬이다. 콘텐츠는 튜닝의 그 값이 바뀌면(`onChange`) 오브젝트를 옮기고, 자리에서 계산하는 것(무더기 쌓기 등)을 다시 한다. 편집기는 판과 값만 알고 콘텐츠의 오브젝트를 직접 건드리지 않는다.
- **재질 슬롯 (`materials`):** `[{ page, key, label }]`. `page`·`key`는 튜닝의 `material` 값, `label`은 칸 이름("표지")이다. 편집기는 값만 바꾸고, 재질을 바꾸는 것은 콘텐츠의 `onChange`다 (기준 자리와 같은 길).
- **자리 계산(`place.ts`):** `planeHit`(광선 × 판), `dragPlacement`(도구별 새 값, 격자 맞춤 `SNAP`), `placementFrame`(기준 자리 좌표계), `framePoints`, `wrapAngle`, `roundPlacement`. 구 표면(2026-12-04): `surfaceDirection`·`surfaceLatLon`(위도 90 = +Y, 경도 0 = +Z, 경도 90 = +X), `surfaceAxes`(위·앞·옆), `surfaceFrame`, `sphereHit`, `wrapLongitude`, `SURFACE_SNAP`. 공간 공용: `spaceHit`, `spacePointToWorld`, `placementFrameIn`, `dragInSpace` (편집기는 이것만 쓴다).
- **엔진 씬에 붙이기 (2026-12-04):** 엔진 `Graphics`의 `canvas`와 `viewProjection()`을 그대로 넘긴다 (행성 `index.ts`). 씬의 `dispose`에서 돌려받은 함수를 부른다.
- **카메라 창구 (`camera`, 2026-12-04):** `{ current(), override(pose), fovY?(), up?(position) }`(`EditCamera`). `current()`는 콘텐츠 카메라의 지금 자리와 보는 방향(그리기 전이면 `null`), `override(pose)`는 다음 그리기부터 그 자리(`CameraPose`: 위치와 방향 쿼터니온 `orientation`, three.js `camera.quaternion.set(...orientation)`으로 넣음)로 그리고 `null`이면 콘텐츠 카메라로 돌아간다. `up(position)`은 그 점의 위쪽 기준(단위 벡터, 없으면 월드 +Y)이다. `viewProjection()`도 그 자리를 따라야 고르기가 맞는다. 없으면 자유 카메라를 못 쓴다. 자리 계산은 `camera.ts`(`poseForward`·`poseRight`·`poseUp`, `poseFromForward`, `lookPose`, `levelPose`, `movePose`, `panPose`, `framePose`, `flySpeed`, `WORLD_UP`). `lib/`이라 엔진의 쿼터니온 함수를 쓰지 않고 제 것을 둔다.
- **새 콘텐츠에 붙이기:** 보기를 만드는 `graphics/` 쪽에서 `defineEditScene`을 부르고 치울 때 돌려받은 함수를 부른다. 엔진 씬은 위처럼 `Graphics`의 창구를 넘긴다. id는 뒤 단계에서 저장 값의 키가 되므로 바꾸지 않는다.

### 편의 기능

| 기능 | 어디 | 하는 일 |
|---|---|---|
| 원문 파일 열기 | 머리줄 아래 파일 이름 | Vite 개발 서버에 들어 있는 `/__open-in-editor`로 그 파일을 코드 편집기에서 연다. GLSL은 편집기 안에서 고치지 않는다 (D5) |
| 이 셰이더가 그리는 것 보기 | 머리줄 ◉ | 누르고 있는 동안 지금 페이지의 색 값(`reload`가 아닌 것)을 자홍과 원래 색으로 0.18초마다 번갈아 넣는다. 놓거나 페이지를 넘기면 원래 값으로 돌아가 바뀐 값이 남지 않는다. 색이 없는 페이지에서는 숨는다 |
| A/B 비교 | 바닥 "A/B 비교" | 고친 값을 치워 두고 저장된 값을 보였다가, 다시 누르면 되돌린다. B를 보는 동안 값을 고치면 비교를 끝내고 치워 둔 값을 버린다 |
| 프리셋 | 바닥 "프리셋" 접이 | 지금 값 전부를 이름 붙여 이 브라우저(`localStorage`의 `gameblog.tuningEditor.presets.<id>`)에 담고, 불러오고, 두 번 눌러 지운다. 불러온 값은 저장해야 파일에 쓰인다. 맞지 않는 값은 건너뛴다 |
| 화면 찍기 | 바닥 "화면 찍기" | 왼쪽 캔버스(메인 페이지 게임기 캔버스, 씬 `#game`)를 메인 페이지의 지금 미리 보기와 같은 이름·크기의 JPEG(품질 0.85)로 내려받는다. 비율이 다르면 가운데를 자른다. 패널 폭만큼 좁아진 화면이 찍힌다 |
| 미리 보기 자리에 | 바닥 "미리 보기 자리에" | "화면 찍기"와 같이 찍어서 내려받지 않고 개발 서버(`PUT /__assets/_local/preview/<콘텐츠>.jpg`)로 로컬 시험 자리에 넣는다. 개발 서버가 메인 페이지에서도 그 그림을 쓴다 |
| 리소스 | 바닥 "리소스" 접이 (`editor/assetsSection.ts`) | 이 페이지가 쓴 리소스(`usedAssetIds()`)와 상태(R2·로컬·확정됨). "바꾸기"(파일 고르기, 줄에 끌어 놓기)는 로컬 시험 자리에 쓰고, "되돌리기"는 로컬 파일을 지우고, "확정"은 `POST /__assets/_promote/<이름>`으로 올리고 `assets/manifest.json`을 고친다. `main`에서는 확정을 끈다. 바꾸면 페이지를 다시 불러온다 |

### 나눈 화면

편집기가 `<html>`에 `is-editing`과 `--te-width`를 붙이면 CSS가 콘텐츠 영역(엔진의 `#game`·`#video-layer`·`#screen`·`#pause-button`, 메인 페이지 `#home`)의 오른쪽 끝을 패널 폭만큼 당긴다. 엔진 렌더러는 프레임마다 캔버스 `clientWidth`를 읽으므로 콘텐츠 코드는 그대로다. 가상 조이스틱의 왼쪽·오른쪽은 캔버스 가운데로 나눈다 (`engine/input.ts`). 패널 안의 키·마우스·휠·터치는 게임으로 가지 않고, 패널에서 누른 채 끄는 동안 엔진의 마우스 시점 돌리기를 막는다.

**마우스 보이기 (2026-12-04):** 편집기가 열린 동안은 콘텐츠가 마우스를 숨기거나 잡아 두지 않는다. 편집기가 열고 닫을 때 `lib/editable`의 `setEditorOpen`으로 알리고, 콘텐츠는 `isEditorOpen()`·`onEditorOpenChanged`로 받는다. 지금 마우스를 숨기는 곳은 엔진 씬(초원·행성)의 포인터 잠금뿐이다: 열면 멈추지 않고 잠금만 풀고, 열린 동안 시작·계속해도 잠그지 않으며(시점은 왼쪽 버튼 끌기), 닫을 때 플레이 중이면 다시 잠근다 (`engine/app.ts`의 `lockPointer`·`releasePointer`). 새 콘텐츠가 커서를 숨기면(`cursor: none`, 포인터 잠금) 같은 신호를 받아 편집 중에는 보이게 한다.

## 콘텐츠 오브젝트를 편집기에 붙이는 절차 (2026-12-04)

메인 페이지 책상 소품, 행성 표면 객체, 색칠 놀이 방 안 가구가 이 순서로 붙었다. 새 콘텐츠도 같다.

1. **고를 것 정하기:** 정적인 오브젝트만 넣는다 (결정 C2). 걸어 다니거나 절차로 생기는 것, 게임 판·칸처럼 규칙이 정하는 배치는 뺀다. 구도·빛의 기준이라 옮기면 안 되는 것은 고르기만 되게 `placement` 없이 둔다 (메인 페이지 나무 책상). 구도의 기준이어도 옮길 수 있게 하려면 구도가 따라가게 한다 (메인 페이지 게임기, 2026-12-10 사용자 요청, [home.md](../home.md)).
2. **`objects` 페이지:** `tuning.ts`에 `kind: 'objects'` 페이지를 두고, 키를 편집 대상 id로 `transform` 값을 늘어놓는다. 놓이는 곳이 판이면 `space: 'plane'`(+ `extent`), 구 표면이면 `space: 'sphere'`다. 바꾸면 안 되는 축은 `axes`에서 뺀다 (모양 값이 크기를 정하면 `scale`을 뺀다). 재질을 바꿀 면이 있으면 같은 페이지에 `material` 값(`style: 'pbr'`, 기본 `original`)을 둔다. 기본값은 옮기기 전 상수 그대로다.
3. **배치 파일로 두기 (2026-12-09부터 새 콘텐츠는 이 길):** 자리 값을 배치 파일 `layout.json`에 두고 `lib/sceneObjects`의 `layoutPage`로 `objects` 페이지를 만든다. 4~5단계(편집 대상·바뀜 받기)도 `editableObjects`·`followTuning`이 한다. 절차는 [sceneObjects.md](../sceneObjects.md)의 "새 콘텐츠를 붙이는 절차" (행성 표면 객체).
4. **편집 장면 올리기:** 보기를 만드는 `graphics/` 쪽(엔진 씬은 씬 `index.ts`)에서 `defineEditScene({ content, canvas, viewProjection, objects, camera })`를 부르고, 치울 때 돌려받은 함수를 부른다. 편집 대상마다 `bounds()`(제 좌표 상자 + 행렬), `placement`(`{ page, key, frame() }` 또는 `{ page, key, sphere() }`), 재질이 있으면 `materials`를 준다. 엔진 씬은 `Graphics.canvas`·`viewProjection()`을 넘긴다. 자유 카메라를 받으려면 `camera`(`current`·`override`·`fovY`)를 주고 그리기 카메라가 `override`한 자리를 쓰게 한다 (위 "카메라 창구").
5. **바뀜 받기:** 튜닝 `onChange`(그 페이지)에서 오브젝트를 새 자리로 옮기고, 그 자리에서 계산하는 것(충돌 상자, 달린 빛, 영상 화면, 쌓기)도 함께 옮긴다. 같은 값을 그리기·충돌이 함께 읽게 한다.
6. **테스트:** `TUNING.problems`가 빈 배열, 기본값으로 만든 자리가 옮기기 전 상수와 같다, 값을 바꾸면 따라오는 것(충돌 상자·빛)이 따라온다. 배치 파일이면 다시 쓰기 왕복을 본다.
7. **브라우저:** 미리 보기 자리에서 `&edit&mode=objects`로 열어 목록·상자·손잡이와 자유 카메라(오른쪽 버튼 끌기, F, 콘텐츠로 되돌리기)를 보고, 값을 바꿔 따라오는지, 저장 → 다시 불러오기를 본다. 확인만 했으면 바뀐 파일은 되돌린다. 기본값이 그대로면 화면이 같으니 `updated`와 미리 보기는 고치지 않는다.
8. **문서:** [tuning.md](tuning.md)의 "콘텐츠별 페이지" 표의 그 콘텐츠 줄, "기준 자리 바꾸기"의 지금 목록, "수정할 파일" 표, 그 콘텐츠 분석 문서를 고친다.
