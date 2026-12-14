# Sponza

Crytek Sponza 아트리움을 공용 PBR(TSL판, WebGPU 백엔드)로 그리고 자유 카메라로 둘러보는 씬 `sponza`(`src/content/sponza/`, `?content=sponza`)와 그 모델 리소스를 다룬다.

- **기준:** main `f45a7b9` (2026-12-14)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "공용 셰이더", "리소스"

## 놀이

- 중력·충돌 없이 난다: 마우스로 보고 W·S 바라보는 쪽 앞뒤, A·D 옆, E·Q 곧장 위·아래, Shift 세 배. 공용 `lib/camera/flyCamera.ts`에 씬 값 `SPONZA_FLY`(빠르기 4m/초)를 넘긴다 (구체 들판과 같은 조작).
- 아트리움 한쪽 끝 아치 아래 사람 눈높이에서 긴 쪽(+X)을 보고 시작한다 (`SPONZA_START`). 먼 면은 120m.
- 천이 바람에 흔들린다 (2026-12-14 사용자 요청: 천 시뮬레이션을 공용 모듈로 빼고 Sponza 천 메시에도 적용): 1층 아치 사이 바닥까지 늘어진 커튼 10장과 2층 난간에 걸쳐 늘어진 장식천 8장. 아래 "천".

## 모델 (리소스)

| 이름 | 내용 |
|---|---|
| 원본 `sponza-source` | [Khronos glTF-Sample-Assets의 Sponza](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Sponza) glTF 폴더를 zip으로 묶은 것. 비공개 원본 버킷 |
| `sponza/model` | `npm run assets:build -- sponza/model`(`tools/sponza/pack_sponza.py`)이 만드는 GLB 하나: 그림을 긴 변 1024(금속성·거칠기 512)로 줄이고, 알파 자르는 바탕 그림은 PNG, 나머지는 JPEG. 접선(TANGENT)은 버린다 |

- 라이선스: Crytek(Frank Meinl) 제작, CRYENGINE Limited License Agreement. 메인 페이지 Credits(`src/content/home/credits.ts`)에 있다.
- 모델 단위는 미터(노드 배율 0.008). 둘레 구 반지름 약 18.5. 리소스 명령은 [assets.md](../tools/assets.md).

## 구조

| 자리 | 하는 일 |
|---|---|
| `index.ts` | 씬 정의, 자유 카메라 값, 엔진 환경(배경색만 엔진이 쓴다), 하늘 상자 다시 그리기 |
| `graphics/sponzaLayer.ts` | GLB를 불러 glTF 재질을 같은 그림·값의 공용 PBR 노드 재질(`createPbrNodeMaterial`)로 바꾸는 `RenderLayer` (바탕·노멀·금속성 거칠기, 알파 자르기, 양면). `prepare`에서 햇빛 그림자(4096²)를 해 방향이 바뀔 때와 천이 움직이는 동안 0.1초에 한 번, 하늘 가림 깊이 그림(512² × 16칸)을 처음 한 번 그린다 |
| `graphics/sponzaCloth.ts` | 천 메시를 공용 천 시뮬레이션([cloth.md](../lib/cloth.md))으로 바람에 움직이는 `SponzaCloth`, 천 고르기 `sponzaClothKind`, 보이는지 `inView` |
| `graphics/skyFaces.ts` | 지평선 → 꼭대기 그러데이션 하늘 상자 (`setSkybox`) |
| `tuning.ts`, `tuning.json` | `environment`(해 방향·색·세기, 하늘·되비친 빛, 하늘 색, 노출, 시야각), `material`(노멀 맵 세기, 하늘 가림 세기·밀기, 그림자 치우침·법선 밀기) |

- **빛:** 직사광 하나 + 반구 앰비언트. 전역 조명 대신 **하늘 가림**(공용 PBR `occlusion`, [shading.md](../lib/shading.md))으로 회랑 안·기둥 뒤의 하늘 빛을 줄인다: 하늘 16방향에서 직교로 그린 깊이 그림으로 픽셀마다 하늘이 보이는 몫을 구한다. 되비친 빛은 그 절반만 줄인다.
- 그림자·하늘 가림 깊이 그림은 알파 자르는 재질(잎·천 가장자리)을 잘라 양면으로 그린다.

### 천

- **고르기:** 모델 재질에 이름이 없어 glTF 재질 번호로 고른다(`SPONZA_CLOTH.materials`): 17·18·19가 1층 커튼(`hanging`), 14·15·16이 2층 장식천(`draped`). 층이 재질을 공용 PBR로 바꾸기 전에 `gltf.parser.associations`로 번호를 읽는다. 모델을 다시 묶어 번호가 바뀌면 고친다.
- **틀:** 천마다 월드 미터 틀(x 아트리움 가운데 쪽, y 천 폭, z 위)로 옮겨 `createMeshCloth`로 풀고 메시 자리·법선으로 되돌려 쓴다. 자리·법선 속성은 제 배열로 떼어 `DynamicDrawUsage`로 둔다. 1층 커튼은 맨 윗줄이 걸리고 아랫단 아래로 가지 못한다. 장식천은 아트리움 쪽 앞자락(가장 앞에서 20cm 안)만 움직이고 맨 위 10cm가 난간에 걸리며 뒤로는 3cm만 간다.
- **바람:** 아트리움을 가로지르는 산들바람 하나(`SPONZA_CLOTH.wind`): 방향이 천천히 돌고, `gust`로 세졌다 잦아들고, `flutter`로 펄럭인다. 장식천 2.2m/초, 커튼 0.84m/초. Node에서 흔들림은 커튼·장식천 모두 최대 약 20cm였다.
- **비용:** 격자 칸 20cm, 걸음 1/30초, 반복 5번. 천을 장마다 번갈아 걸음을 가게 해 한 프레임에 몰리지 않는다. 카메라가 보는 쪽(넓은 화면까지 덮는 원뿔)에 있고 18m 안의 천만 푼다. 18장을 모두 풀 때 Node(Xeon 2.3GHz)에서 한 프레임 평균 약 2.5ms다. 천이 움직이면 햇빛 그림자를 0.1초에 한 번 다시 그린다. 하늘 가림은 바람 없는 모양 그대로다.
- `?cloth=off`나 움직임 줄이기면 천을 풀지 않아 모델 모양 그대로다 (`clothEnabled`).

개발 콘솔: `__content.sponza.stats`(메시 수, 삼각형 수, 그림자 다시 그린 수), `__content.sponza.cloth.stats`(천 장 수, 움직이는 정점 수, 이번 프레임에 푼 장 수, 걸린 ms), `__content.camera`.

## 함정

- 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 푼다. GLTFLoader가 붙인 `SRGBColorSpace`를 `NoColorSpace`로 바꿔야 두 번 풀려 어두워지지 않는다.
- 노멀 맵 접선은 화면 미분으로 만들고 glTF 그림의 초록 뒤집기는 셰이더가 한다.
- 깊이 그림 타깃은 색 첨부 없이(`count: 0`) 깊이 텍스처만 단다. 직교 카메라에 렌더러의 좌표계(WebGPU 0~1, WebGL2 대체 -1~1)를 씌워야 깊이가 맞고, 두 백엔드 모두 깊이 그림 행이 위부터라 `textureMatrix`가 y를 뒤집는다. WebGPU는 한 타깃에 칸마다 그릴 때 `autoClear`를 꺼야 앞 칸이 지워지지 않는다.
- 하늘 가림은 모델이 움직이지 않는다고 보고 한 번만 그린다. 햇빛 그림자는 천이 움직이는 동안 0.1초마다 다시 그린다(그림자가 그만큼 늦게 따라온다). 다른 움직이는 물체를 더하면 그 물체도 이 다시 그리기에 맞춘다.
- 시작·멈춤 안내 글은 엔진 공용 문구를 그대로 쓴다.
- **미리 보기:** 시작 자리 조금 앞 `(-10.2, 1.5, -0.4)`에서 +X를 위로 0.16 보고 1024 × 768 화면에서 찍었다.

## 한계

- WebGPU 백엔드 실제 화면은 클라우드(SwiftShader는 몇 초 뒤 장치를 잃는다)에서 못 봤다. WebGL2 대체로는 main과 같은 화면(천 움직임·가장자리 차이만)을 확인했다. 그림자·하늘 가림 방향은 로컬 WebGPU에서 확인이 필요하다.
- 성능(특히 내장 그래픽)은 재지 않았다. 천 풀이와 0.1초마다의 그림자 다시 그리기(4096², 모델 전체)도 브라우저에서 재지 않았다.
- 천이 움직이는 모습은 브라우저에서 아직 보지 않았다 (Node에서 자리만 확인).
