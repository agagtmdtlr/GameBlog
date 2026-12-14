import { CubeCamera, HalfFloatType, LinearMipmapLinearFilter, Scene } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CubeRenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { EnvironmentMap, RoomEnvironmentOptions } from '../environment';

/**
 * 환경 큐브 맵 만들기의 TSL판 (WebGPU 길, docs/plans/webgpu.md 단계 3c). `environment.ts`와 같은 모양(`EnvironmentMap`)을 돌려줘
 * 공용 PBR의 `envMap`·`envMaxLod`에 그대로 넣는다. `WebGLCubeRenderTarget` 대신 `CubeRenderTarget`(three/webgpu)에 그린다.
 */
export function createNodeRoomEnvironment(renderer: WebGPURenderer, options: RoomEnvironmentOptions = {}): EnvironmentMap {
  const room = new RoomEnvironment();
  if (options.rotation) room.rotation.set(...options.rotation);
  const stage = new Scene();
  stage.add(room, ...(options.extras ?? []));
  const map = createNodeSceneEnvironment(renderer, stage, options.size);
  room.dispose();
  return map;
}

/** 직접 꾸민 장면을 원점에서 둘러보아 환경 큐브 맵을 만든다 (`createSceneEnvironment`의 TSL판) */
export function createNodeSceneEnvironment(renderer: WebGPURenderer, stage: Scene, size = 256): EnvironmentMap {
  const target = new CubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  new CubeCamera(0.05, 50, target).update(renderer, stage);
  return { texture: target.texture, maxLod: Math.log2(size), dispose: () => target.dispose() };
}
