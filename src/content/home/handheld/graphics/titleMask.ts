import { type Camera, Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, type Texture, Vector2, type WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * 제목 가림 그림 (2026-12-13 사용자 요청: 모니터 위 태엽 로봇을 제목 글자까지 키우고, 글자가 장면 위에 덮이는 대신 로봇이 글자를 가리게).
 * 가리는 메시만 흰 재질로 메인 카메라에서 다시 그려, 제목 카드 패스(`lib/shading/post/passes/titleCard`)가 그 자리의 글자를 지운다.
 * 메인 패스를 그린 직후 `render`를 부른다. 가리는 메시 앞을 지나는 다른 물건은 보지 않는다 (제목 자리에는 로봇 앞에 아무것도 없다).
 */
export interface TitleMask {
  render(renderer: WebGLRenderer, camera: Camera): void;
  /** 이번 프레임에 그린 가림 그림. 아직 안 그렸으면 `null` */
  readonly texture: Texture | null;
  dispose(): void;
}

export function createTitleMask(root: Object3D, meshes: readonly Mesh[]): TitleMask {
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const size = new Vector2();
  const previousColor = new Color();
  let target: WebGLRenderTarget | null = null;
  let drawn = false;
  return {
    render(renderer, camera) {
      renderer.getDrawingBufferSize(size);
      if (!target) target = new WebGLRenderTarget(size.x, size.y, { depthBuffer: true, samples: 4 });
      else if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      const previousTarget = renderer.getRenderTarget();
      const previousAutoClear = renderer.autoClear;
      const previousShadows = renderer.shadowMap.autoUpdate;
      const previousAlpha = renderer.getClearAlpha();
      renderer.getClearColor(previousColor);
      const swapped: [Mesh, Material | Material[]][] = meshes.map((mesh) => [mesh, mesh.material]);
      try {
        for (const mesh of meshes) mesh.material = white;
        renderer.shadowMap.autoUpdate = false;
        renderer.autoClear = true;
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(target);
        renderer.render(root, camera);
        drawn = true;
      } finally {
        for (const [mesh, material] of swapped) mesh.material = material;
        renderer.setRenderTarget(previousTarget);
        renderer.setClearColor(previousColor, previousAlpha);
        renderer.autoClear = previousAutoClear;
        renderer.shadowMap.autoUpdate = previousShadows;
      }
    },
    get texture() {
      return drawn && target ? target.texture : null;
    },
    dispose() {
      target?.dispose();
      white.dispose();
    },
  };
}
