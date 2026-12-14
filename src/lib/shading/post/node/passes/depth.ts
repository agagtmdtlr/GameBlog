import { DepthTexture, Vector2, WebGPUCoordinateSystem } from 'three';
import { float, texture, uniform, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { flipUv } from '../quad';
import type { NodePassContext } from '../types';

type V2 = Node<'vec2'>;
type F = Node<'float'>;

/**
 * 메인 패스 깊이를 읽는 모듈이 함께 쓰는 도구. 깊이 텍스처 노드는 만들 때 자리 표시 텍스처를 끼우고 `bind`가 매 프레임
 * 체인의 깊이 텍스처로 바꿔 끼운다. 좌표는 GLSL판처럼 왼쪽 아래 원점이다.
 */
export function createDepthReader() {
  const node = texture(new DepthTexture(1, 1));
  const size = uniform(new Vector2(1, 1));
  const near = uniform(0.1);
  const far = uniform(20);
  /** NDC 깊이 = 깊이 값 × scale + offset (WebGPU 좌표계 0~1이면 1·0, WebGL 좌표계 -1~1이면 2·-1) */
  const zScale = uniform(2);
  const zOffset = uniform(-1);
  return {
    near,
    far,
    zScale,
    zOffset,
    /** 이 프레임의 깊이 텍스처와 카메라로 값을 채운다 */
    bind(ctx: NodePassContext): void {
      if (ctx.depth) {
        node.value = ctx.depth;
        const image = ctx.depth.image as { width: number; height: number };
        (size.value as Vector2).set(image.width, image.height);
      }
      near.value = ctx.camera.near;
      far.value = ctx.camera.far;
      const gpu = (ctx.camera as { coordinateSystem?: number }).coordinateSystem === WebGPUCoordinateSystem;
      zScale.value = gpu ? 1 : 2;
      zOffset.value = gpu ? 0 : -1;
    },
    /**
     * 깊이 값 (0~1). 흐름이 갈라지는 곳에서도 읽을 수 있게 밉 단계를 정해 읽는다.
     * 작은 그림(2배 작은 타깃)의 픽셀 가운데는 깊이 텍셀 경계에 정확히 걸려 부동소수 오차로 이웃 텍셀로 뒤집히므로 1/4 텍셀 밀어 읽는다 (가로 줄무늬가 진다).
     */
    depth: (uv: V2): F => node.sample(flipUv(uv).add(vec2(0.25).div(size))).level(float(0)).r,
    /** 시선 축 거리 (월드 단위) */
    viewDistance(uv: V2): F {
      const d = node.sample(flipUv(uv).add(vec2(0.25).div(size))).level(float(0)).r;
      return near.mul(far).div(far.sub(d.mul(far.sub(near))));
    },
  };
}

export type DepthReader = ReturnType<typeof createDepthReader>;
