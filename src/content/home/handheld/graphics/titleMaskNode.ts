import { type Camera, Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, RenderTarget, type Texture, Vector2 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { TitleMask } from './titleMask';

/**
 * 제목 가림 그림의 WebGPU판 (`titleMask.ts`와 같은 쓰임, 단계 8c-2): 가리는 메시만 흰 재질로 메인 카메라에서 다시 그려 제목 카드 패스가 읽는다.
 * WebGPU는 그리기를 시작할 때 지우면 가위 상자와 상관없이 타깃 전체를 지우므로 가위로 그리기 범위를 줄이지 않고 화면 크기로 그린다
 * (가리는 메시는 몇 개 안 된다). `region`은 받기만 한다.
 */
export function createTitleMaskNode(root: Object3D, meshes: readonly Mesh[]): TitleMask {
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const size = new Vector2();
  const previousColor = new Color();
  let target: RenderTarget | null = null;
  let drawn = false;
  return {
    render(renderer, camera: Camera) {
      const gpu = renderer as unknown as WebGPURenderer;
      gpu.getDrawingBufferSize(size);
      if (!target) target = new RenderTarget(size.x, size.y, { depthBuffer: true, samples: 4 });
      else if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      const previousTarget = gpu.getRenderTarget();
      const previousAutoClear = gpu.autoClear;
      const previousAlpha = gpu.getClearAlpha();
      gpu.getClearColor(previousColor);
      const swapped: [Mesh, Material | Material[]][] = meshes.map((mesh) => [mesh, mesh.material]);
      try {
        for (const mesh of meshes) mesh.material = white;
        gpu.autoClear = true;
        gpu.setClearColor(0x000000, 0);
        gpu.setRenderTarget(target);
        gpu.render(root, camera);
        drawn = true;
      } finally {
        for (const [mesh, material] of swapped) mesh.material = material;
        gpu.setRenderTarget(previousTarget);
        gpu.setClearColor(previousColor, previousAlpha);
        gpu.autoClear = previousAutoClear;
      }
    },
    get texture(): Texture | null {
      return drawn && target ? target.texture : null;
    },
    dispose() {
      target?.dispose();
      white.dispose();
    },
  };
}
