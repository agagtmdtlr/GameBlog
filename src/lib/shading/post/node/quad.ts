import { NoBlending, Texture } from 'three';
import { screenCoordinate, screenSize, screenUV, texture, vec2 } from 'three/tsl';
import { MeshBasicNodeMaterial, QuadMesh, type RenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { NodePassIO } from './types';

type Node<T extends string> = import('three/webgpu').Node<T>;
type V2 = Node<'vec2'>;
type V4 = Node<'vec4'>;

/**
 * 화면 좌표는 GLSL판 모듈과 같은 말로 쓴다: 왼쪽 아래가 원점이고 위로 갈수록 커진다 (`gl_FragCoord`·`vUv`).
 * WebGPU의 화면·텍스처 좌표는 왼쪽 위가 원점이라 여기서 한 번 뒤집어, 모듈 식을 GLSL에서 그대로 옮길 수 있게 한다.
 */
export const fragCoord = vec2(screenCoordinate.x, screenSize.y.sub(screenCoordinate.y));
/** 0~1 화면 좌표 (왼쪽 아래 원점) */
export const vUv = vec2(screenUV.x, screenUV.y.oneMinus());
/** 화면 크기 (픽셀) */
export const resolution = screenSize;

/** 왼쪽 아래 원점 좌표 `uv`로 텍스처를 읽는다 (텍스처 좌표로 뒤집는다) */
export const flipUv = (uv: V2) => vec2(uv.x, uv.y.oneMinus());

/**
 * 모듈 하나가 쓰는 화면 덮는 삼각형과 재질. `input`은 입력 텍스처 노드이고, 모듈은 `material.fragmentNode`를 채운다.
 * 늘 덮어쓰기다. display 모듈은 입력 위에 미리 곱한 혼합을 식에서 직접 한다 (`NodeScreenPass.render`).
 */
export class NodePassQuad {
  readonly material = new MeshBasicNodeMaterial();
  /** 입력 텍스처 (`bind`가 매 프레임 바꿔 끼운다) */
  readonly input = texture(new Texture());
  private readonly mesh: QuadMesh;

  constructor() {
    const m = this.material;
    m.depthTest = false;
    m.depthWrite = false;
    m.blending = NoBlending;
    this.mesh = new QuadMesh(m);
  }

  /** 입력 텍스처를 바꿔 끼운다 */
  bind(io: NodePassIO): void {
    this.input.value = io.input;
  }

  /** 입력을 왼쪽 아래 원점 좌표로 읽는다 */
  read(uv: V2): V4 {
    return this.input.sample(flipUv(uv));
  }

  /** 입력을 밉맵 단계 `lod`로 읽는다 (입력 타깃에 밉맵이 있어야 한다) */
  readLod(uv: V2, lod: Node<'float'>): V4 {
    return this.input.sample(flipUv(uv)).level(lod);
  }

  /** `target`(`null`이면 캔버스)에 그린다. 지우지 않는다 (덮어쓰기 재질은 화면 전체를 쓴다) */
  draw(renderer: WebGPURenderer, target: RenderTarget | null): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    this.mesh.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.material.dispose();
  }
}
