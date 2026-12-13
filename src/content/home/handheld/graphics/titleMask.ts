import { type Camera, Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, type Texture, Vector2, type WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * 제목 가림 그림 (2026-12-13 사용자 요청: 모니터 위 태엽 로봇을 제목 글자까지 키우고, 글자가 장면 위에 덮이는 대신 로봇이 글자를 가리게).
 * 가리는 메시만 흰 재질로 메인 카메라에서 다시 그려, 제목 카드 패스(`lib/shading/post/passes/titleCard`)가 그 자리의 글자를 지운다.
 * 메인 패스를 그린 직후 `render`를 부른다. 가리는 메시 앞을 지나는 다른 물건은 보지 않는다 (제목 자리에는 로봇 앞에 아무것도 없다).
 * `region`(화면 uv의 x, y, 너비, 높이, 제목 카드 자리)을 주면 그 안만 지우고 그려 화면 크기 MSAA 타깃을 다 채우지 않는다
 * (2026-12-14 사용자 요청: 후처리 줄이기). 그 밖은 지난 그림이 남으니 제목 카드는 자기 자리 안에서만 읽는다.
 */
export interface TitleMask {
  render(renderer: WebGLRenderer, camera: Camera, region?: readonly [number, number, number, number]): void;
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
    render(renderer, camera, region) {
      renderer.getDrawingBufferSize(size);
      if (!target) target = new WebGLRenderTarget(size.x, size.y, { depthBuffer: true, samples: 4 });
      else if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      // 지우기·그리기·MSAA 풀기(blit) 모두 가위 상자를 따른다. 걸러 읽을 때 가장자리를 위해 한 픽셀씩 넓힌다.
      const box = region ? scissorBox(region, size.x, size.y) : null;
      target.scissorTest = box !== null;
      if (box) target.scissor.set(box[0], box[1], box[2], box[3]);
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

/** 화면 uv 상자를 그리기 버퍼 픽셀 가위 상자(x, y, 너비, 높이)로. 한 픽셀씩 넓히고 버퍼 안으로 자른다. 비면 `[0, 0, 0, 0]` */
export function scissorBox(
  region: readonly [number, number, number, number],
  width: number,
  height: number,
): [number, number, number, number] {
  const x0 = Math.max(0, Math.floor(region[0] * width) - 1);
  const y0 = Math.max(0, Math.floor(region[1] * height) - 1);
  const x1 = Math.min(width, Math.ceil((region[0] + region[2]) * width) + 1);
  const y1 = Math.min(height, Math.ceil((region[1] + region[3]) * height) + 1);
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
}
