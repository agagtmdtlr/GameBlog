import {
  BackSide,
  Camera,
  Color,
  DoubleSide,
  FrontSide,
  Matrix4,
  NoBlending,
  type Material,
  type Mesh,
  type Object3D,
  RGBAFormat,
  ShaderMaterial,
  type Side,
  UnsignedByteType,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { decodePickCode, encodePickCode, MAX_PICK_CODE, pickWindow } from '../pick';

/**
 * 편집기 픽셀 고르기 (docs/tools/editor/objects.md "화면에서 고르기", 결정 C5).
 * 콘텐츠가 편집 대상마다 뿌리 오브젝트를 주면, 그 아래 메시에 번호(대상 차례 + 1)를 매겨 누른 점 한 픽셀만 ID 그림으로 그려 읽는다.
 *
 * - **ID 그림:** 메시 재질을 잠깐 번호 색만 내는 재질로 바꿔 1×1 렌더 타깃에 그린다. 투영 행렬 앞에 고르기 창(`pickWindow`)을 곱해
 *   그 픽셀이 타깃 전체가 되고, 좁은 절두체라 나머지 물체는 컬링된다. 다 그리면 재질·보이기를 되돌린다.
 * - **가리는 것:** 대상이 아닌 불투명 메시는 번호 0(검정, 알파 1)으로 그려 뒤를 가린다. 반투명·선·점·스프라이트는 그리지 않는다.
 * - **겹친 것:** 앞의 대상을 숨기고 다시 그려 `limit`개까지 앞에서 뒤로 모은다. 번호 0이 나오면 멈춘다.
 * - **프로파일러:** 편집기 고리와 누르기 이벤트에서 그려 실행 틀 프레임(`beginFrame`~`endFrame`) 밖이라 DRAW·GEOM·GPU 값에 들지 않는다.
 *   렌더 타깃 하나가 MEM `tex`에 하나 더해진다 (처음 고를 때부터).
 *
 * 한계: 정점 셰이더가 모양을 바꾸는 재질(바람에 흔들리는 풀 등)과 알파 테스트로 구멍 낸 판은 원래 지오메트리 모양대로 고른다.
 */

/** 고를 수 있는 것 하나: 편집 대상 id와 그 뿌리 오브젝트 (아래 메시가 모두 이 id다. 뿌리가 겹치면 가까운 뿌리가 이긴다) */
export interface PickTarget {
  readonly id: string;
  readonly object: Object3D;
}

/** 한 번 고르기에서 그릴 메시와 번호 (0은 가리기만), 숨길 오브젝트 */
export interface PickPlan {
  readonly meshes: readonly { readonly mesh: Mesh; readonly code: number; readonly side: Side }[];
  readonly hide: readonly Object3D[];
}

const VERTEX = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>

void main() {
  #include <batching_vertex>
  #include <skinbase_vertex>
  #include <morphinstance_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <logdepthbuf_vertex>
  #include <clipping_planes_vertex>
}
`;

// 색공간 변환·톤 매핑 조각을 넣지 않아 번호 색이 8비트 그대로 써진다.
const FRAGMENT = /* glsl */ `
uniform vec4 uPickId;
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

void main() {
  #include <clipping_planes_fragment>
  #include <logdepthbuf_fragment>
  gl_FragColor = uPickId;
}
`;

const visibleMaterials = (mesh: Mesh): Material[] =>
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter((m) => m && m.visible !== false && m.colorWrite !== false);

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;
const isOtherDrawable = (object: Object3D) => {
  const o = object as Object3D & { isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  return o.isLine === true || o.isPoints === true || o.isSprite === true;
};

/**
 * 고르기 한 번의 계획: `root` 아래 보이는 것 중 무엇을 몇 번으로 그리고 무엇을 숨길지 (three.js 객체만 보고 GPU는 쓰지 않는다).
 * 대상 번호는 `targets` 차례 + 1이고, 메시는 가장 가까운 대상 뿌리 조상의 번호를 받는다.
 */
export function planPickPass(root: Object3D, targets: readonly PickTarget[]): PickPlan {
  if (targets.length > MAX_PICK_CODE) throw new Error(`고를 수 있는 것은 ${MAX_PICK_CODE}개까지`);
  const codes = new Map<Object3D, number>();
  targets.forEach((target, i) => codes.set(target.object, i + 1));
  const codeOf = (object: Object3D): number => {
    for (let at: Object3D | null = object; at; at = at === root ? null : at.parent) {
      const code = codes.get(at);
      if (code !== undefined) return code;
    }
    return 0;
  };
  const meshes: { mesh: Mesh; code: number; side: Side }[] = [];
  const hide: Object3D[] = [];
  root.traverseVisible((object) => {
    // 고르지 않는 효과(김 같은 반투명 판)는 대상 안에 있어도 숨겨 뒤의 것을 고른다
    if (object.userData.pickable === false && (isMesh(object) || isOtherDrawable(object))) {
      hide.push(object);
      return;
    }
    if (isMesh(object)) {
      const materials = visibleMaterials(object);
      if (materials.length === 0) return;
      const code = codeOf(object);
      // 대상이 아닌 것은 불투명할 때만 가린다 (빛줄기·유리 같은 반투명 겹은 지나간다)
      if (code === 0 && materials.every((m) => m.transparent)) {
        hide.push(object);
        return;
      }
      const sides = new Set(materials.map((m) => m.side));
      const side = sides.size === 1 ? materials[0].side : DoubleSide;
      meshes.push({ mesh: object, code, side });
    } else if (isOtherDrawable(object)) {
      hide.push(object);
    }
  });
  return { meshes, hide };
}

/** 렌더러 하나의 픽셀 고르기. 1×1 타깃과 번호 재질을 처음 쓸 때 만든다. 다 쓰면 `dispose` */
export class PixelPicker {
  private target: WebGLRenderTarget | null = null;
  private readonly materials = new Map<string, ShaderMaterial>();
  private readonly camera = new Camera();
  private readonly pixel = new Uint8Array(4);
  private readonly size = new Vector2();
  private readonly window = new Matrix4();
  private readonly clearColor = new Color();

  constructor(private readonly renderer: WebGLRenderer) {
    // 카메라 행렬은 고를 때 직접 넣는다 (그리기가 자리에서 다시 셈하지 않게)
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  /**
   * 화면의 한 점(`camera`로 그린 캔버스의 NDC)에 그려진 대상 id를 앞에서 뒤로 `limit`개까지.
   * `root`는 대상과 가리는 것을 담은 뿌리다 (장면이나 그 아래 무리). 장면은 방금 그린 자리 그대로여야 한다.
   */
  pick(root: Object3D, camera: Camera, targets: readonly PickTarget[], ndcX: number, ndcY: number, limit = 1): string[] {
    if (limit < 1 || Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1 || targets.length === 0) return [];
    const plan = planPickPass(root, targets);
    if (!plan.meshes.some((m) => m.code > 0)) return [];

    const renderer = this.renderer;
    renderer.getDrawingBufferSize(this.size);
    const view = this.camera;
    view.matrixWorld.copy(camera.matrixWorld);
    view.matrixWorldInverse.copy(camera.matrixWorldInverse);
    view.projectionMatrix.multiplyMatrices(this.window.fromArray(pickWindow(ndcX, ndcY, this.size.x, this.size.y)), camera.projectionMatrix);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    view.layers.mask = camera.layers.mask;

    const target = (this.target ??= new WebGLRenderTarget(1, 1, { format: RGBAFormat, type: UnsignedByteType, depthBuffer: true }));
    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    const previousAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    const previousShadows = renderer.shadowMap.autoUpdate;
    const swapped: [Mesh, Mesh['material']][] = [];
    const shown: Object3D[] = [];
    const found: string[] = [];
    try {
      for (const { mesh, code, side } of plan.meshes) {
        swapped.push([mesh, mesh.material]);
        mesh.material = this.material(code, side);
      }
      for (const object of plan.hide) {
        object.visible = false;
        shown.push(object);
      }
      // 고르기 그림에서 그림자 맵을 다시 그리지 않는다
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target);
      for (let pass = 0; pass < limit; pass++) {
        renderer.render(root, view);
        renderer.readRenderTargetPixels(target, 0, 0, 1, 1, this.pixel);
        const code = decodePickCode(this.pixel);
        const id = code > 0 ? targets[code - 1]?.id : undefined;
        if (id === undefined || found.includes(id)) break;
        found.push(id);
        if (pass + 1 === limit) break;
        // 이 대상을 숨기고 그 뒤를 다시 본다
        for (const { mesh, code: own } of plan.meshes) {
          if (own !== code || !mesh.visible) continue;
          mesh.visible = false;
          shown.push(mesh);
        }
      }
    } finally {
      for (const [mesh, material] of swapped) mesh.material = material;
      for (const object of shown) object.visible = true;
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(this.clearColor, previousAlpha);
      renderer.autoClear = previousAutoClear;
      renderer.shadowMap.autoUpdate = previousShadows;
    }
    return found;
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  /** 번호·면 하나의 재질 (번호 0은 가리기만: 검정, 알파 1) */
  private material(code: number, side: Side): ShaderMaterial {
    const key = `${code}:${side}`;
    let material = this.materials.get(key);
    if (!material) {
      const color = code > 0 ? encodePickCode(code) : [0, 0, 0, 1];
      material = new ShaderMaterial({
        name: 'pixelPick',
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { uPickId: { value: new Vector4(...color) } },
        side: side === BackSide || side === DoubleSide ? side : FrontSide,
        blending: NoBlending,
        transparent: false,
        depthTest: true,
        depthWrite: true,
        toneMapped: false,
      });
      this.materials.set(key, material);
    }
    return material;
  }
}
