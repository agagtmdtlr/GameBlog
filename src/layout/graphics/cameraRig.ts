import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  OctahedronGeometry,
  Vector3,
} from 'three';
import type { Bounds, Vec3 } from '../../lib/editable';

/** 몸체 색 (sRGB) */
const BODY = 0x3b4252;
const LENS = 0x23262e;
const MARKER = 0xd0453a;
const LINE = 0x2b2f3a;
/** 절두체 틀의 비율: 메인 페이지는 늘 4:3 틀에 그린다 */
const ASPECT = 4 / 3;

/** 몸체 상자 (몸체 좌표, 카메라처럼 -Z를 본다) */
const BODY_BOX = { min: [-0.5, -0.36, -0.75] as Vec3, max: [0.5, 0.5, 0.35] as Vec3 };
const MARKER_RADIUS = 0.2;

/** 추상화 보기 장면의 카메라 개체 (docs/tools/abstractView.md "카메라 개체"). 추상화 보기 작업 화면에만 그린다 */
export interface CameraRig {
  /** 장면에 넣을 뿌리 (월드 좌표) */
  readonly root: Group;
  /** 몸체 (고르기 대상) */
  readonly body: Group;
  /** 겨누는 곳 표시 (고르기 대상) */
  readonly marker: Mesh;
  /** 콘텐츠 카메라 값으로 자리·방향·절두체를 맞춘다 */
  update(frame: { position: Vec3; target: Vec3; up: Vec3; fovY: number }): void;
  /** 몸체·겨누는 곳의 경계 상자 (편집기 표시·F) */
  bodyBounds(): Bounds;
  markerBounds(): Bounds;
  dispose(): void;
}

/**
 * 카메라 개체: 카메라 몸체(상자 + 렌즈 + 위쪽 뷰파인더)와 4:3 시야 절두체 선(겨누는 곳까지, 위쪽에 작은 세모), 겨누는 곳의 빨간 팔면체.
 * 몸체는 카메라처럼 제 좌표 -Z를 보고 +Y(화면 위)를 콘텐츠의 위쪽 기준에 맞춘다.
 */
export function createCameraRig(): CameraRig {
  const root = new Group();
  root.name = 'layout-camera-rig';
  const body = new Group();
  const bodyMaterial = new MeshToonMaterial({ color: new Color(BODY) });
  const lensMaterial = new MeshToonMaterial({ color: new Color(LENS) });
  const markerMaterial = new MeshToonMaterial({ color: new Color(MARKER) });
  const lineMaterial = new LineBasicMaterial({ color: new Color(LINE) });

  const box = new Mesh(new BoxGeometry(1, 0.72, 0.7), bodyMaterial);
  const lens = new Mesh(new CylinderGeometry(0.24, 0.28, 0.4, 20), lensMaterial);
  lens.rotation.x = Math.PI / 2;
  lens.position.z = -0.55;
  const finder = new Mesh(new BoxGeometry(0.36, 0.14, 0.3), bodyMaterial);
  finder.position.set(-0.18, 0.43, 0.05);
  body.add(box, lens, finder);

  // 절두체: 눈 → 네 모서리 4, 먼 틀 4, 위쪽 세모 3 = 선분 11개
  const frustumGeometry = new BufferGeometry();
  const positions = new Float32Array(11 * 2 * 3);
  frustumGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  const frustum = new LineSegments(frustumGeometry, lineMaterial);
  frustum.frustumCulled = false;
  body.add(frustum);

  const marker = new Mesh(new OctahedronGeometry(MARKER_RADIUS), markerMaterial);
  root.add(body, marker);

  const look = new Matrix4();
  const eye = new Vector3();
  const aim = new Vector3();
  const up = new Vector3();

  const writeFrustum = (distance: number, fovY: number) => {
    const h = distance * Math.tan(((fovY / 2) * Math.PI) / 180);
    const w = h * ASPECT;
    const z = -distance;
    const corners = [
      [-w, -h, z],
      [w, -h, z],
      [w, h, z],
      [-w, h, z],
    ];
    const segments: number[][] = [];
    for (const c of corners) segments.push([0, 0, 0], c);
    for (let i = 0; i < 4; i++) segments.push(corners[i], corners[(i + 1) % 4]);
    const apex = [0, h + w * 0.25, z];
    segments.push([-w * 0.25, h, z], apex, apex, [w * 0.25, h, z], [-w * 0.25, h, z], [w * 0.25, h, z]);
    segments.flat().forEach((v, i) => (positions[i] = v));
    frustumGeometry.attributes.position.needsUpdate = true;
  };

  return {
    root,
    body,
    marker,
    update(frame) {
      eye.set(...frame.position);
      aim.set(...frame.target);
      up.set(...frame.up);
      body.position.copy(eye);
      // Matrix4.lookAt은 카메라처럼 -Z가 겨누는 쪽인 회전을 만든다
      body.quaternion.setFromRotationMatrix(look.lookAt(eye, aim, up));
      writeFrustum(eye.distanceTo(aim), frame.fovY);
      marker.position.copy(aim);
      root.updateMatrixWorld(true);
    },
    bodyBounds() {
      return { min: BODY_BOX.min, max: BODY_BOX.max, matrix: body.matrixWorld.elements };
    },
    markerBounds() {
      const r = MARKER_RADIUS;
      return { min: [-r, -r, -r], max: [r, r, r], matrix: marker.matrixWorld.elements };
    },
    dispose() {
      root.traverse((object) => {
        if (object instanceof Mesh || object instanceof LineSegments) object.geometry.dispose();
      });
      for (const material of [bodyMaterial, lensMaterial, markerMaterial, lineMaterial]) material.dispose();
    },
  };
}
