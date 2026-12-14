import { type Camera, Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, RenderTarget, type Texture, Vector2 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

/**
 * 제목 가림 그림 (2026-12-13 사용자 요청: 모니터 위 태엽 로봇을 제목 글자까지 키우고, 글자가 장면 위에 덮이는 대신 로봇이 글자를 가리게).
 * 가리는 메시만 흰 재질로 메인 카메라에서 다시 그려, 제목 카드 패스(`lib/shading/post/passes/titleCard`)가 그 자리의 글자를 지운다.
 * 메인 패스를 그린 직후 `render`를 부른다. 가리는 메시 앞을 지나는 다른 물건은 보지 않는다 (제목 자리에는 로봇 앞에 아무것도 없다).
 * `region`(화면 uv의 x, y, 너비, 높이, 제목 카드 자리)을 주면 그 안만 지우고 그려 화면 크기 MSAA 타깃을 다 채우지 않는다
 * (2026-12-14 사용자 요청: 후처리 줄이기). 그 밖은 지난 그림이 남으니 제목 카드는 자기 자리 안에서만 읽는다.
 * WebGPU는 그리기를 시작할 때 지우면 가위 상자와 상관없이 타깃 전체를 지우므로 가위로 그리기 범위를 줄이지 않고 화면 크기로 그린다
 * (가리는 메시는 몇 개 안 된다). `region`은 받기만 한다.
 */
export interface TitleMask {
  render(renderer: WebGPURenderer, camera: Camera, region?: readonly [number, number, number, number]): void;
  /** 이번 프레임에 그린 가림 그림. 아직 안 그렸으면 `null` */
  readonly texture: Texture | null;
  dispose(): void;
}

export function createTitleMask(root: Object3D, meshes: readonly Mesh[]): TitleMask {
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const size = new Vector2();
  const previousColor = new Color();
  let target: RenderTarget | null = null;
  let drawn = false;
  return {
    render(gpu, camera) {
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
