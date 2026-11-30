import { CubeCamera, HalfFloatType, LinearMipmapLinearFilter, type Texture, type WebGLRenderer, WebGLCubeRenderTarget } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 공용 PBR이 읽는 환경 큐브 맵 (`envMap`, `envMaxLod`) */
export interface EnvironmentMap {
  readonly texture: Texture;
  /** 가장 흐린 밉 단계 (log2(면 크기)) */
  readonly maxLod: number;
  dispose(): void;
}

/**
 * 스튜디오 방 환경 큐브 맵을 한 번 그려 만든다: 회색 방 안에 밝은 조명 판들이 있어 매끈한 면에 그럴듯한 반사가 진다
 * (three.js `RoomEnvironment`). 값은 1을 넘을 수 있어 반정밀 실수로 담고, 거칠기마다 흐린 반사를 읽도록 밉맵을 만든다.
 * 그 밉맵은 상자 필터라 아주 거친 면의 반사는 실제보다 덜 고르다.
 */
export function createRoomEnvironment(renderer: WebGLRenderer, size = 256): EnvironmentMap {
  const target = new WebGLCubeRenderTarget(size, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  const room = new RoomEnvironment();
  new CubeCamera(0.05, 50, target).update(renderer, room);
  room.dispose();
  return { texture: target.texture, maxLod: Math.log2(size), dispose: () => target.dispose() };
}
