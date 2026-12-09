# 오브젝트 배치 데이터와 스폰 구조 분석

> 기준 커밋: `main` `91e672b` 위의 `feature/home-camera-layout` (2026-12-09)

정적인 오브젝트의 배치를 콘텐츠마다 배치 파일(`layout.json`)로 두고, 그 파일을 읽어 오브젝트를 만들고 편집기에 올리는 공용 구조(`src/lib/sceneObjects/`)를 정리한 문서다.

- **규칙:** [rules/world.md](../rules/world.md)의 "구조"(가져오기 규칙, 튜닝으로 옮기는 값, 결정 C2)
- **결정:** L1~L9는 [layoutApp.md](layoutApp.md)의 "결정" (계획서는 끝나고 지웠다). 배치를 바꾸는 곳은 배치 앱 [layoutApp.md](layoutApp.md), 앱에 없는 콘텐츠는 편집기 오브젝트 모드
- **함께 쓰는 곳:** 편집 대상 등록부·튜닝 페이지·저장 경로 [tuningEditor.md](tuningEditor.md), 사용처 행성 표면 객체 [planet.md](planet.md)·메인 페이지 책상 소품 [home.md](home.md)·색칠 놀이 방 안 가구 [coloring.md](coloring.md)

## 한눈에

| 조각 | 하는 일 | 파일 |
|---|---|---|
| 배치 파일 | 콘텐츠의 정적인 오브젝트: `id`·`kind`·`space`·`transform`·`params` | `src/<content\|games\|home>/<이름>/layout.json` (행성 `src/content/planet/`, 메인 페이지 책상 소품 `src/home/handheld/`, 색칠 놀이 방 안 가구 `src/games/coloring/`) |
| 종류 명세 (`KindSpec`) | 이름·도움말·축·재질 슬롯, 모양 값 검사. GPU 없이 돈다 (튜닝이 가져온다) | 콘텐츠 쪽 (메인 페이지 `handheld/deskLayout.ts`의 `DESK_KIND_SPECS`) |
| 종류 (`KindDef`) | 명세 + 만들기, 옮기기, 고르기 상자. 콘텐츠가 등록한다 | 콘텐츠 쪽 (행성 `objects/surfaceLayout.ts`의 `SURFACE_KINDS`, 메인 페이지 `handheld/graphics/deskObjects.ts`의 `deskKinds`) |
| 놓이는 곳 (`SpaceDef`) | 파일의 자리 ↔ 기준 자리 값, 편집기 공간. 판(`planeSpace`)·구 표면(`sphereSpace`) | `lib/sceneObjects` + 콘텐츠가 이름 붙여 등록 (행성 `SURFACE_SPACES`) |
| 읽기·쓰기 | `readLayout`(검사), `writeLayout`(자리만 바꿔 쓰기) | `lib/sceneObjects/index.ts` |
| 튜닝 페이지 | `layoutPage`: 편집기 오브젝트 모드에 올릴 `kind: 'objects'` 페이지, 값은 배치 파일에 저장(`store`) | 같음 |
| 만들기·따라가기 | `spawnLayout`, `placeSpawned`, `followTuning` | 같음 |
| 편집 대상 | `editableObjects`: 종류의 `bounds`와 놓이는 곳으로 `EditableObject` 목록. `materialsPage`를 주면 종류의 재질 슬롯을 그 튜닝 페이지 값으로 붙인다 | 같음 |
| 저장 경로 | `POST /__tuning/save`가 `layout.json`을 받는다 (`LAYOUT_FILE`, `formatLayout`) | `tools/tuning/save.mjs` |

## 배치 파일

```jsonc
{
  "version": 1,                          // LAYOUT_VERSION. 꼴을 바꾸면 올리고 읽을 때 옮긴다
  "objects": [
    {
      "id": "tv",                        // 콘텐츠 안에서 유일, 영문자로 시작. 튜닝·편집기 키라 바꾸지 않는다
      "label": "텔레비전",                // (없어도 됨) 편집기 이름. 없으면 종류 이름. 같은 종류가 여럿일 때 가른다
      "kind": "tv",                      // 콘텐츠가 등록한 종류
      "space": "surface",                // 콘텐츠가 등록한 놓이는 곳
      "transform": { "latitude": 66, "longitude": 180 },  // 꼴은 놓이는 곳이 정한다
      "params": { "size": [6.6, 6, 5], "youtube": "aqz-KE-bpKQ" }  // 꼴은 종류가 정한다
    }
  ]
}
```

- **판 (`planeSpace`):** `transform`은 기준 자리 값 그대로 `[x, y, 돌림 rad, 크기]`. `frame()`(판 좌표 → 월드), `extent`, `axes`, `scale`을 콘텐츠가 준다.
- **구 표면 (`sphereSpace`):** `transform`은 `{ latitude, longitude, heading? }`(도) 또는 `{ under: <기준>, heading? }`. 기준(`anchors`)은 콘텐츠가 이름 → 지금 위도·경도로 준다 (행성 `moon`). 기준 아래였던 것은 자리를 옮기지 않으면 `under`로 남고, 옮기면 위도·경도로 적는다. 방향 0은 적지 않는다. 크기는 늘 1이다.
- 재질은 넣지 않는다: 셰이딩이라 튜닝(`tuning.json`)의 따로 된 페이지에 남긴다 (L4, 메인 페이지는 `materials` 페이지). 저장(`store`)이 페이지 단위라 자리 페이지와 섞지 않는다.
- 맨 위 다른 값은 콘텐츠 몫이고 쓰기가 그대로 둔다: 메인 페이지 카메라 구도 `camera`(튜닝 `camera` 페이지가 같은 파일에 저장, [home.md](home.md)).
- 파일 꼴: 들여쓰기 2칸, 수 배열과 값 4개 이하의 작은 객체는 한 줄 (`formatLayout`). 손으로 고쳐도 같은 꼴로 둔다.

## 데이터 흐름

1. 콘텐츠가 종류와 놓이는 곳을 묶는다: `{ kinds, spaces }` (행성 `SURFACE_REGISTRY`, 메인 페이지 `DESK_REGISTRY`). 이 파일은 튜닝을 가져오지 않는다 (튜닝이 이것을 가져오므로). 만들기에 three.js가 들면 여기는 종류 명세(`KindSpec`)만 두고, 보기 쪽이 `build`·`place`를 붙여 `KindDef`를 만든다 (메인 페이지). `readLayout`·`writeLayout`·`layoutPage`는 명세만 쓴다.
2. `tuning.ts`: `layoutPage({ file, layout: readLayout(data, registry), ...registry, label, help })`를 `objects` 페이지로 둔다. 저장된 값은 배치 파일의 자리(`store.saved`), 기본값(⌂)도 그 자리다.
3. 상태 코드: `spawnLayout(layout, kinds, TUNING.values.objects)`로 만들고, `followTuning(TUNING, 'objects', spawned, kinds, moved)`로 편집기 값 바뀜에 따라 `place`를 부른다. 함께 옮길 것(영상 화면 등)은 `moved`에서.
4. 보기 코드: `defineEditScene({ …, objects: () => editableObjects(spawned, { ...registry, page: 'objects', group, materialsPage? }) })`.
5. 편집기에서 저장하면 `store.write` → `writeLayout`이 자리만 바꾼 파일 전체를 만들어 검사하고, 저장 경로가 `layout.json`에 쓴다.

## 종류 만들기 (`KindSpec<P>` + `KindDef<P, I>`)

| 항목 | 할 일 |
|---|---|
| `label` | 편집기 목록 이름 (오브젝트에 `label`이 없을 때. 둘 다 없으면 id) |
| `help`, `axes` | 튜닝 칸 도움말, 바꿀 수 있는 축 (없으면 놓이는 곳 값. 디스크 무더기는 크기를 뺀다) |
| `materials` | 재질 슬롯 `{ key, label }` (키는 `materialsPage` 튜닝 페이지의 키) |
| `params(raw, where)` (모양 값이 없으면 `noParams`) | 모양 값 검사. 틀리면 `where`(예: 0번째 `tv`의 모양 값이면 `objects[0]`, `(tv)`, `.params`를 이은 글)를 적어 예외 |
| `build({ id, params }, spot)` | 그릴 것을 만든다. 그리기 방식은 콘텐츠 몫이다 (행성은 엔진 그리기 항목의 재료인 상자·모델 행렬, three.js 콘텐츠는 `Object3D`) |
| `place(instance, spot)` | 같은 객체를 고쳐 옮긴다 (충돌 목록 같은 곳이 쥐고 있어도 따라오게) |
| `bounds(instance)` | 편집기 고르기 상자 (제 좌표 상자 + 월드 행렬). 없으면 편집 대상에서 빠진다 |

## 지킬 것

- `lib/sceneObjects`는 three.js·DOM·엔진을 가져오지 않는다 (`lib/editable`·`lib/tuning`의 타입만). 엔진은 이 구조를 모른다: 엔진 씬은 콘텐츠 쪽에서 스폰 결과를 그리기 목록에 넣는다 (L6).
- 정적인 오브젝트만 넣는다 (결정 C2). NPC, 시뮬레이션이 정하는 자리, 게임 규칙 배치는 넣지 않는다.
- 저장 경로는 이미 있는 `layout.json`만 고쳐 쓴다. 새 콘텐츠는 파일을 먼저 만든다.
- 행성의 옛 장면 파일 `scenes/surface.json`(결정 C8)은 이 구조로 옮기며 `layout.json`이 되었다 (2026-12-09). 꼴: `shape` → `kind`, `placement`·`heading` → `transform`, 나머지 → `params`.

## 테스트

- `src/lib/sceneObjects/sceneObjects.test.ts`: 읽기·검사 메시지, 쓰기 왕복과 키 차례, 기준 아래 자리 남기기, 튜닝 페이지 꼴과 `store`, 튜닝 바뀜 따라가기, 편집 대상 목록.
- 행성 `game.test.ts` "표면 배치 파일", "표면 객체 옮기기": 실제 `layout.json` 왕복, 위성 아래 자리, 같은 충돌 상자 객체 옮기기.
- 메인 페이지 `handheld.test.ts` "책상 소품 배치 파일": 옛 자리와 같음, 페이지 `store`·축, 쓰기 왕복, 재질 키, 모양 값 거부.
- 색칠 놀이 `coloring.test.ts` "방 안 가구 배치 파일": 옛 자리와 같음, 배치 파일 가구 = 조각이 붙은 가구, 오브젝트 이름, 쓰기 왕복.
- `tools/tuning/save.test.mjs`: `layout.json`만 받는 경로, `formatLayout`.

## 새 콘텐츠를 붙이는 절차

1. 콘텐츠 폴더에 `layout.json`(`version: 1`, 지금 자리를 옮긴 `objects`)을 만든다.
2. 종류와 놓이는 곳 파일(튜닝을 가져오지 않음)에 `KindDef`들과 `planeSpace`/`sphereSpace`를 이름 붙여 둔다.
3. `tuning.ts`의 `objects` 페이지를 `layoutPage(...)`로 바꾼다. 재질 값은 따로 튜닝 페이지에 둔다.
4. 보기·상태 코드에서 `spawnLayout`·`followTuning`·`editableObjects`로 바꾼다.
5. 옮기기 전·뒤 화면을 같은 자리에서 비교해 같아야 한다. 편집기 `&edit&mode=objects`에서 옮기기 → 저장 → 다시 불러오기를 본다.
6. 그 콘텐츠 분석 문서와 위 "한눈에" 표, [tuningEditor.md](tuningEditor.md)의 "콘텐츠별 페이지"를 고친다.
