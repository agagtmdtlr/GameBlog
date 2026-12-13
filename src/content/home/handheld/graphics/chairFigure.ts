import { AlwaysDepth, Color, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { assetUrl } from '../../../../lib/assets/assetUrl';

/**
 * 의자에 앉은 사람의 뒷모습 2D 일러스트 한 장 (2026-12-13 사용자 요청: 3D 모델 의자를 없애고 사용자가 배경을 지워 보낸 그림을 그대로 쓴다).
 * 바퀴 달린 사무용 의자에 앉아 오른손에 빨대 꽂힌 음료 컵을 든 사람을 뒤에서 본 그림이라, 카메라가 의자 뒤에서 책상을 보는 지금 구도에 맞는다.
 * 리소스 `handheld/chair-figure` (투명 바탕 png, 895 × 1120).
 *
 * 단위: 월드 1 = 9cm. 자리: 의자 그룹 좌표(원점은 의자 기둥 아래 바닥, x 오른쪽, y 앞(책상 쪽), z 위).
 * 그림 속 바닥 점(의자 기둥 아래, `column`·`floor`)이 그룹 원점에 오고, 판은 그 점을 축으로 그릴 때마다 카메라를 정면으로 본다
 * (2026-12-13 사용자 요청: 그림 비율이 깨지지 않게. 바닥에 세운 판은 위에서 내려다보는 카메라에 세로로 눌려 보였다). 판의 위는 의자의 위(z) 쪽이라 기울지 않는다.
 * 가장자리는 알파로 부드럽게 섞는다 (`transparent`). 메시 하나(그리기 호출 하나). 빛을 받지 않는 그림 재질이라 그림 색 그대로 읽힌다 (`tint`로 저녁 방에 맞춘다).
 * 그림자는 드리우지도 받지도 않는다 (판 그림자가 네모로 지지 않게).
 */
export const FIGURE = {
  /** 그림 크기 (px) */
  image: [895, 1120] as const,
  /**
   * 그림 속 의자 기둥 가로 자리, 그림 속 바닥 높이 (px, 위에서). 그림에 원근이 있어 앞바퀴 아래(1043)·옆바퀴 아래(약 1003)·신발(약 975)이
   * 서로 다른 높이다. 바퀴 다섯 개가 닿는 바닥 타원의 가운데쯤(약 1000)보다 조금 위를 방 바닥에 맞춰 그림을 조금 내린다
   * (2026-12-13 사용자 요청: 위치를 조금 더 내려야 맞다). 앞바퀴는 바닥 아래로 내려가지만 늘 앞에 그려 보인다.
   */
  column: 400,
  floor: 950,
  /** 그림 1px의 월드 길이: 좌판 높이(그림 약 280px)가 약 47cm(5.25)가 되게 */
  scale: 5.25 / 280,
  /** 판의 y (의자 기둥 자리) */
  y: 0,
  /** 그림에 곱하는 색 (sRGB): 노을 방의 따뜻하고 조금 어두운 빛 */
  tint: 0xdcc4b4,
} as const;

/** 의자 그림판 하나. 그림은 따로 불러와 입히고 다 오면 `loaded`가 풀린다 (부르는 쪽이 다시 그린다) */
export function createChairFigure(): { readonly mesh: Mesh; readonly loaded: Promise<void> } {
  const [w, h] = FIGURE.image;
  const { scale } = FIGURE;
  // 그림이 오기 전에는 그리지 않는다 (흰 네모가 비치지 않게)
  // 깊이 비교를 늘 통과시키고 맨 나중에 그린다: 바닥 아래로 내려간 앞바퀴가 장판에 가려지지 않게. 그림판 앞(카메라 쪽)에는 다른 소품이 없다.
  // `depthTest: false`는 쓰지 않는다: WebGL은 깊이 검사를 끄면 깊이도 쓰지 않아 후처리(빛줄기·피사계 심도)가 그림을 뒤 벽 거리로 보고 뿌옇게 덮는다
  const material = new MeshBasicMaterial({ color: new Color(FIGURE.tint), side: DoubleSide, transparent: true, alphaTest: 0.02, depthFunc: AlwaysDepth, visible: false });
  const geometry = new PlaneGeometry(w * scale, h * scale);
  // 판(x 오른쪽, y 위, +z를 봄)의 원점을 그림 속 바닥 점으로 옮긴다
  geometry.translate((w / 2 - FIGURE.column) * scale, (FIGURE.floor - h / 2) * scale, 0);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'chairFigure';
  mesh.position.set(0, FIGURE.y, 0);
  mesh.renderOrder = 10;
  faceCamera(mesh);
  const loaded = new TextureLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(assetUrl('handheld/chair-figure'))
    .then((map) => {
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 8;
      material.map = map;
      material.visible = true;
      material.needsUpdate = true;
    })
    .catch((error: unknown) => {
      console.warn('의자 그림을 불러오지 못했다', error);
    });
  return { mesh, loaded };
}

/**
 * 그릴 때마다 판(+z)이 카메라를 보게 돌린다. 판의 위는 부모(의자 그룹)의 z 쪽으로 두고 카메라 쪽으로만 기운다.
 * `onBeforeRender`는 모델뷰 행렬을 셈하기 전에 불리므로 여기서 고친 행렬이 그 그리기에 바로 쓰인다. 손떨림 카메라도 따라간다.
 */
function faceCamera(mesh: Mesh): void {
  const eye = new Vector3();
  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const zUp = new Vector3(0, 0, 1);
  const basis = new Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const parent = mesh.parent;
    if (!parent) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    parent.worldToLocal(eye);
    forward.subVectors(eye, mesh.position).normalize();
    right.crossVectors(zUp, forward);
    if (right.lengthSq() < 1e-8) return;
    right.normalize();
    up.crossVectors(forward, right);
    basis.makeBasis(right, up, forward);
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.updateMatrixWorld();
  };
}
