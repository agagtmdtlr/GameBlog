import type { Object3D, Texture } from 'three';

/** 공용 PBR이 읽는 환경 큐브 맵 (`envMap`, `envMaxLod`) */
export interface EnvironmentMap {
  readonly texture: Texture;
  /** 가장 흐린 밉 단계 (log2(면 크기)) */
  readonly maxLod: number;
  dispose(): void;
}

export interface RoomEnvironmentOptions {
  /** 큐브 한 면의 크기 (px). 기본 256 */
  readonly size?: number;
  /** 방을 돌리는 각 (라디안, x·y·z 순서). 반사에 비칠 조명 자리를 옮긴다. 기본 돌리지 않음 */
  readonly rotation?: readonly [number, number, number];
  /** 방에 더 놓을 물체 (월드 방향 그대로, 방을 돌려도 따라 돌지 않는다). 예: 반사띠를 만들 밝은 판 */
  readonly extras?: readonly Object3D[];
}
