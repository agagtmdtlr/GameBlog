import { DoubleSide, Matrix4, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, Vector3 } from 'three';

/** 환경 맵을 그릴 때 방을 돌리는 각: 천장 조명이 화면 반사 방향에서 비켜나게 뒤로 젖힌다. */
export const ROOM_ROTATION: [number, number, number] = [-0.7, 0, 0];

/** 화면 렌즈의 사선 반사띠 */
export const REFLECTION_STRIP = { length: 16, width: 3, angle: 0.6, intensity: 8 } as const;

/** 환경 맵 안 반사띠 판까지의 거리 (환경 맵은 방향만 쓰므로 방 크기 안이면 된다) */
const DISTANCE = 8;

export interface ReflectionStripOptions {
  /** 화면 가운데에서 본 반사 방향 (월드, 정규화) */
  readonly direction: Vector3;
  /** 판의 긴 변·짧은 변 (거리 8 기준) */
  readonly length: number;
  readonly width: number;
  /** 판 가장자리가 화면을 가로지르는 각 (라디안, 0이면 가로) */
  readonly angle: number;
  /** 판 밝기 (선형, 환경 세기를 곱하기 전) */
  readonly intensity: number;
}

/**
 * 화면 렌즈에 사선 반사띠를 만드는 밝은 판(소프트박스). 판의 한 가장자리가 화면 가운데의 반사 방향을 사선으로 지나게 놓아,
 * 렌즈의 한쪽은 밝게 비치고 다른 쪽은 액정이 그대로 보인다. 환경 맵을 그릴 때 방에 더한다 (`createRoomEnvironment`의 `extras`).
 */
export function createReflectionStrip(options: ReflectionStripOptions): Object3D {
  const d = options.direction.clone().normalize();
  // 반사 방향에 수직인 두 축: 하나는 수평에 가깝게, 하나는 그에 수직
  const e1 = new Vector3(0, 1, 0).cross(d);
  if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
  e1.normalize();
  const e2 = d.clone().cross(e1).normalize();
  const edge = e1.clone().multiplyScalar(Math.cos(options.angle)).addScaledVector(e2, Math.sin(options.angle));
  const across = e1.clone().multiplyScalar(-Math.sin(options.angle)).addScaledVector(e2, Math.cos(options.angle));

  const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false });
  material.color.setScalar(options.intensity);
  const panel = new Mesh(new PlaneGeometry(options.length, options.width), material);
  // 판 가운데를 가장자리에서 짧은 변 절반만큼 옆으로 옮겨, 가장자리가 반사 방향을 지나게 한다.
  const center = d.clone().multiplyScalar(DISTANCE).addScaledVector(across, options.width / 2);
  panel.matrixAutoUpdate = false;
  panel.matrix.copy(new Matrix4().makeBasis(edge, across, d.clone().negate()).setPosition(center));
  panel.name = 'reflection-strip';
  return panel;
}
