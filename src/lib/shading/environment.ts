import {
  CubeCamera,
  HalfFloatType,
  LinearMipmapLinearFilter,
  type Object3D,
  Scene,
  type Texture,
  type WebGLRenderer,
  WebGLCubeRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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

/**
 * 스튜디오 방 환경 큐브 맵을 한 번 그려 만든다: 회색 방 안에 밝은 조명 판들이 있어 매끈한 면에 그럴듯한 반사가 진다
 * (three.js `RoomEnvironment`). 값은 1을 넘을 수 있어 반정밀 실수로 담고, 거칠기마다 흐린 반사를 읽도록 밉맵을 만든다.
 * 그 밉맵은 상자 필터라 아주 거친 면의 반사는 실제보다 덜 고르다.
 */
export function createRoomEnvironment(renderer: WebGLRenderer, options: RoomEnvironmentOptions = {}): EnvironmentMap {
  const room = new RoomEnvironment();
  if (options.rotation) room.rotation.set(...options.rotation);
  const stage = new Scene();
  stage.add(room, ...(options.extras ?? []));
  const map = createSceneEnvironment(renderer, stage, options.size);
  room.dispose();
  return map;
}

/**
 * 직접 꾸민 장면을 원점에서 둘러보아 환경 큐브 맵을 만든다 (예: 노을 지는 방). 장면은 원점을 감싸는 벽과 빛나는 판으로 꾸미고,
 * 빛나는 판은 1을 넘는 밝기(`MeshBasicMaterial`의 색, `toneMapped: false`)로 둔다. 장면의 물체는 부르는 쪽이 정리한다.
 */
export function createSceneEnvironment(renderer: WebGLRenderer, stage: Scene, size = 256): EnvironmentMap {
  const target = new WebGLCubeRenderTarget(size, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  new CubeCamera(0.05, 50, target).update(renderer, stage);
  return { texture: target.texture, maxLod: Math.log2(size), dispose: () => target.dispose() };
}
